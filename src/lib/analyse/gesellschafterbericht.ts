/**
 * Fachabschnitte des Gesellschafterberichts (Prompt 10, Abschnitt 5.5): Brief der Geschäftsführung,
 * Das Jahr in Zahlen, Kapitalkonten (je Gesellschafter eine eigene Fassung), Häuser-Steckbriefe,
 * Finanzierung verständlich erklärt, Cashflow und Ausschüttung, Beschlussvorschläge. „Vermietung“
 * kommt aus dem Jahresbericht (`baueJahresbericht`). Rechnet nichts Neues: Kennzahlen aus
 * `kennzahlenAus`, Kapitalkonten über `kontosummen` (Zahlungssaldo), Cashflow aus `baueCashflow`.
 * Reine Funktionen.
 *
 * Datenschutz: Gesellschafternamen stehen nur in Tabellen und in den Fassungen je Gesellschafter,
 * nie in Fakten (die Fakten gehen an die KI). Eine Fassung enthält nur das eigene Kapitalkonto.
 */
import type { Texte } from "@/i18n";
import { fuelle } from "@/i18n/fuelle";
import type { Abschnitt, Block, Zelle } from "../bericht";
import { plusTage, type IsoDatum } from "../datum";
import type { Formatierer } from "../format";
import { dezimal, type Decimal } from "../geld";
import { kontosummen, type Bewegung } from "../kapitalkonto";
import type { CashflowKern } from "./cashflow";
import type { Fakt, FaktenSammler } from "./fakten";
import { vergleichsHelfer, type JahresEingabe } from "./jahresbericht";

export interface GesellschafterEingabe {
  jahr: JahresEingabe;
  /** Kernwerte aus dem Cashflow-Rechenweg; null, wenn weder „Cashflow und Ausschüttung“ noch „Beschlussvorschläge“ gewählt sind */
  cashflow: CashflowKern | null;
}

/** Fassung je Gesellschafter: ersetzt den Abschnitt „Kapitalkonten“ in der eigenen Word-Datei. */
export interface GesellschafterFassung {
  id: string;
  name: string;
  gesellschaftId: string;
  gesellschaft: string;
  mitgliedschaftId: string | null;
  bloecke: Block[];
}

type Luecken = Array<{ abschnitt: string; text: string }>;

const NULL = dezimal(0);
const summe = (l: Decimal[]) => l.reduce((x, y) => x.plus(y), NULL);

const zelleAus = (x: Fakt, o: Partial<Zelle> = {}): Zelle => ({
  text: x.text,
  typ: x.typ === "prozentpunkte" ? "zahl" : x.typ,
  roh: x.roh,
  ...(x.roh === null ? { unbekannt: true } : {}),
  hinweis: [x.id, x.herleitung, x.roh === null ? x.fehlt : null].filter(Boolean).join(": "),
  ...(x.stichtag ? { stichtag: x.stichtag } : {}),
  ...(x.quelle ? { quelle: x.quelle } : {}),
  ...o,
});

const betragZelle = (f: Formatierer, t: Texte, x: Decimal | null, o: Partial<Zelle> = {}): Zelle =>
  x === null ? { text: t.analysen.fakten.unbekannt, typ: "betrag", roh: null, unbekannt: true, ...o } : { text: f.betrag(x), typ: "betrag", roh: x.toFixed(2), ...o };

/** Kapitalkonto im Zeitraum: Stand am Vortag des Beginns, Bewegungen, Stand am Ende; unbekannt bei Bewegungen ohne Datum. */
function konto(bewegungen: Bewegung[], von: IsoDatum, bis: IsoDatum) {
  const ohneDatum = bewegungen.some((b) => b.datum === null);
  const darin = bewegungen.filter((b): b is Bewegung & { datum: IsoDatum } => b.datum !== null && b.datum >= von && b.datum <= bis);
  const s = kontosummen(darin);
  return {
    anfang: ohneDatum ? null : kontosummen(bewegungen, plusTage(von, -1)).saldo,
    ende: ohneDatum ? null : kontosummen(bewegungen, bis).saldo,
    einlagen: s.einlagen,
    rueckzahlungen: s.rueckzahlungen,
    ausschuettungen: s.ausschuettungen,
    darin,
    ohneDatum,
  };
}

