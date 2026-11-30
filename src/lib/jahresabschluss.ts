/**
 * Jahresabschluss-Vorbereitung je Gesellschaft und Geschäftsjahr (Teil 1, Phase 75): Entwurf der
 * GuV- und Bilanzposten aus den eigenen Ausgangsdaten, getrennt davon die Werte laut erfasstem
 * Abschluss bzw. BWA mit Abweichung, Vorjahresvergleich, Kennzahlen und Buchungsvorschläge in
 * DATEV-Struktur (Buchungsstapel). Deutlich gekennzeichnet als Entwurf zur Vorbereitung für
 * Steuerberater bzw. Wirtschaftsprüfer.
 *
 * Reine Funktionen. Was sich aus den Daten nicht ableiten lässt (z. B. Abschreibungen,
 * Eigenkapital), bleibt „keine Daten vorhanden“ – nichts wird geschätzt.
 */
import { fuelle, type Texte } from "@/i18n";
import { sammleLuecken, zellen, type Abschnitt, type BerichtInhalt, type Zelle } from "./bericht";
import { plusTage, type IsoDatum } from "./datum";
import { BILANZ_POSTEN, GUV_POSTEN, jahresKennzahlen, type JahresDaten, type Posten } from "./finanzen";
import type { Formatierer } from "./format";
import { dezimal, type Decimal } from "./geld";
import { gruppenKennzahlen, vollstaendig, type HausDaten } from "./kennzahlen";
import type { KreditDaten, ReferenzWert } from "./kredit";
import { aktuelleKontostaende, type KontostandDaten } from "./liquiditaet";
import { monateImZeitraum } from "./pruefungsunterlagen";

export const KONTENRAHMEN = ["SKR03", "SKR04"] as const;
export type Kontenrahmen = (typeof KONTENRAHMEN)[number];

/**
 * Standardkonten für Buchungsvorschläge aus Kreditbuchungen (Vorschlag, vom Steuerberater zu prüfen).
 * SKR 03: 1200 Bank, 0630 Verbindlichkeiten gegenüber Kreditinstituten, 2120 Zinsaufwendungen für
 * langfristige Verbindlichkeiten, 4970 Nebenkosten des Geldverkehrs.
 * SKR 04: 1800 Bank, 3150 Verbindlichkeiten gegenüber Kreditinstituten, 7320 Zinsaufwendungen für
 * langfristige Verbindlichkeiten, 6855 Nebenkosten des Geldverkehrs.
 */
export const DATEV_KONTEN: Record<Kontenrahmen, { bank: string; darlehen: string; zins: string; gebuehr: string }> = {
  SKR03: { bank: "1200", darlehen: "0630", zins: "2120", gebuehr: "4970" },
  SKR04: { bank: "1800", darlehen: "3150", zins: "7320", gebuehr: "6855" },
};

/** Spalten des DATEV-Buchungsstapels (Format EXTF), in dieser Reihenfolge. */
export const DATEV_SPALTEN = ["Umsatz (ohne Soll/Haben-Kz)", "Soll/Haben-Kennzeichen", "WKZ Umsatz", "Konto", "Gegenkonto (ohne BU-Schlüssel)", "BU-Schlüssel", "Belegdatum", "Belegfeld 1", "Buchungstext"] as const;

/** Belegdatum im DATEV-Format TTMM (Jahr aus dem Wirtschaftsjahr des Stapels). */
export const datevBelegdatum = (d: IsoDatum) => `${d.slice(8, 10)}${d.slice(5, 7)}`;

export interface DatevZeile {
  umsatz: string;
  sh: "S" | "H";
  konto: string;
  gegenkonto: string;
  belegdatum: IsoDatum;
  beleg: string;
  text: string;
}

/** Buchungsvorschläge aus den Kreditbuchungen des Zeitraums (Konto im Soll, Gegenkonto Bank). */
export function datevBuchungen(kredite: Array<{ daten: KreditDaten; name: string }>, beginn: IsoDatum, ende: IsoDatum, rahmen: Kontenrahmen, texte: Record<"ZINS" | "TILGUNG" | "SONDERTILGUNG" | "GEBUEHR" | "AUSZAHLUNG", string>): DatevZeile[] {
  const k = DATEV_KONTEN[rahmen];
  const zeilen: DatevZeile[] = [];
  for (const { daten, name } of kredite) {
    for (const b of daten.buchungen.filter((x) => x.datum >= beginn && x.datum <= ende).sort((x, y) => x.datum.localeCompare(y.datum))) {
      if (b.art === "SONSTIGES" || b.betrag.isZero()) continue;
      const art = b.art;
      const [konto, gegenkonto] = art === "ZINS" ? [k.zins, k.bank] : art === "GEBUEHR" ? [k.gebuehr, k.bank] : art === "AUSZAHLUNG" ? [k.bank, k.darlehen] : [k.darlehen, k.bank];
      zeilen.push({ umsatz: b.betrag.abs().toFixed(2), sh: "S", konto, gegenkonto, belegdatum: b.datum, beleg: (daten.bezeichnung || name).slice(0, 36), text: `${texte[art]} ${name}`.slice(0, 60) });
    }
  }
  return zeilen;
}

