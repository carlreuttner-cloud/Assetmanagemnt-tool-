/**
 * Bankbericht je Gesellschaft oder Kredit (Teil 1, Phase 73): Objektdaten, Rent Roll, Leerstand,
 * JNKM Ist/Soll, Finanzierung, Kennzahlen (LTV, DSCR, ICR, Debt Yield), Covenant-Nachweis mit
 * Headroom, Sicherheiten, Bewertung mit Gutachtenhistorie und Liquidität, alles zum frei
 * gewählten Stichtag. Reine Funktion: rechnet mit denselben Bausteinen wie die Ansichten
 * (`gruppenKennzahlen`, `covenantKennzahlen`, `restschuldNachweis`, `kapitaldienstJahr`) und
 * liefert einen eingefrorenen `BerichtInhalt`. Nichts wird geschätzt oder als 0 ergänzt.
 */
import { fuelle, type Texte } from "@/i18n";
import { sammleLuecken, zellen, type Abschnitt, type BerichtInhalt, type Zelle } from "./bericht";
import { covenantPuffer } from "./covenant";
import type { IsoDatum } from "./datum";
import type { Formatierer } from "./format";
import { dezimal, type Decimal } from "./geld";
import { covenantKennzahlen, gruppenKennzahlen, istAktiv, verkehrswertEintragAm, vollstaendig, type HausDaten, type Kennzahlen, type Vollstaendigkeit } from "./kennzahlen";
import { aktiveSicherungen, kapitaldienstJahr, pruefeCovenant, restschuldNachweis, zinssatz, type KreditDaten, type ReferenzWert, istProzentKennzahl } from "./kredit";
import { aktuelleKontostaende } from "./liquiditaet";
import { jahresNettokaltmiete } from "./miete";
import { NUTZUNGSARTEN, inFlaeche, type Nutzungsart } from "./nutzungsart";

export interface BankberichtHaus extends HausDaten {
  name: string;
  adresse: string | null;
  gesellschaft: string;
  kaufdatum: IsoDatum | null;
}

export interface BankberichtEinheit {
  id: string;
  hausId: string;
  bezeichnung: string;
  lage: string | null;
  art: Nutzungsart;
  flaeche: Decimal;
  erwarteteMiete: Decimal | null;
  vertraege: Array<{ mieter: string; beginn: IsoDatum; ende: IsoDatum | null; istMiete: Decimal; sollMiete: Decimal; rueckstand: Decimal; rueckstandStichtag: IsoDatum | null }>;
}

export interface BankberichtKredit {
  daten: KreditDaten;
  name: string;
  bank: string | null;
  kreditnummer: string | null;
  covenants: Array<{ kennzahl: string; folge: "COVENANT" | "AUSSCHUETTUNGSSPERRE"; vergleich: "HOECHSTENS" | "MINDESTENS" | null; schwellenwert: Decimal | null; beschreibung: string | null }>;
}

export interface BankberichtEingabe {
  umfang: { art: "gesellschaft"; name: string } | { art: "kredit"; name: string; kreditId: string };
  mandant: string;
  stichtag: IsoDatum;
  erstelltAm: Date;
  erstelltVon: string;
  /** Häuser im Umfang (Gesellschaft: alle Häuser; Kredit: die belasteten Häuser) */
  haeuser: BankberichtHaus[];
  einheiten: BankberichtEinheit[];
  /** Kredite im Umfang (Gesellschaft: ihre Kredite; Kredit: alle Kredite der belasteten Häuser) */
  kredite: BankberichtKredit[];
  /** gesamte sichtbare Rechengrundlage für die Covenant-Prüfung (alle Häuser und Kredite) */
  alleHaeuser: HausDaten[];
  alleKredite: KreditDaten[];
  referenzwerte: ReferenzWert[];
  verkehrswerte: Array<{ hausId: string; stichtag: IsoDatum; wert: Decimal; quelle: string | null }>;
  gutachten: Array<{ hausId: string; stichtag: IsoDatum; gutachter: string | null; verfahren: string | null; anlass: string | null; verkehrswert: Decimal; ertragswert: Decimal | null; bodenwert: Decimal | null }>;
  sicherheiten: Array<{ art: string; glaeubiger: string; betrag: Decimal | null; rang: number | null; fundstelle: string | null; haeuser: string[]; kredite: string[]; quelle: string; stand: IsoDatum | null; eingetragenAm: IsoDatum | null; geloeschtAm: IsoDatum | null }>;
  konten: Array<{ id: string; konto: string; gesellschaft: string; stichtag: IsoDatum; betrag: Decimal; quelle: string | null }>;
  mindestliquiditaet: Decimal | null;
}