export function baueGesellschafterbericht(e: GesellschafterEingabe, s: FaktenSammler, t: Texte, f: Formatierer): { abschnitte: Map<string, Abschnitt>; luecken: Luecken; fassungen: GesellschafterFassung[] } {
  const tg = t.analysen.gesellschafterbericht;
  const tj = t.analysen.jahresbericht;
  const titel = t.analysen.abschnitte;
  const j = e.jahr;
  const { von, bis } = j.angaben.zeitraum;
  const { zeile, tabelle, kopfStichtag, zeitraum, vp, vpText, vs } = vergleichsHelfer(j, s, t, f);
  const luecken: Luecken = [];
  const abschnitte = new Map<string, Abschnitt>();
  const unbekanntLuecke = (abschnitt: string, x: Fakt) => {
    if (x.roh === null) luecken.push({ abschnitt, text: `${x.bezeichnung}: ${x.fehlt ?? t.analysen.fakten.unbekannt}` });
  };
  const begriffe = (id: string, schluessel: Array<keyof Texte["glossar"]>): Block => {
    const zeilen = schluessel.map((k) => {
      const g = t.glossar[k] as { kurz: string; lang: string };
      s.begriff(id, g.kurz, g.lang);
      return { label: g.kurz, wert: { text: g.lang } };
    });
    return { art: "angaben", zeilen };
  };
  const mehrere = j.gesellschaften.length > 1;
  const restschuldIst = j.ist.luecken.restschuld.bekannt === 0 && j.ist.luecken.restschuld.fehlend > 0 ? null : j.ist.restschuld;
  const restschuldVor = j.vor ? (j.vor.luecken.restschuld.bekannt === 0 && j.vor.luecken.restschuld.fehlend > 0 ? null : j.vor.restschuld) : undefined;
  const alleBewegungen = j.gesellschafter.flatMap((g) => g.bewegungen);

  // ── Brief der Geschäftsführung ────────────────────────────────────────
  // Nur Text (KI oder eigener Text); die Fakten kommen aus dem ganzen Bericht.
  abschnitte.set("brief", { id: "brief", titel: titel.brief, bloecke: [] });

  // ── Das Jahr in Zahlen ────────────────────────────────────────────────
  {
    const id = "jahrInZahlen";
    const T = titel[id];
    const vwLeer = (k: typeof j.ist) => k.luecken.verkehrswert.bekannt === 0 && k.luecken.verkehrswert.fehlend > 0;
    const zahlungen = (z: { von: IsoDatum; bis: IsoDatum }) => konto(alleBewegungen, z.von, z.bis);
    const jetzt = zahlungen({ von, bis });
    const vorher = vp ? zahlungen(vp) : null;
    const best = [
      zeile(id, tj.zeilen.istJnkm, j.ist.istJahr, j.vor ? j.vor.istJahr : undefined, "betrag", "bestand", { quelle: tj.quellen.miete, herleitung: tj.herleitungen.istJnkm, fehlt: tj.fehlt.miete, stern: j.ist.luecken.miete.fehlend > 0 }),
      zeile(id, tj.zeilen.leerstand, j.ist.leerstandQuote, j.vor ? j.vor.leerstandQuote : undefined, "prozent", "bestand", { quelle: tj.quellen.miete, herleitung: tj.herleitungen.leerstand, fehlt: tj.fehlt.flaeche }),
      zeile(id, tj.zeilen.verkehrswert, vwLeer(j.ist) ? null : j.ist.verkehrswert, j.vor ? (vwLeer(j.vor) ? null : j.vor.verkehrswert) : undefined, "betrag", "bestand", { quelle: tj.quellen.verkehrswert, herleitung: tj.herleitungen.verkehrswert, fehlt: tj.fehlt.verkehrswert, stern: j.ist.luecken.verkehrswert.fehlend > 0 }),
      zeile(id, tj.zeilen.restschuld, restschuldIst, restschuldVor, "betrag", "bestand", { quelle: tj.quellen.salden, herleitung: tj.herleitungen.restschuld, fehlt: tj.fehlt.restschuld, stern: j.ist.luecken.restschuld.fehlend > 0 }),
      zeile(id, "LTV", j.ist.ltv, j.vor ? j.vor.ltv : undefined, "prozent", "bestand", { quelle: tj.quellen.salden, herleitung: tj.herleitungen.ltv, fehlt: tj.fehlt.restschuld }),
      zeile(id, tj.zeilen.liquiditaet, j.liquiditaet.wert, vs ? j.liquiditaet.vor : undefined, "betrag", "bestand", { quelle: tj.quellen.kontoauszug, fehlt: fuelle(tj.fehlt.kontostand, { gesellschaften: j.liquiditaet.fehlen.join(", ") || "–" }) }),
    ];
    const zr = [
      zeile(id, tg.zeilen.einlagen, j.gesellschafter.length ? jetzt.einlagen : null, vorher ? vorher.einlagen : undefined, "betrag", "zeitraum", { quelle: tj.quellen.kapital, fehlt: tj.keineGesellschafter }),
      zeile(id, tg.zeilen.ausschuettungen, j.gesellschafter.length ? jetzt.ausschuettungen.plus(jetzt.rueckzahlungen) : null, vorher ? vorher.ausschuettungen.plus(vorher.rueckzahlungen) : undefined, "betrag", "zeitraum", { quelle: tj.quellen.kapital, herleitung: tj.herleitungen.ausschuettungen, fehlt: tj.keineGesellschafter }),
    ];
    for (const z of [...best, ...zr]) unbekanntLuecke(T, z.ist);
    abschnitte.set(id, {
      id,
      titel: T,
      bloecke: [
        tabelle(best, kopfStichtag(bis), vs ? kopfStichtag(vs) : null, tj.bestandTitel),
        tabelle(zr, fuelle(tj.spalten.zeitraum, { zeitraum }), vpText ? fuelle(tj.spalten.zeitraum, { zeitraum: vpText }) : null, tj.zeitraumTitel),
        { art: "text", text: tg.begriffeTitel },
        begriffe(id, ["JNKM", "LTV", "Restschuld"]),
      ],
    });
  }

  // ── Kapitalkonten (je Gesellschafter eine Fassung) ────────────────────
  const fassungen: GesellschafterFassung[] = [];
  {
    const id = "kapitalkonto";
    const T = titel[id];
    const g = j.gesellschafter;
    const k = konto(alleBewegungen, von, bis);
    const basis = { quelle: tj.quellen.kapital, nachtragen: "/kapitalkonten" };
    const werte = [
      s.wert(id, tj.zeilen.gesellschafterAnzahl, dezimal(g.length), "zahl", { stichtag: bis, quelle: tj.quellen.kapital }),
      s.wert(id, fuelle(tg.zeilen.standAm, { datum: f.datum(plusTage(von, -1)) }), g.length ? k.anfang : null, "betrag", { ...basis, stichtag: plusTage(von, -1), herleitung: tg.herleitungen.stand, fehlt: k.ohneDatum ? tg.fehlt.ohneDatum : tj.keineGesellschafter }),
      s.wert(id, tg.zeilen.einlagen, k.einlagen, "betrag", { ...basis, zeitraum }),
      s.wert(id, tg.zeilen.rueckzahlungen, k.rueckzahlungen, "betrag", { ...basis, zeitraum }),
      s.wert(id, tg.zeilen.ausschuettungenOhne, k.ausschuettungen, "betrag", { ...basis, zeitraum }),
      s.wert(id, fuelle(tg.zeilen.standAm, { datum: f.datum(bis) }), g.length ? k.ende : null, "betrag", { ...basis, stichtag: bis, herleitung: tg.herleitungen.stand, fehlt: k.ohneDatum ? tg.fehlt.ohneDatum : tj.keineGesellschafter }),
    ];
    if (g.length === 0) luecken.push({ abschnitt: T, text: tj.keineGesellschafter });
    // Anzahl statt Namen in den Lücken (Lücken stehen auch in den Fassungen je Gesellschafter)
    const ohneDatum = g.filter((x) => x.bewegungen.some((b) => b.datum === null)).length;
    if (ohneDatum) luecken.push({ abschnitt: T, text: fuelle(tg.ohneDatumLuecke, { anzahl: ohneDatum }) });
    const summen: Block = { art: "angaben", zeilen: werte.map((x) => ({ label: x.bezeichnung, wert: zelleAus(x) })) };
    const hinweis: Block = { art: "text", text: tg.kapitalHinweis, ton: "hinweis" };
    const anfangKopf = fuelle(tg.spalten.standAm, { datum: f.datum(plusTage(von, -1)) });
    const endeKopf = fuelle(tg.spalten.standAm, { datum: f.datum(bis) });
    const bloecke: Block[] = [summen];
    if (g.length)
      bloecke.push({
        art: "tabelle",
        titel: tg.kontenTitel,
        spalten: [
          { titel: tj.spalten.gesellschafter },
          ...(mehrere ? [{ titel: tj.spalten.gesellschaft }] : []),
          { titel: tj.spalten.beteiligung, typ: "prozent" },
          { titel: anfangKopf, typ: "betrag" },
          { titel: tg.spalten.einlagen, typ: "betrag" },
          { titel: tg.spalten.rueckzahlungen, typ: "betrag" },
          { titel: tg.spalten.ausschuettungen, typ: "betrag" },
          { titel: endeKopf, typ: "betrag" },
        ],
        zeilen: g.map((x) => {
          const kx = konto(x.bewegungen, von, bis);
          return [
            { text: x.name },
            ...(mehrere ? [{ text: x.gesellschaft }] : []),
            x.beteiligung === null ? { text: "–" } : { text: f.prozent(x.beteiligung, 2), typ: "prozent" as const, roh: x.beteiligung.toString() },
            betragZelle(f, t, kx.anfang, kx.ohneDatum ? { hinweis: tg.fehlt.ohneDatum } : {}),
            betragZelle(f, t, kx.einlagen),
            betragZelle(f, t, kx.rueckzahlungen),
            betragZelle(f, t, kx.ausschuettungen),
            betragZelle(f, t, kx.ende, kx.ohneDatum ? { hinweis: tg.fehlt.ohneDatum } : {}),
          ];
        }),
      });
    bloecke.push(hinweis);
    abschnitte.set(id, { id, titel: T, bloecke });

    // Fassung je Gesellschafter: Summen der Gesellschaft(en) plus nur das eigene Konto
    for (const x of g) {
      const kx = konto(x.bewegungen, von, bis);
      const eigene: Block[] = [
        summen,
        { art: "text", text: fuelle(tg.ihrKonto, { name: x.name }) },
        {
          art: "angaben",
          zeilen: [
            { label: tj.spalten.gesellschafter, wert: { text: x.name } },
            { label: tj.spalten.gesellschaft, wert: { text: x.gesellschaft } },
            { label: tj.spalten.beteiligung, wert: x.beteiligung === null ? { text: "–" } : { text: f.prozent(x.beteiligung, 2), typ: "prozent", roh: x.beteiligung.toString() } },
          ],
        },
        {
          art: "tabelle",
          titel: tg.bewegungenTitel,
          spalten: [{ titel: tj.spalten.datum, typ: "datum" }, { titel: tg.spalten.art }, { titel: tj.spalten.betrag, typ: "betrag" }],
          zeilen: [
            [{ text: anfangKopf }, { text: "" }, betragZelle(f, t, kx.anfang, kx.ohneDatum ? { hinweis: tg.fehlt.ohneDatum } : {})],
            ...kx.darin.map((b) => [
              { text: f.datum(b.datum), typ: "datum" as const, roh: b.datum },
              { text: tg.arten[b.art] },
              betragZelle(f, t, b.art === "EINLAGE" ? b.betrag : b.betrag.negated()),
            ]),
            [{ text: endeKopf }, { text: "" }, betragZelle(f, t, kx.ende, kx.ohneDatum ? { hinweis: tg.fehlt.ohneDatum } : {})],
          ],
          zeilenArt: [null, ...kx.darin.map(() => null), "ergebnis"],
        },
        ...(kx.ohneDatum ? [{ art: "text" as const, text: tg.fehlt.ohneDatum, ton: "warnung" as const }] : []),
        hinweis,
      ];
      fassungen.push({ id: x.id, name: x.name, gesellschaftId: x.gesellschaftId, gesellschaft: x.gesellschaft, mitgliedschaftId: x.mitgliedschaftId, bloecke: eigene });
    }
  }

  // ── Unsere Häuser (Steckbriefe) ───────────────────────────────────────
  {
    const id = "haeuser";
    const T = titel[id];
    const h = j.haeuser;
    const gName = new Map(j.gesellschaften.map((x) => [x.id, x.name]));
    const anzahl = s.wert(id, tj.zeilen.haeuser, dezimal(h.length), "zahl", { stichtag: bis, quelle: tj.quellen.stamm });
    const bekannt = h.filter((x) => x.istJahr !== null);
    const jnkm = s.wert(id, tj.zeilen.istJnkm, bekannt.length ? summe(bekannt.map((x) => x.istJahr!)) : null, "betrag", { stichtag: bis, quelle: tj.quellen.miete, herleitung: tg.herleitungen.jnkmHaeuser, fehlt: tj.fehlt.miete });
    if (h.some((x) => x.mieteUnvollstaendig) && jnkm.roh !== null) jnkm.text = `${jnkm.text}*`;
    unbekanntLuecke(T, jnkm);
    const vw = (v: { stichtag: IsoDatum; wert: Decimal } | null): Zelle =>
      v ? { text: f.betrag(v.wert), typ: "betrag", roh: v.wert.toFixed(2), stichtag: v.stichtag, hinweis: fuelle(tj.wertVom, { datum: f.datum(v.stichtag) }) } : { text: t.analysen.fakten.unbekannt, typ: "betrag", roh: null, unbekannt: true };
    const jnkmZelle = (x: (typeof h)[number]): Zelle => {
      const z = betragZelle(f, t, x.istJahr);
      return x.mieteUnvollstaendig && x.istJahr !== null ? { ...z, text: `${z.text}*`, hinweis: tj.mieteUnvollstaendig } : z;
    };
    const leer = (x: (typeof h)[number]): Zelle => (x.leerstand === null ? { text: t.analysen.fakten.unbekannt, typ: "prozent", roh: null, unbekannt: true } : { text: f.prozent(x.leerstand, 1), typ: "prozent", roh: x.leerstand.toString() });
    const bloecke: Block[] = [{ art: "angaben", zeilen: [anzahl, jnkm].map((x) => ({ label: x.bezeichnung, wert: zelleAus(x) })) }];
    if (h.length)
      bloecke.push({
        art: "tabelle",
        titel: tg.uebersichtTitel,
        spalten: [
          { titel: tj.spalten.haus },
          ...(mehrere ? [{ titel: tj.spalten.gesellschaft }] : []),
          { titel: tg.spalten.einheiten, typ: "zahl" },
          { titel: tj.spalten.flaeche, typ: "flaeche" },
          { titel: tj.spalten.jnkm, typ: "betrag" },
          { titel: tg.spalten.leerstand, typ: "prozent" },
          { titel: fuelle(tg.spalten.verkehrswertAm, { datum: f.datum(bis) }), typ: "betrag" },
        ],
        zeilen: h.map((x) => [
          { text: x.name },
          ...(mehrere ? [{ text: gName.get(x.gesellschaftId) ?? "" }] : []),
          { text: String(x.wohnen + x.gewerbe + x.stellplaetze), typ: "zahl" as const, roh: String(x.wohnen + x.gewerbe + x.stellplaetze) },
          { text: f.flaeche(x.flaeche), typ: "flaeche" as const, roh: x.flaeche.toFixed(2) },
          jnkmZelle(x),
          leer(x),
          vw(x.verkehrswert),
        ]),
      });
    // Steckbrief je Haus (bei vielen Häusern nur die Übersicht)
    if (h.length && h.length <= 12)
      for (const x of h)
        bloecke.push({
          art: "tabelle",
          titel: x.name,
          spalten: [{ titel: tg.spalten.merkmal }, { titel: tg.spalten.wert }],
          zeilen: [
            ...(mehrere ? [[{ text: tj.spalten.gesellschaft }, { text: gName.get(x.gesellschaftId) ?? "" }]] : []),
            [{ text: tj.spalten.kaufdatum }, x.kaufdatum ? { text: f.datum(x.kaufdatum), typ: "datum" as const, roh: x.kaufdatum } : { text: t.analysen.fakten.unbekannt, unbekannt: true }],
            [{ text: tg.spalten.einheiten }, { text: fuelle(tg.einheitenText, { wohnen: x.wohnen, gewerbe: x.gewerbe, stellplaetze: x.stellplaetze }) }],
            [{ text: tj.spalten.flaeche }, { text: f.flaeche(x.flaeche), typ: "flaeche" as const, roh: x.flaeche.toFixed(2) }],
            [{ text: fuelle(tg.zeilen.jnkmAm, { datum: f.datum(bis) }) }, jnkmZelle(x)],
            [{ text: tg.spalten.leerstand }, leer(x)],
            [{ text: tg.zeilen.verkehrswert }, vw(x.verkehrswert)],
            [{ text: tj.spalten.kaufpreis }, betragZelle(f, t, x.kaufpreis)],
          ],
        });
    bloecke.push({ art: "text", text: tg.haeuserHinweis, ton: "hinweis" });
    abschnitte.set(id, { id, titel: T, bloecke });
  }

  // ── Finanzierung (verständlich) ───────────────────────────────────────
  {
    const id = "finanzierung";
    const T = titel[id];
    const kd = j.kapitaldienst;
    const stern = kd.fehlendeBuchungen > 0;
    const zeilen = [
      zeile(id, tj.zeilen.restschuld, restschuldIst, restschuldVor, "betrag", "bestand", { quelle: tj.quellen.salden, herleitung: tj.herleitungen.restschuld, fehlt: tj.fehlt.restschuld, stern: j.ist.luecken.restschuld.fehlend > 0 }),
      zeile(id, "LTV", j.ist.ltv, j.vor ? j.vor.ltv : undefined, "prozent", "bestand", { quelle: tj.quellen.salden, herleitung: tj.herleitungen.ltv, fehlt: tj.fehlt.restschuld }),
      zeile(id, "DSCR", j.ist.dscr, j.vor ? j.vor.dscr : undefined, "faktor", "bestand", { quelle: tj.quellen.buchungen, herleitung: t.analysen.rahmen.herleitungen.dscr, fehlt: t.analysen.rahmen.fehlt.kapitaldienst }),
      zeile(id, tg.zeilen.zinsen, kd.zinsen, kd.zinsenVor === null ? undefined : kd.zinsenVor, "betrag", "zeitraum", { quelle: tj.quellen.buchungen, herleitung: tj.herleitungen.buchungen, stern }),
      zeile(id, tg.zeilen.tilgung, kd.tilgung, kd.tilgungVor === null ? undefined : kd.tilgungVor, "betrag", "zeitraum", { quelle: tj.quellen.buchungen, herleitung: tj.herleitungen.buchungen, stern }),
    ];
    if (j.ist.luecken.restschuld.fehlend > 0) luecken.push({ abschnitt: T, text: fuelle(tj.restschuldUnvollstaendig, { fehlend: j.ist.luecken.restschuld.fehlend }) });
    if (stern) luecken.push({ abschnitt: T, text: fuelle(tj.buchungenFehlen, { anzahl: kd.fehlendeBuchungen }) });
    for (const z of zeilen) unbekanntLuecke(T, z.ist);
    const bestand = zeilen.slice(0, 3);
    const zeitraumZeilen = zeilen.slice(3);
    const bloecke: Block[] = [
      tabelle(bestand, kopfStichtag(bis), vs ? kopfStichtag(vs) : null, tj.bestandTitel),
      tabelle(zeitraumZeilen, fuelle(tj.spalten.zeitraum, { zeitraum }), vpText ? fuelle(tj.spalten.zeitraum, { zeitraum: vpText }) : null, tj.zeitraumTitel),
    ];
    if (j.kredite.length)
      bloecke.push({
        art: "tabelle",
        titel: tj.krediteTitel,
        spalten: [{ titel: tj.spalten.kredit }, { titel: fuelle(tj.spalten.restschuldAm, { datum: f.datum(bis) }), typ: "betrag" }, { titel: tj.spalten.zinssatz, typ: "prozent" }, { titel: tj.spalten.zinsbindung, typ: "datum" }],
        zeilen: j.kredite.map((k) => [
          { text: k.name },
          k.restschuld ? { text: f.betrag(k.restschuld.betrag), typ: "betrag" as const, roh: k.restschuld.betrag.toFixed(2), stichtag: k.restschuld.stichtag, hinweis: fuelle(tj.belegVom, { datum: f.datum(k.restschuld.stichtag) }) } : { text: t.analysen.fakten.unbekannt, typ: "betrag" as const, roh: null, unbekannt: true, hinweis: tj.fehlt.restschuld },
          k.zinssatz === null ? { text: t.analysen.fakten.unbekannt, typ: "prozent" as const, roh: null, unbekannt: true } : { text: f.prozent(k.zinssatz, 2), typ: "prozent" as const, roh: k.zinssatz.toString() },
          k.zinsbindungBis ? { text: f.datum(k.zinsbindungBis), typ: "datum" as const, roh: k.zinsbindungBis } : { text: "–" },
        ]),
      });
    bloecke.push({ art: "text", text: tg.begriffeTitel }, begriffe(id, ["Restschuld", "LTV", "DSCR", "Kapitaldienst", "Zinsbindung"]), { art: "text", text: tg.finanzierungHinweis, ton: "hinweis" });
    abschnitte.set(id, { id, titel: T, bloecke });
  }

  // ── Cashflow und Ausschüttung (Kurzfassung des Rechenwegs) ────────────
  /** Übernimmt einen Kernwert als eigenen Fakt des Abschnitts mit Verweis auf den Rechenweg. */
  const uebernimm = (id: string, x: Fakt, name = x.bezeichnung): Fakt =>
    s.wert(id, name, x.roh === null ? null : dezimal(x.roh), x.typ === "prozentpunkte" ? "zahl" : x.typ, {
      ...(x.stichtag ? { stichtag: x.stichtag } : {}),
      ...(x.zeitraum ? { zeitraum: x.zeitraum } : {}),
      ...(x.quelle ? { quelle: x.quelle } : {}),
      ...(x.fehlt ? { fehlt: x.fehlt } : {}),
      ...(x.nachtragen ? { nachtragen: x.nachtragen } : {}),
      herleitung: fuelle(tg.herleitungen.laut, { id: x.id }),
    });
  if (e.cashflow) {
    const id = "cashflowKurz";
    const T = titel[id];
    const c = e.cashflow;
    const werte = [
      uebernimm(id, c.kontoAnfang),
      uebernimm(id, c.nachKapitaldienst),
      uebernimm(id, c.einlage),
      uebernimm(id, c.ausschuettung),
      uebernimm(id, c.veraenderung),
      uebernimm(id, c.kontoEnde),
      uebernimm(id, c.nichtErklaert),
    ];
    const af = uebernimm(id, c.ausschuettungsfaehig);
    for (const x of [...werte, af]) unbekanntLuecke(T, x);
    const negativ = af.roh !== null && dezimal(af.roh).isNegative();
    abschnitte.set(id, {
      id,
      titel: T,
      bloecke: [
        {
          art: "tabelle",
          spalten: [{ titel: tj.spalten.kennzahl }, { titel: fuelle(tj.spalten.zeitraum, { zeitraum }), typ: "betrag" }],
          zeilen: werte.map((x) => [{ text: x.bezeichnung }, zelleAus(x)]),
          zeilenArt: werte.map((x, i) => (i === 4 ? "ergebnis" : i === 1 ? "zwischensumme" : null)),
        },
        { art: "angaben", zeilen: [{ label: af.bezeichnung, wert: zelleAus(af, { fett: true, ...(negativ ? { ton: "schlecht" as const } : {}) }) }] },
        { art: "text", text: negativ ? t.analysen.cashflow.keineAusschuettung : tg.cashflowHinweis, ton: negativ ? "warnung" : "hinweis" },
      ],
    });
  }

  // ── Beschlussvorschläge ───────────────────────────────────────────────
  {
    const id = "beschluesse";
    const bloecke: Block[] = [];
    if (e.cashflow) {
      const af = uebernimm(id, e.cashflow.ausschuettungsfaehig);
      bloecke.push({ art: "angaben", zeilen: [{ label: af.bezeichnung, wert: zelleAus(af) }] });
    }
    bloecke.push({ art: "text", text: tg.beschluesseHinweis, ton: "hinweis" });
    abschnitte.set(id, { id, titel: titel[id], bloecke });
  }

  return { abschnitte, luecken, fassungen };
}

/** Inhalt der Fassung eines Gesellschafters: Abschnitt „Kapitalkonten“ nur mit dem eigenen Konto. */
export function mitFassung<I extends { abschnitte: Abschnitt[]; untertitel?: string | null; gesellschafterFassungen?: GesellschafterFassung[] }>(inhalt: I, fassung: GesellschafterFassung, fuer: string): I {
  return {
    ...inhalt,
    untertitel: [inhalt.untertitel, fuer].filter(Boolean).join(" · "),
    abschnitte: inhalt.abschnitte.map((a) => (a.id === "kapitalkonto" ? { ...a, bloecke: fassung.bloecke } : a)),
    gesellschafterFassungen: undefined,
  };
}