export interface EigenerPosten {
  wert: Decimal | null;
  herleitung: string;
  pruefen?: string;
}

export interface AbschlussEingabe {
  gesellschaft: string;
  mandant: string;
  jahr: number;
  beginn: IsoDatum;
  ende: IsoDatum;
  vorjahr: { beginn: IsoDatum; ende: IsoDatum };
  zeitraumQuelle: "abschluss" | "kalenderjahr";
  erstelltAm: Date;
  erstelltVon: string;
  kredite: Array<{ daten: KreditDaten; name: string }>;
  haeuser: HausDaten[];
  vertraege: Array<{ beginn: IsoDatum; ende: IsoDatum | null; sollMiete: Decimal }>;
  konten: KontostandDaten[];
  /** Kaufpreise der Häuser (null = unbekannt) und Investitionen */
  kaufpreise: Array<Decimal | null>;
  investitionen: Array<{ datum: IsoDatum; betrag: Decimal }>;
  referenzwerte: ReferenzWert[];
  abschluss: JahresDaten | null;
  abschlussVorjahr: JahresDaten | null;
  kontenrahmen: Kontenrahmen;
}

/** Posten, die sich aus den eigenen Ausgangsdaten ableiten lassen; alle anderen bleiben unbekannt. */
export function eigenePosten(e: Pick<AbschlussEingabe, "kredite" | "vertraege" | "konten">, beginn: IsoDatum, ende: IsoDatum, t: Texte["jahresabschluss"]): Partial<Record<Posten, EigenerPosten>> {
  const p: Partial<Record<Posten, EigenerPosten>> = {};
  // Umsatzerlöse: Soll-Nettokaltmiete der Mietverträge im Zeitraum (ohne Nebenkosten).
  p.umsatzerloese = { wert: e.vertraege.reduce((s, v) => s.plus(v.sollMiete.times(monateImZeitraum(v, beginn, ende))), dezimal(0)), herleitung: t.herleitung.umsatz, pruefen: t.pruefen.umsatz };
  // Zinsaufwendungen: Zinsbuchungen aller Kredite im Zeitraum.
  p.zinsaufwendungen = {
    wert: e.kredite.reduce((s, k) => s.plus(k.daten.buchungen.filter((b) => b.art === "ZINS" && b.datum >= beginn && b.datum <= ende).reduce((x, b) => x.plus(b.betrag), dezimal(0))), dezimal(0)),
    herleitung: t.herleitung.zinsen,
  };
  // Verbindlichkeiten gegenüber Kreditinstituten: belegte Salden der Bankkredite genau zum Stichtag.
  const bank = e.kredite.filter((k) => (k.daten.kreditart ?? "BANK") === "BANK" && (!k.daten.auszahlungsdatum || k.daten.auszahlungsdatum <= ende));
  const salden = bank.map((k) => (k.daten.salden ?? []).find((s) => s.stichtag === ende && s.art === "DARLEHEN" && s.status === "BELEGT"));
  p.verbindlichkeitenBanken = salden.every(Boolean)
    ? { wert: salden.reduce((s, x) => s.plus(x!.betrag), dezimal(0)), herleitung: fuelle(t.herleitung.banken, { anzahl: bank.length, datum: ende }) }
    : { wert: null, herleitung: fuelle(t.fehlt.banken, { anzahl: salden.filter((x) => !x).length }) };
  // Liquide Mittel: Kontostände genau zum Stichtag.
  const konten = aktuelleKontostaende(e.konten, ende);
  p.liquideMittel =
    konten.length > 0 && konten.every((k) => k.stichtag === ende)
      ? { wert: konten.reduce((s, k) => s.plus(k.betrag), dezimal(0)), herleitung: fuelle(t.herleitung.liquide, { anzahl: konten.length }) }
      : { wert: null, herleitung: t.fehlt.liquide };
  return p;
}