const spanne = (v: Vollstaendigkeit, f: Formatierer) => (v.von && v.bis ? (v.von === v.bis ? f.datum(v.von) : `${f.datum(v.von)} – ${f.datum(v.bis)}`) : undefined);

export function erstelleBankbericht(e: BankberichtEingabe, t: Texte, f: Formatierer): BerichtInhalt {
  const tb = t.bankbericht;
  const z = zellen(f, tb.unbekannt);
  const { stichtag } = e;
  const hausName = new Map(e.haeuser.map((h) => [h.id, h.name]));
  const quellen = new Set<string>([tb.quellen.mieterliste, tb.quellen.kreditdaten]);
  const abschnitte: Abschnitt[] = [];

  // Kennzahlen des Umfangs: bei einem Kredit wie im Covenant-Nachweis über alle belasteten Häuser
  // mit allen Krediten dieser Häuser anteilig, bei einer Gesellschaft Häuser und Kredite zu 100 %.
  const hauptKredit = e.umfang.art === "kredit" ? e.alleKredite.find((k) => k.id === (e.umfang as { kreditId: string }).kreditId) : undefined;
  const kz: Kennzahlen = hauptKredit
    ? covenantKennzahlen(hauptKredit, e.alleHaeuser, e.alleKredite, e.referenzwerte, stichtag)
    : gruppenKennzahlen(e.haeuser, e.kredite.map((k) => k.daten), e.referenzwerte, stichtag);

  // 1. Objektdaten
  abschnitte.push({
    id: "objekte",
    titel: tb.abschnitte.objekte,
    bloecke: [
      {
        art: "tabelle",
        spalten: [
          { titel: tb.spalten.haus },
          { titel: tb.spalten.adresse },
          { titel: tb.spalten.gesellschaft },
          { titel: tb.spalten.kaufdatum, typ: "datum" },
          { titel: tb.spalten.kaufpreis, typ: "betrag" },
          { titel: tb.spalten.einheiten, typ: "zahl" },
          { titel: tb.spalten.flaeche, typ: "flaeche" },
          { titel: tb.spalten.verkehrswert, typ: "betrag" },
          { titel: tb.spalten.stand, typ: "datum" },
          { titel: tb.spalten.quelle },
        ],
        zeilen: e.haeuser.map((h) => {
          const vw = verkehrswertEintragAm(h, stichtag);
          const quelle = vw ? (e.verkehrswerte.find((v) => v.hausId === h.id && v.stichtag === vw.stichtag)?.quelle ?? null) : null;
          if (quelle) quellen.add(`${tb.quellen.verkehrswert}: ${quelle} (${f.datum(vw!.stichtag)})`);
          const flaeche = h.einheiten.filter((x) => inFlaeche(x.art)).reduce((s, x) => s.plus(x.flaeche), dezimal(0));
          return [
            z.text(h.name, { fett: true }),
            z.text(h.adresse),
            z.text(h.gesellschaft),
            z.datum(h.kaufdatum, { fehlt: tb.fehlt.kaufdatum }),
            z.betrag(h.kaufpreis, { fehlt: tb.fehlt.kaufpreis }),
            z.zahl(h.einheiten.length),
            z.flaeche(flaeche),
            z.betrag(vw?.wert, { fehlt: tb.fehlt.verkehrswert, quelle: quelle ?? undefined, stichtag: vw?.stichtag }),
            vw ? z.datum(vw.stichtag) : z.text("–"),
            z.text(quelle ?? (vw ? tb.ohneQuelle : null), vw && !quelle ? { pruefen: tb.pruefen.ohneQuelle } : {}),
          ];
        }),
      },
    ],
  });

  // 2. Rent Roll
  const rentRoll: Zelle[][] = [];
  let summeSoll = dezimal(0);
  let summeIst = dezimal(0);
  let summeRueckstand = dezimal(0);
  for (const h of e.haeuser) {
    for (const x of e.einheiten.filter((y) => y.hausId === h.id)) {
      const aktiv = x.vertraege.filter((m) => istAktiv(m, stichtag));
      const einheit = x.lage ? `${x.bezeichnung} (${x.lage})` : x.bezeichnung;
      if (aktiv.length === 0) {
        rentRoll.push([
          z.text(h.name),
          z.text(einheit),
          z.text(t.nutzungsarten[x.art]),
          z.flaeche(x.flaeche),
          z.text(tb.leer, { ton: "warnung" }),
          z.text("–"),
          z.text("–"),
          z.text("–"),
          z.text("–"),
          z.text("–"),
          z.betrag(x.erwarteteMiete, { fehlt: tb.fehlt.erwarteteMiete }),
        ]);
        continue;
      }
      for (const m of aktiv) {
        summeSoll = summeSoll.plus(m.sollMiete);
        summeIst = summeIst.plus(m.istMiete);
        summeRueckstand = summeRueckstand.plus(m.rueckstand);
        rentRoll.push([
          z.text(h.name),
          z.text(einheit),
          z.text(t.nutzungsarten[x.art]),
          z.flaeche(x.flaeche),
          z.text(m.mieter),
          z.datum(m.beginn),
          m.ende ? z.datum(m.ende) : z.text(tb.unbefristet),
          z.betrag(m.sollMiete),
          z.betrag(m.istMiete, m.istMiete.lessThan(m.sollMiete) ? { ton: "warnung" } : {}),
          z.betrag(jahresNettokaltmiete(m.istMiete)),
          z.text("–"),
        ]);
      }
    }
  }
  abschnitte.push({
    id: "rentroll",
    titel: tb.abschnitte.rentroll,
    bloecke: [
      { art: "text", text: fuelle(tb.rentrollHinweis, { datum: f.datum(stichtag) }), ton: "hinweis" },
      {
        art: "tabelle",
        spalten: [
          { titel: tb.spalten.haus },
          { titel: tb.spalten.einheit },
          { titel: tb.spalten.nutzung },
          { titel: tb.spalten.flaeche, typ: "flaeche" },
          { titel: tb.spalten.mieter },
          { titel: tb.spalten.beginn, typ: "datum" },
          { titel: tb.spalten.ende, typ: "datum" },
          { titel: tb.spalten.sollMonat, typ: "betrag" },
          { titel: tb.spalten.istMonat, typ: "betrag" },
          { titel: tb.spalten.istJahr, typ: "betrag" },
          { titel: tb.spalten.erwartet, typ: "betrag" },
        ],
        zeilen: rentRoll,
        summe: [
          z.text(tb.summe, { fett: true }),
          z.text(""),
          z.text(""),
          z.text(""),
          z.text(""),
          z.text(""),
          z.text(""),
          z.betrag(summeSoll, { fett: true }),
          z.betrag(summeIst, { fett: true }),
          z.betrag(jahresNettokaltmiete(summeIst), { fett: true }),
          z.text(""),
        ],
      },
      ...(summeRueckstand.greaterThan(0) ? [{ art: "text" as const, text: fuelle(tb.rueckstaende, { betrag: f.betrag(summeRueckstand) }), ton: "warnung" as const }] : []),
    ],
  });

  // 3. Leerstand
  const erwarteteLuecke = kz.luecken.erwarteteMiete.fehlend > 0;
  abschnitte.push({
    id: "leerstand",
    titel: tb.abschnitte.leerstand,
    bloecke: [
      {
        art: "angaben",
        zeilen: [
          { label: tb.angaben.flaeche, wert: z.flaeche(kz.flaeche, { stichtag }) },
          { label: tb.angaben.leerFlaeche, wert: z.flaeche(kz.leerFlaeche, { stichtag }) },
          { label: tb.angaben.leerstandQuote, wert: z.prozent(kz.leerstandQuote, 1, { hinweis: tb.formeln.leerstand, stichtag }) },
          { label: tb.angaben.leereEinheiten, wert: z.text(`${kz.leereEinheiten} / ${kz.einheiten}`) },
        ],
      },
      {
        art: "tabelle",
        spalten: [
          { titel: tb.spalten.nutzung },
          { titel: tb.spalten.einheiten, typ: "zahl" },
          { titel: tb.spalten.leer, typ: "zahl" },
          { titel: tb.spalten.flaeche, typ: "flaeche" },
          { titel: tb.spalten.leerFlaeche, typ: "flaeche" },
          { titel: tb.spalten.quote, typ: "prozent" },
          { titel: tb.spalten.erwartetJahr, typ: "betrag" },
        ],
        zeilen: NUTZUNGSARTEN.filter((a) => kz.nachArt[a].einheiten > 0).map((a) => [
          z.text(t.nutzungsarten[a]),
          z.zahl(kz.nachArt[a].einheiten),
          z.zahl(kz.nachArt[a].leereEinheiten),
          z.flaeche(kz.nachArt[a].flaeche),
          z.flaeche(kz.nachArt[a].leerFlaeche),
          z.prozent(kz.leerstandQuoteNachArt[a], 1),
          z.betrag(jahresNettokaltmiete(kz.nachArt[a].erwartetLeerMonat)),
        ]),
      },
      ...(erwarteteLuecke ? [{ art: "text" as const, text: fuelle(tb.erwarteteFehlt, { anzahl: kz.luecken.erwarteteMiete.fehlend }), ton: "warnung" as const }] : []),
    ],
  });

  // 4. JNKM Ist/Soll
  const vollvermietung = erwarteteLuecke ? null : kz.sollJahr.plus(kz.erwartetLeerJahr);
  abschnitte.push({
    id: "miete",
    titel: tb.abschnitte.miete,
    bloecke: [
      {
        art: "angaben",
        zeilen: [
          { label: tb.angaben.sollJahr, wert: z.betrag(kz.sollJahr, { hinweis: tb.formeln.sollJahr, stichtag }) },
          { label: tb.angaben.istJahr, wert: z.betrag(kz.istJahr, { hinweis: tb.formeln.istJahr, stichtag }) },
          { label: tb.angaben.differenz, wert: z.betrag(kz.istJahr.minus(kz.sollJahr), { hinweis: tb.formeln.differenz, ton: kz.istJahr.lessThan(kz.sollJahr) ? "warnung" : undefined }) },
          { label: tb.angaben.erwartetLeer, wert: z.betrag(erwarteteLuecke && kz.erwartetLeerJahr.isZero() ? null : kz.erwartetLeerJahr, { hinweis: tb.formeln.erwartetLeer, pruefen: erwarteteLuecke ? tb.pruefen.unvollstaendig : undefined }) },
          { label: tb.angaben.vollvermietung, wert: z.betrag(vollvermietung, { hinweis: tb.formeln.vollvermietung, fehlt: tb.fehlt.erwarteteMiete }) },
          { label: tb.angaben.sollProM2, wert: kz.sollProM2 ? { ...z.betrag(kz.sollProM2), text: `${f.betrag(kz.sollProM2)} / m²` } : z.unbekannt("betrag") },
        ],
      },
    ],
  });

  // 5. Finanzierung
  const kreditZeilen: Zelle[][] = [];
  const sicherungsZeilen: Zelle[][] = [];
  for (const k of e.kredite) {
    const d = k.daten;
    const rest = restschuldNachweis(d, stichtag);
    const kd = kapitaldienstJahr(d, e.referenzwerte, stichtag);
    const satz = zinssatz(d, e.referenzwerte, stichtag);
    const belegText = rest
      ? rest.herkunft === "nichtAusgezahlt"
        ? tb.nichtAusgezahlt
        : `${rest.quelle ? t.saldoQuellen[rest.quelle] : tb.ohneQuelle}${rest.quelleText ? `: ${rest.quelleText}` : ""}`
      : null;
    if (rest && rest.herkunft !== "nichtAusgezahlt") quellen.add(`${tb.quellen.restschuld} ${k.name}: ${belegText} (${f.datum(rest.stichtag)})`);
    const anteil = e.umfang.art === "kredit" ? d.haeuser.filter((x) => hausName.has(x.hausId)).map((x) => `${hausName.get(x.hausId)} ${f.prozent(x.anteilProzent, 0)}`).join(", ") : null;
    kreditZeilen.push([
      z.text(k.name, { fett: d.id === hauptKredit?.id }),
      z.text([k.bank, k.kreditnummer].filter(Boolean).join(" · ") || null),
      z.betrag(d.ursprungsbetrag),
      z.betrag(rest?.betrag, { fehlt: tb.fehlt.restschuld, stichtag: rest?.stichtag }),
      rest ? z.datum(rest.stichtag, rest.stichtag < stichtag ? { pruefen: fuelle(tb.pruefen.alterSaldo, { datum: f.datum(rest.stichtag) }) } : {}) : z.text("–"),
      z.text(belegText),
      z.prozent(satz, 3, { fehlt: d.zinsArt === "FEST" ? tb.fehlt.sollzins : tb.fehlt.referenzzins }),
      z.text(t.zinsArten[d.zinsArt]),
      d.zinsArt === "FEST" ? z.datum(d.zinsbindungBis, { fehlt: tb.fehlt.zinsbindung }) : z.text(tb.variabel),
      z.datum(d.laufzeitBis, { fehlt: tb.fehlt.laufzeit }),
      z.betrag(kd?.zins, { fehlt: tb.fehlt.kapitaldienst }),
      z.betrag(kd?.tilgung, { fehlt: tb.fehlt.kapitaldienst }),
      z.text(
        kd ? (kd.quelle === "buchungen" && kd.von && kd.bis ? fuelle(tb.kdBuchungen, { von: f.datum(kd.von), bis: f.datum(kd.bis) }) : tb.kdSchaetzung) : null,
        kd?.quelle === "schaetzung" ? { pruefen: tb.pruefen.schaetzung } : {},
      ),
      ...(anteil !== null ? [z.text(anteil)] : []),
    ]);
    for (const s of aktiveSicherungen(d, stichtag)) {
      sicherungsZeilen.push([z.text(k.name), z.text(s.art), z.prozent(s.satz, 3), z.betrag(s.nominal, { text: s.nominal ? f.betrag(s.nominal) : tb.gesamteRestschuld, unbekannt: false }), z.datum(s.beginn), z.datum(s.ende), z.text(s.bank), z.text(s.quelle)]);
    }
  }
  abschnitte.push({
    id: "finanzierung",
    titel: tb.abschnitte.finanzierung,
    bloecke: [
      { art: "text", text: tb.finanzierungHinweis, ton: "hinweis" },
      {
        art: "tabelle",
        spalten: [
          { titel: tb.spalten.kredit },
          { titel: tb.spalten.bank },
          { titel: tb.spalten.ursprung, typ: "betrag" },
          { titel: tb.spalten.restschuld, typ: "betrag" },
          { titel: tb.spalten.stand, typ: "datum" },
          { titel: tb.spalten.beleg },
          { titel: tb.spalten.zinssatz, typ: "prozent" },
          { titel: tb.spalten.zinsart },
          { titel: tb.spalten.zinsbindung, typ: "datum" },
          { titel: tb.spalten.laufzeit, typ: "datum" },
          { titel: tb.spalten.zins12, typ: "betrag" },
          { titel: tb.spalten.tilgung12, typ: "betrag" },
          { titel: tb.spalten.kdQuelle },
          ...(e.umfang.art === "kredit" ? [{ titel: tb.spalten.anteil }] : []),
        ],
        zeilen: kreditZeilen,
      },
      ...(sicherungsZeilen.length > 0
        ? [
            {
              art: "tabelle" as const,
              titel: tb.zinssicherungen,
              spalten: [
                { titel: tb.spalten.kredit },
                { titel: tb.spalten.art },
                { titel: tb.spalten.satz, typ: "prozent" as const },
                { titel: tb.spalten.nominal, typ: "betrag" as const },
                { titel: tb.spalten.beginn, typ: "datum" as const },
                { titel: tb.spalten.ende, typ: "datum" as const },
                { titel: tb.spalten.bank },
                { titel: tb.spalten.quelle },
              ],
              zeilen: sicherungsZeilen,
            },
          ]
        : []),
    ],
  });

  // 6. Kennzahlen
  const restVoll = vollstaendig(kz.luecken.restschuld);
  const vwVoll = vollstaendig(kz.luecken.verkehrswert);
  const kdVoll = vollstaendig(kz.luecken.kapitaldienst);
  const debtYield = restVoll && kz.restschuld.greaterThan(0) ? kz.istJahr.times(100).dividedBy(kz.restschuld) : null;
  const teilweise = (v: Vollstaendigkeit) => (v.fehlend > 0 && v.bekannt > 0 ? fuelle(tb.pruefen.teilsumme, { fehlend: v.fehlend, gesamt: v.fehlend + v.bekannt }) : undefined);
  abschnitte.push({
    id: "kennzahlen",
    titel: tb.abschnitte.kennzahlen,
    bloecke: [
      ...(hauptKredit ? [{ art: "text" as const, text: tb.kennzahlenKredit, ton: "hinweis" as const }] : []),
      {
        art: "angaben",
        zeilen: [
          { label: tb.angaben.verkehrswert, wert: z.betrag(kz.luecken.verkehrswert.bekannt > 0 ? kz.verkehrswert : null, { hinweis: spanne(kz.luecken.verkehrswert, f) ? fuelle(tb.formeln.stichtage, { spanne: spanne(kz.luecken.verkehrswert, f)! }) : tb.fehlt.verkehrswert, pruefen: teilweise(kz.luecken.verkehrswert) }) },
          { label: tb.angaben.restschuld, wert: z.betrag(kz.luecken.restschuld.bekannt > 0 || kz.luecken.restschuld.fehlend === 0 ? kz.restschuld : null, { hinweis: spanne(kz.luecken.restschuld, f) ? fuelle(tb.formeln.stichtageBeleg, { spanne: spanne(kz.luecken.restschuld, f)! }) : tb.fehlt.restschuld, pruefen: teilweise(kz.luecken.restschuld) }) },
          { label: tb.angaben.istJahr, wert: z.betrag(kz.istJahr, { hinweis: tb.formeln.istJahr, stichtag }) },
          { label: tb.angaben.zinsen, wert: z.betrag(kdVoll ? kz.zinsenJahr : null, { hinweis: kdVoll ? tb.formeln.zinsen : tb.fehlt.kapitaldienst }) },
          { label: tb.angaben.kapitaldienst, wert: z.betrag(kdVoll ? kz.kapitaldienstJahr : null, { hinweis: kdVoll ? tb.formeln.kapitaldienst : tb.fehlt.kapitaldienst, pruefen: kdVoll && kz.luecken.kapitaldienst.geschaetzt > 0 ? tb.pruefen.schaetzung : undefined }) },
          { label: "LTV", wert: z.prozent(kz.ltv, 2, { hinweis: kz.ltv ? tb.formeln.ltv : !restVoll ? tb.fehlt.restschuld : !vwVoll ? tb.fehlt.verkehrswert : tb.formeln.ltv }) },
          { label: "DSCR", wert: z.faktor(kz.dscr, { hinweis: kz.dscr ? tb.formeln.dscr : tb.fehlt.kapitaldienst }) },
          { label: "ICR", wert: z.faktor(kz.icr, { hinweis: kz.icr ? tb.formeln.icr : tb.fehlt.kapitaldienst }) },
          { label: tb.angaben.debtYield, wert: z.prozent(debtYield, 2, { hinweis: debtYield ? tb.formeln.debtYield : tb.fehlt.restschuld }) },
          { label: tb.angaben.noi, wert: z.betrag(kz.noi, { hinweis: kz.noi ? tb.formeln.noi : tb.fehlt.bewirtschaftung }) },
          { label: tb.angaben.debtYieldNoi, wert: z.prozent(kz.debtYieldNoi, 2, { hinweis: kz.debtYieldNoi ? tb.formeln.debtYieldNoi : kz.noi === null ? tb.fehlt.bewirtschaftung : tb.fehlt.restschuld }) },
        ],
      },
    ],
  });

  // 7. Covenant-Nachweis mit Headroom
  const covZeilen: Zelle[][] = [];
  for (const k of e.kredite) {
    if (k.covenants.length === 0) continue;
    const ckz = covenantKennzahlen(k.daten, e.alleHaeuser, e.alleKredite, e.referenzwerte, stichtag);
    for (const c of k.covenants) {
      const p = pruefeCovenant(c, { LTV: ckz.ltv, DSCR: ckz.dscr, ICR: ckz.icr });
      const puffer = covenantPuffer(c, ckz);
      const ltv = istProzentKennzahl(c.kennzahl);
      const wert = (x: Decimal | null) => (ltv ? z.prozent(x, 2) : z.faktor(x));
      const status = p.eingehalten === null ? "offen" : p.eingehalten ? "eingehalten" : "verletzt";
      covZeilen.push([
        z.text(k.name),
        z.text(t.kredite.folgen[c.folge]),
        z.text(c.beschreibung ? `${c.kennzahl} – ${c.beschreibung}` : c.kennzahl),
        z.text(c.vergleich && c.schwellenwert !== null ? `${t.vergleiche[c.vergleich]} ${ltv ? f.prozent(c.schwellenwert, 2) : f.faktor(c.schwellenwert, 2)}` : tb.manuell),
        wert(p.wert),
        puffer ? { ...wert(puffer.abstand), text: ltv ? `${f.zahl(puffer.abstand, 2)} %-P.` : f.faktor(puffer.abstand, 2), ton: puffer.eingehalten ? "gut" : "schlecht" } : z.text("–"),
        z.text(puffer?.spielraum.map((s) => `${(puffer.eingehalten ? t.kredite.spielraum : t.kredite.spielraumNoetig)[s.art]} ${f.betrag(s.betrag.abs())}`).join("; ") || null),
        z.text(tb.status[status], { fett: true, ton: status === "verletzt" ? "schlecht" : status === "eingehalten" ? "gut" : "warnung", pruefen: status === "offen" ? tb.pruefen.covenantOffen : undefined }),
      ]);
    }
  }
  abschnitte.push({
    id: "covenants",
    titel: tb.abschnitte.covenants,
    bloecke:
      covZeilen.length === 0
        ? [{ art: "text", text: tb.keineCovenants }]
        : [
            { art: "text", text: tb.covenantHinweis, ton: "hinweis" },
            {
              art: "tabelle",
              spalten: [
                { titel: tb.spalten.kredit },
                { titel: tb.spalten.art },
                { titel: tb.spalten.kennzahl },
                { titel: tb.spalten.bedingung },
                { titel: tb.spalten.ist },
                { titel: tb.spalten.headroom },
                { titel: tb.spalten.spielraum },
                { titel: tb.spalten.status },
              ],
              zeilen: covZeilen,
            },
          ],
  });

  // 8. Sicherheiten (am Stichtag bestehend)
  const sicherheiten = e.sicherheiten.filter((s) => (!s.eingetragenAm || s.eingetragenAm <= stichtag) && (!s.geloeschtAm || s.geloeschtAm > stichtag));
  for (const s of sicherheiten) quellen.add(`${tb.quellen.sicherheit}: ${s.quelle}${s.stand ? ` (${f.datum(s.stand)})` : ""}`);
  abschnitte.push({
    id: "sicherheiten",
    titel: tb.abschnitte.sicherheiten,
    bloecke:
      sicherheiten.length === 0
        ? [{ art: "text", text: tb.keineSicherheiten, ton: "warnung" }]
        : [
            {
              art: "tabelle",
              spalten: [
                { titel: tb.spalten.rang, typ: "zahl" },
                { titel: tb.spalten.art },
                { titel: tb.spalten.glaeubiger },
                { titel: tb.spalten.betrag, typ: "betrag" },
                { titel: tb.spalten.haeuser },
                { titel: tb.spalten.kredite },
                { titel: tb.spalten.fundstelle },
                { titel: tb.spalten.quelle },
                { titel: tb.spalten.stand, typ: "datum" },
              ],
              zeilen: sicherheiten.map((s) => [
                s.rang === null ? z.text("–") : z.zahl(s.rang),
                z.text(s.art),
                z.text(s.glaeubiger),
                z.betrag(s.betrag, { fehlt: tb.fehlt.sicherheitBetrag }),
                z.text(s.haeuser.join(", ") || null),
                z.text(s.kredite.join(", ") || null),
                z.text(s.fundstelle),
                z.text(s.quelle),
                s.stand ? z.datum(s.stand) : z.text("–"),
              ]),
            },
          ],
  });

  // 9. Bewertung mit Gutachtenhistorie
  const historie = e.verkehrswerte.filter((v) => v.stichtag <= stichtag && hausName.has(v.hausId)).sort((a, b) => (hausName.get(a.hausId) ?? "").localeCompare(hausName.get(b.hausId) ?? "", "de") || b.stichtag.localeCompare(a.stichtag));
  const gutachten = e.gutachten.filter((g) => g.stichtag <= stichtag && hausName.has(g.hausId)).sort((a, b) => b.stichtag.localeCompare(a.stichtag));
  for (const g of gutachten) quellen.add(`${tb.quellen.gutachten} ${g.gutachter ?? tb.ohneGutachter}, ${f.datum(g.stichtag)} (${hausName.get(g.hausId)})`);
  abschnitte.push({
    id: "bewertung",
    titel: tb.abschnitte.bewertung,
    bloecke: [
      {
        art: "tabelle",
        titel: tb.verkehrswertHistorie,
        spalten: [{ titel: tb.spalten.haus }, { titel: tb.spalten.stichtag, typ: "datum" }, { titel: tb.spalten.verkehrswert, typ: "betrag" }, { titel: tb.spalten.quelle }],
        zeilen: historie.map((v) => [z.text(hausName.get(v.hausId)), z.datum(v.stichtag), z.betrag(v.wert), z.text(v.quelle ?? tb.ohneQuelle)]),
      },
      gutachten.length === 0
        ? { art: "text", text: tb.keineGutachten }
        : {
            art: "tabelle",
            titel: tb.gutachtenHistorie,
            spalten: [
              { titel: tb.spalten.haus },
              { titel: tb.spalten.stichtag, typ: "datum" },
              { titel: tb.spalten.gutachter },
              { titel: tb.spalten.verfahren },
              { titel: tb.spalten.anlass },
              { titel: tb.spalten.verkehrswert, typ: "betrag" },
              { titel: tb.spalten.ertragswert, typ: "betrag" },
              { titel: tb.spalten.bodenwert, typ: "betrag" },
            ],
            zeilen: gutachten.map((g) => [
              z.text(hausName.get(g.hausId)),
              z.datum(g.stichtag),
              z.text(g.gutachter),
              z.text(g.verfahren),
              z.text(g.anlass),
              z.betrag(g.verkehrswert),
              g.ertragswert ? z.betrag(g.ertragswert) : z.text("–"),
              g.bodenwert ? z.betrag(g.bodenwert) : z.text("–"),
            ]),
          },
    ],
  });

  // 10. Liquidität
  const konten = aktuelleKontostaende(e.konten, stichtag) as BankberichtEingabe["konten"];
  for (const k of konten) if (k.quelle) quellen.add(`${tb.quellen.konto} ${k.konto}: ${k.quelle} (${f.datum(k.stichtag)})`);
  const bestand = konten.length > 0 ? konten.reduce((s, k) => s.plus(k.betrag), dezimal(0)) : null;
  const kontoSpanne = konten.length > 0 ? spanne({ bekannt: konten.length, fehlend: 0, geschaetzt: 0, von: konten.map((k) => k.stichtag).sort()[0], bis: konten.map((k) => k.stichtag).sort().at(-1)! }, f) : undefined;
  abschnitte.push({
    id: "liquiditaet",
    titel: tb.abschnitte.liquiditaet,
    bloecke: [
      ...(konten.length > 0
        ? [
            {
              art: "tabelle" as const,
              spalten: [{ titel: tb.spalten.konto }, { titel: tb.spalten.gesellschaft }, { titel: tb.spalten.stand, typ: "datum" as const }, { titel: tb.spalten.betrag, typ: "betrag" as const }, { titel: tb.spalten.quelle }],
              zeilen: konten.map((k) => [z.text(k.konto), z.text(k.gesellschaft), z.datum(k.stichtag, k.stichtag < stichtag ? { pruefen: fuelle(tb.pruefen.alterKontostand, { datum: f.datum(k.stichtag) }) } : {}), z.betrag(k.betrag), z.text(k.quelle ?? tb.ohneQuelle)]),
            },
          ]
        : []),
      {
        art: "angaben",
        zeilen: [
          { label: tb.angaben.bestand, wert: z.betrag(bestand, { hinweis: kontoSpanne ? fuelle(tb.formeln.stichtage, { spanne: kontoSpanne }) : undefined, fehlt: tb.fehlt.kontostand }) },
          { label: tb.angaben.mindestliquiditaet, wert: z.betrag(e.mindestliquiditaet, { fehlt: tb.fehlt.mindestliquiditaet }) },
          {
            label: tb.angaben.abstandMindest,
            wert: z.betrag(bestand && e.mindestliquiditaet ? bestand.minus(e.mindestliquiditaet) : null, {
              hinweis: bestand && e.mindestliquiditaet ? tb.formeln.abstandMindest : tb.fehlt.abstand,
              ton: bestand && e.mindestliquiditaet ? (bestand.lessThan(e.mindestliquiditaet) ? "schlecht" : "gut") : undefined,
            }),
          },
        ],
      },
    ],
  });

  return {
    version: 1,
    art: "BANKBERICHT",
    titel: tb.titel,
    untertitel: fuelle(e.umfang.art === "kredit" ? tb.untertitelKredit : tb.untertitelGesellschaft, { name: e.umfang.name, datum: f.datum(stichtag) }),
    mandant: e.mandant,
    umfang: e.umfang.name,
    stichtag,
    geschaeftsjahr: null,
    erstelltAm: e.erstelltAm.toISOString(),
    erstelltVon: e.erstelltVon,
    kennzeichnung: null,
    abschnitte,
    luecken: sammleLuecken(abschnitte, tb.unbekannt, (anzahl, beispiele) => fuelle(t.berichtswesen.gebuendelt, { anzahl, beispiele })),
    quellen: [...quellen],
  };
}