export function erstelleJahresabschluss(e: AbschlussEingabe, t: Texte, f: Formatierer): BerichtInhalt {
  const tj = t.jahresabschluss;
  const tb = t.bankbericht;
  const z = zellen(f, tb.unbekannt);
  const keine = tj.keineDaten;
  const abschnitte: Abschnitt[] = [];
  const quellen = new Set<string>([tj.quellen.daten]);
  const eigen = eigenePosten(e, e.beginn, e.ende, tj);
  const eigenVj = eigenePosten(e, e.vorjahr.beginn, e.vorjahr.ende, tj);
  const lautQuelle = (j: JahresDaten | null) => (j ? `${t.abschlussQuellen[j.quelle]}${j.status === "ENTWURF" ? ` (${tj.entwurf})` : ""}${j.quelleText ? `: ${j.quelleText}` : ""}` : null);
  if (e.abschluss) quellen.add(`${e.jahr}: ${lautQuelle(e.abschluss)}`);
  if (e.abschlussVorjahr) quellen.add(`${e.jahr - 1}: ${lautQuelle(e.abschlussVorjahr)}`);

  const postenZeile = (posten: Posten): Zelle[] => {
    const x = eigen[posten];
    const vj = eigenVj[posten];
    const laut = e.abschluss?.[posten] ?? null;
    const lautVj = e.abschlussVorjahr?.[posten] ?? null;
    const abweichung = x?.wert && laut ? laut.minus(x.wert) : null;
    const wesentlich = abweichung && abweichung.abs().greaterThanOrEqualTo(1);
    const veraenderung = x?.wert && vj?.wert ? x.wert.minus(vj.wert) : null;
    return [
      z.text(t.finanzen.posten[posten as keyof typeof t.finanzen.posten] ?? posten, { fett: true }),
      z.betrag(x?.wert, { fehlt: x ? x.herleitung : keine, hinweis: x?.wert ? x.herleitung : undefined, pruefen: x?.wert ? x.pruefen : undefined }),
      z.betrag(vj?.wert, { fehlt: vj ? vj.herleitung : keine }),
      z.betrag(veraenderung, { fehlt: keine }),
      laut ? z.betrag(laut) : z.text("–"),
      lautVj ? z.betrag(lautVj) : z.text("–"),
      wesentlich ? z.betrag(abweichung, { ton: "warnung", pruefen: tj.pruefen.abweichung }) : z.text(abweichung ? f.betrag(0) : "–"),
    ];
  };
  const spalten = [
    { titel: tj.spalten.posten },
    { titel: fuelle(tj.spalten.entwurf, { jahr: e.jahr }), typ: "betrag" as const },
    { titel: fuelle(tj.spalten.entwurf, { jahr: e.jahr - 1 }), typ: "betrag" as const },
    { titel: tj.spalten.veraenderung, typ: "betrag" as const },
    { titel: fuelle(tj.spalten.laut, { jahr: e.jahr }), typ: "betrag" as const },
    { titel: fuelle(tj.spalten.laut, { jahr: e.jahr - 1 }), typ: "betrag" as const },
    { titel: tj.spalten.abweichung, typ: "betrag" as const },
  ];

  abschnitte.push({
    id: "guv",
    titel: tj.abschnitte.guv,
    bloecke: [
      { art: "text", text: tj.postenHinweis, ton: "hinweis" },
      { art: "tabelle", spalten, zeilen: GUV_POSTEN.map(postenZeile) },
    ],
  });

  // Anschaffungskosten als Zusatzangabe (Buchwert braucht Abschreibungen)
  const ak = (bis: IsoDatum) =>
    e.kaufpreise.some((k) => k === null) ? null : e.kaufpreise.reduce((s: Decimal, k) => s.plus(k!), dezimal(0)).plus(e.investitionen.filter((i) => i.datum <= bis).reduce((s, i) => s.plus(i.betrag), dezimal(0)));
  abschnitte.push({
    id: "bilanz",
    titel: tj.abschnitte.bilanz,
    bloecke: [
      { art: "tabelle", spalten, zeilen: BILANZ_POSTEN.map(postenZeile) },
      {
        art: "angaben",
        zeilen: [
          { label: tj.angaben.anschaffungskosten, wert: z.betrag(ak(e.ende), { hinweis: tj.herleitung.anschaffungskosten, fehlt: tj.fehlt.kaufpreis, stichtag: e.ende }) },
          { label: fuelle(tj.angaben.anschaffungskostenVj, { jahr: e.jahr - 1 }), wert: z.betrag(ak(e.vorjahr.ende), { fehlt: tj.fehlt.kaufpreis, stichtag: e.vorjahr.ende }) },
        ],
      },
    ],
  });

  // Kennzahlen: Finanzkennzahlen laut Abschluss und Objektkennzahlen aus eigenen Daten
  const k = e.abschluss ? jahresKennzahlen(e.abschluss, e.abschlussVorjahr) : null;
  const kVj = e.abschlussVorjahr ? jahresKennzahlen(e.abschlussVorjahr, null) : null;
  const objekt = gruppenKennzahlen(e.haeuser, e.kredite.map((x) => x.daten), e.referenzwerte, e.ende);
  const objektVj = gruppenKennzahlen(e.haeuser, e.kredite.map((x) => x.daten), e.referenzwerte, plusTage(e.beginn, -1));
  const paar = (label: string, a: Zelle, b: Zelle, hinweis: string): Zelle[] => [z.text(label, { fett: true }), a, b, z.text(hinweis)];
  const betragOder = (d: Decimal | null | undefined, voll = true) => (voll ? z.betrag(d) : z.unbekannt("betrag"));
  abschnitte.push({
    id: "kennzahlen",
    titel: tj.abschnitte.kennzahlen,
    bloecke: [
      e.abschluss
        ? {
            art: "tabelle",
            titel: tj.finanzkennzahlen,
            spalten: [{ titel: tj.spalten.kennzahl }, { titel: String(e.jahr), typ: "betrag" }, { titel: String(e.jahr - 1), typ: "betrag" }, { titel: tj.spalten.formel }],
            zeilen: [
              paar("EBITDA", z.betrag(k?.ebitda), z.betrag(kVj?.ebitda), t.glossar.EBITDA.lang),
              paar("EBIT", z.betrag(k?.ebit), z.betrag(kVj?.ebit), t.glossar.EBIT.lang),
              paar("EBT", z.betrag(k?.ebt), z.betrag(kVj?.ebt), t.glossar.EBT.lang),
              paar(tj.kennzahlen.ergebnis, z.betrag(k?.jahresergebnisRechnerisch), z.betrag(kVj?.jahresergebnisRechnerisch), tj.kennzahlen.ergebnisFormel),
              paar(t.glossar.Eigenkapitalquote.kurz, z.prozent(k?.eigenkapitalquote), z.prozent(kVj?.eigenkapitalquote), t.glossar.Eigenkapitalquote.lang),
              paar(t.glossar.EBITDAMarge.kurz, z.prozent(k?.ebitdaMarge), z.prozent(kVj?.ebitdaMarge), t.glossar.EBITDAMarge.lang),
              paar(t.glossar.Zinsdeckung.kurz, z.faktor(k?.zinsdeckung), z.faktor(kVj?.zinsdeckung), t.glossar.Zinsdeckung.lang),
              paar(t.glossar.Nettoverschuldung.kurz, z.betrag(k?.nettoverschuldung), z.betrag(kVj?.nettoverschuldung), t.glossar.Nettoverschuldung.lang),
            ],
          }
        : { art: "text", text: fuelle(tj.keinAbschluss, { jahr: e.jahr }), ton: "warnung" },
      {
        art: "tabelle",
        titel: tj.objektkennzahlen,
        spalten: [{ titel: tj.spalten.kennzahl }, { titel: f.datum(e.ende), typ: "betrag" }, { titel: f.datum(plusTage(e.beginn, -1)), typ: "betrag" }, { titel: tj.spalten.formel }],
        zeilen: [
          paar(tb.angaben.verkehrswert, betragOder(objekt.verkehrswert, vollstaendig(objekt.luecken.verkehrswert)), betragOder(objektVj.verkehrswert, vollstaendig(objektVj.luecken.verkehrswert)), tj.kennzahlen.verkehrswert),
          paar(tb.angaben.restschuld, betragOder(objekt.restschuld, vollstaendig(objekt.luecken.restschuld)), betragOder(objektVj.restschuld, vollstaendig(objektVj.luecken.restschuld)), t.glossar.Restschuld.lang),
          paar(tb.angaben.istJahr, z.betrag(objekt.istJahr), z.betrag(objektVj.istJahr), tb.formeln.istJahr),
          paar("LTV", z.prozent(objekt.ltv), z.prozent(objektVj.ltv), tb.formeln.ltv),
          paar("DSCR", z.faktor(objekt.dscr), z.faktor(objektVj.dscr), tb.formeln.dscr),
          paar(tb.angaben.leerstandQuote, z.prozent(objekt.leerstandQuote, 1), z.prozent(objektVj.leerstandQuote, 1), tb.formeln.leerstand),
        ],
      },
    ],
  });

  // DATEV-Buchungsvorschläge
  const datev = datevBuchungen(e.kredite, e.beginn, e.ende, e.kontenrahmen, t.buchungsArten);
  abschnitte.push({
    id: "datev",
    titel: tj.abschnitte.datev,
    bloecke: [
      { art: "text", text: fuelle(tj.datevHinweis, { rahmen: e.kontenrahmen, ...DATEV_KONTEN[e.kontenrahmen] }), ton: "hinweis" },
      datev.length === 0
        ? { art: "text", text: tj.keineBuchungen }
        : {
            art: "tabelle",
            spalten: [
              { titel: DATEV_SPALTEN[6], typ: "datum" },
              { titel: DATEV_SPALTEN[3] },
              { titel: DATEV_SPALTEN[4] },
              { titel: DATEV_SPALTEN[0], typ: "betrag" },
              { titel: DATEV_SPALTEN[1] },
              { titel: DATEV_SPALTEN[7] },
              { titel: DATEV_SPALTEN[8] },
            ],
            zeilen: datev.map((d) => [z.datum(d.belegdatum), z.text(d.konto), z.text(d.gegenkonto), z.betrag(dezimal(d.umsatz)), z.text(d.sh), z.text(d.beleg), z.text(d.text)]),
          },
    ],
  });

  const untertitel = fuelle(tj.untertitel, { name: e.gesellschaft, jahr: e.jahr, von: f.datum(e.beginn), bis: f.datum(e.ende) }) + (e.zeitraumQuelle === "kalenderjahr" ? ` (${t.pruefungsunterlagen.kalenderjahr})` : "");
  return {
    version: 1,
    art: "JAHRESABSCHLUSS",
    titel: tj.titel,
    untertitel,
    mandant: e.mandant,
    umfang: e.gesellschaft,
    stichtag: e.ende,
    geschaeftsjahr: e.jahr,
    erstelltAm: e.erstelltAm.toISOString(),
    erstelltVon: e.erstelltVon,
    kennzeichnung: tj.kennzeichnung,
    abschnitte,
    luecken: sammleLuecken(abschnitte, tb.unbekannt, (anzahl, beispiele) => fuelle(t.berichtswesen.gebuendelt, { anzahl, beispiele })),
    quellen: [...quellen],
    datev: { kontenrahmen: e.kontenrahmen, zeilen: datev },
  };
}

/** Zahlen im KI-Text, die in den Fakten nicht vorkommen (zur Markierung vor der Übernahme). */
export function fremdeZahlen(text: string, fakten: string): string[] {
  const norm = (s: string) => s.replace(/[.\s]/g, "").replace(",", ".");
  const bekannt = new Set((fakten.match(/\d[\d.]*(,\d+)?/g) ?? []).map(norm));
  const gefunden = text.match(/\d{1,3}(\.\d{3})+(,\d+)?|\d+,\d+|\d{3,}/g) ?? [];
  return [...new Set(gefunden.filter((x) => !/^(19|20)\d{2}$/.test(x) && !bekannt.has(norm(x))))];
}

/** Fakten für den KI-Textentwurf: nur Werte aus dem eingefrorenen Bericht, je Zeile „Bezeichnung: Wert“. */
export function faktenAus(inhalt: Pick<BerichtInhalt, "abschnitte" | "umfang" | "untertitel">): string {
  const zeilen: string[] = [inhalt.untertitel];
  for (const a of inhalt.abschnitte) {
    if (a.id === "datev" || a.id === "text") continue;
    zeilen.push(`## ${a.titel}`);
    for (const b of a.bloecke) {
      if (b.art === "angaben") for (const x of b.zeilen) zeilen.push(`${x.label}: ${x.wert.text}`);
      if (b.art === "tabelle") {
        if (b.titel) zeilen.push(`### ${b.titel}`);
        zeilen.push(b.spalten.map((s) => s.titel).join(" | "));
        for (const r of b.zeilen) zeilen.push(r.map((c) => c.text).join(" | "));
      }
    }
  }
  return zeilen.join("\n");
}
