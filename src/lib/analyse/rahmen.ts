/**
 * Rahmenabschnitte jeder Analyse (Prompt 10, Abschnitt 5): „Auf einen Blick“ (Kennzahlen mit
 * Vorperiode und Δ), „Risiken und Chancen“ (aus den Warnungen der Übersicht) und „Ausblick“ (nur
 * Termine aus den Daten der nächsten zwölf Monate). Rechnet nichts selbst: Kennzahlen kommen aus
 * `kennzahlenAus` (src/lib/kennzahlen.ts), Vergleiche aus dem Faktensammler. Reine Funktionen.
 *
 * Regeln: unbekannt bleibt unbekannt (`null`); eine Summe mit fehlenden Teilen bleibt sichtbar, ist
 * aber als unvollständig markiert und steht in den Datenlücken; Bestandsgrößen tragen ihren Stichtag.
 */
import type { Texte } from "@/i18n";
import { fuelle } from "@/i18n/fuelle";
import type { Abschnitt, AnalyseAngaben, Block, Zelle } from "../bericht";
import type { IsoDatum } from "../datum";
import type { Formatierer } from "../format";
import { dezimal, type Decimal } from "../geld";
import type { Kennzahlen, LueckenArt, Vollstaendigkeit } from "../kennzahlen";
import type { Fakt, FaktenSammler } from "./fakten";

export interface RisikoEintrag {
  stufe: "hoch" | "mittel";
  /** Thema (Bezeichnung der Warnungsart) */
  art: string;
  objekt: string;
  text: string;
}

export interface TerminEintrag {
  datum: IsoDatum;
  art: string;
  objekt: string;
  grundlage: string;
}

export interface RahmenEingabe {
  angaben: AnalyseAngaben;
  /** Kennzahlen zum Ende des Zeitraums */
  ist: Kennzahlen;
  /** Kennzahlen zum Vergleichsstichtag (null ohne Vorperiodenvergleich) */
  vor: Kennzahlen | null;
  /** Vergleichsstichtag der Bestandsgrößen; fehlt = Ende der Vorperiode (Halbjahr: 31.12. Vorjahr) */
  vorherStichtag?: IsoDatum | null;
  risiken: RisikoEintrag[];
  termine: TerminEintrag[];
  /** Anzahl der Mietverträge, die im Ausblickszeitraum enden */
  mietenden: number;
  ausblick: { von: IsoDatum; bis: IsoDatum };
}

type KennzahlSchluessel = keyof Texte["analysen"]["rahmen"]["kennzahlen"];

interface KennzahlDef {
  schluessel: KennzahlSchluessel;
  typ: Fakt["typ"];
  wert: (k: Kennzahlen) => Decimal | null;
  /** Lückenarten, deren Teile die Summe bilden (für „unvollständig“) */
  teile?: LueckenArt[];
  quelle: keyof Texte["analysen"]["rahmen"]["quellen"];
  fehlt: keyof Texte["analysen"]["rahmen"]["fehlt"];
  stellen?: number;
}

/** Kennzahlen „Auf einen Blick“ in fester Reihenfolge (6–8 Werte laut Prompt). */
const KENNZAHLEN: KennzahlDef[] = [
  { schluessel: "istJnkm", typ: "betrag", wert: (k) => k.istJahr, teile: ["miete"], quelle: "miete", fehlt: "miete" },
  { schluessel: "leerstand", typ: "prozent", wert: (k) => k.leerstandQuote, quelle: "miete", fehlt: "miete" },
  { schluessel: "verkehrswert", typ: "betrag", wert: (k) => k.verkehrswert, teile: ["verkehrswert"], quelle: "verkehrswert", fehlt: "verkehrswert" },
  { schluessel: "restschuld", typ: "betrag", wert: (k) => k.restschuld, teile: ["restschuld"], quelle: "kredit", fehlt: "restschuld" },
  { schluessel: "ltv", typ: "prozent", wert: (k) => k.ltv, quelle: "kredit", fehlt: "restschuld" },
  { schluessel: "dscr", typ: "faktor", wert: (k) => k.dscr, quelle: "kredit", fehlt: "kapitaldienst" },
  { schluessel: "noi", typ: "betrag", wert: (k) => k.noi, quelle: "noi", fehlt: "bewirtschaftung" },
  { schluessel: "cashflow", typ: "betrag", wert: (k) => k.cashflow, quelle: "noi", fehlt: "bewirtschaftung" },
];

/** Teile einer Summe: null, wenn kein Teil bekannt ist; sonst Anzahl fehlend/gesamt. */
function vollstaendigkeit(k: Kennzahlen, teile: LueckenArt[] | undefined): { leer: boolean; fehlend: number; gesamt: number } {
  if (!teile) return { leer: false, fehlend: 0, gesamt: 0 };
  const v: Vollstaendigkeit[] = teile.map((x) => k.luecken[x]);
  const fehlend = v.reduce((s, x) => s + x.fehlend, 0);
  const bekannt = v.reduce((s, x) => s + x.bekannt, 0);
  return { leer: bekannt === 0 && fehlend > 0, fehlend, gesamt: fehlend + bekannt };
}

const mitVergleich = (a: AnalyseAngaben) => a.vergleich !== "PLAN" && a.vorperiode !== null;

/**
 * Baut die Rahmenabschnitte der gewählten Gliederung. Fakten landen im Sammler (Kennungen über den
 * ganzen Bericht); zurück kommen die Abschnitte je ID und die Datenlücken.
 */
export function baueRahmen(e: RahmenEingabe, s: FaktenSammler, t: Texte, f: Formatierer, nachtragen = "/fehlende-daten"): { abschnitte: Map<string, Abschnitt>; luecken: Array<{ abschnitt: string; text: string }> } {
  const tr = t.analysen.rahmen;
  const titel = t.analysen.abschnitte;
  const a = e.angaben;
  const luecken: Array<{ abschnitt: string; text: string }> = [];
  const abschnitte = new Map<string, Abschnitt>();
  const stichtag = a.zeitraum.bis;
  const vorher = mitVergleich(a) ? (e.vorherStichtag ?? a.vorperiode!.bis) : null;

  // ── Auf einen Blick ───────────────────────────────────────────────────
  {
    const id = "aufEinenBlick";
    const zeilen: Zelle[][] = [];
    for (const d of KENNZAHLEN) {
      const name = tr.kennzahlen[d.schluessel];
      const v = vollstaendigkeit(e.ist, d.teile);
      const istWert = v.leer ? null : d.wert(e.ist);
      const unvollstaendig = !v.leer && v.fehlend > 0;
      const herleitung = [tr.herleitungen[d.schluessel], unvollstaendig ? fuelle(tr.unvollstaendig, { fehlend: v.fehlend, gesamt: v.gesamt }) : null].filter(Boolean).join(" · ");
      const basis = { stichtag, quelle: tr.quellen[d.quelle], herleitung, fehlt: tr.fehlt[d.fehlt], nachtragen, stellen: d.stellen };
      let vorWert: Decimal | null = null;
      if (vorher && e.vor) {
        const vv = vollstaendigkeit(e.vor, d.teile);
        vorWert = vv.leer ? null : d.wert(e.vor);
      }
      const r = vorher
        ? s.vergleich(id, name, { ist: istWert, vorperiode: vorWert }, d.typ, { ...basis, vorperiodeStichtag: vorher })
        : { ist: s.wert(id, name, istWert, d.typ, basis) };
      if (unvollstaendig) {
        r.ist.text = `${r.ist.text}*`;
        luecken.push({ abschnitt: titel[id], text: fuelle(tr.unvollstaendigLuecke, { kennzahl: name, fehlend: v.fehlend, gesamt: v.gesamt }) });
      }
      if (istWert === null) luecken.push({ abschnitt: titel[id], text: `${name}: ${tr.fehlt[d.fehlt]}` });
      const zelle = (x: Fakt | undefined): Zelle =>
        x
          ? { text: x.text, typ: x.typ === "prozentpunkte" ? "zahl" : x.typ, roh: x.roh, ...(x.roh === null ? { unbekannt: true } : {}), hinweis: [x.id, x.herleitung].filter(Boolean).join(": "), ...(x.stichtag ? { stichtag: x.stichtag } : {}), ...(x.quelle ? { quelle: x.quelle } : {}) }
          : { text: "–" };
      const zeile: Zelle[] = [{ text: name }, { ...zelle(r.ist), ...(unvollstaendig ? { pruefen: herleitung } : {}) }];
      if (vorher) {
        const rv = r as { vorperiode?: Fakt; delta?: Fakt; deltaProzent?: Fakt };
        zeile.push(zelle(rv.vorperiode), zelle(rv.delta), zelle(rv.deltaProzent));
      }
      zeilen.push(zeile);
    }
    const spalten = [{ titel: tr.kennzahl }, { titel: fuelle(`${tr.stichtag} {d}`, { d: f.datum(stichtag) }), typ: "betrag" as const }];
    if (vorher) spalten.push({ titel: fuelle(`${tr.stichtag} {d}`, { d: f.datum(vorher) }), typ: "betrag" }, { titel: t.analysen.fakten.delta, typ: "betrag" }, { titel: t.analysen.fakten.deltaProzent, typ: "betrag" });
    const bloecke: Block[] = [
      { art: "tabelle", spalten, zeilen },
      { art: "text", text: vorher ? fuelle(tr.bestandHinweis, { stichtag: f.datum(stichtag), vorher: f.datum(vorher) }) : fuelle(tr.bestandHinweisOhne, { stichtag: f.datum(stichtag) }), ton: "hinweis" },
    ];
    if (a.vergleich !== "VORPERIODE") bloecke.push({ art: "text", text: tr.ohnePlan, ton: "hinweis" });
    abschnitte.set(id, { id, titel: titel[id], bloecke });
  }

  // ── Risiken und Chancen ───────────────────────────────────────────────
  {
    const id = "risiken";
    const bloecke: Block[] = [{ art: "text", text: tr.risikenHinweis, ton: "hinweis" }];
    const sortiert = [...e.risiken].sort((x, y) => (x.stufe === y.stufe ? x.art.localeCompare(y.art, "de") : x.stufe === "hoch" ? -1 : 1));
    if (sortiert.length === 0) bloecke.push({ art: "text", text: tr.keineRisiken });
    else {
      const zeilen = sortiert.map((r) => {
        const fakt = s.ereignis(id, `${r.art} – ${r.objekt}: ${r.text}`, stichtag, t.navigation.uebersicht);
        return [{ text: t.uebersicht.stufen[r.stufe], ton: r.stufe === "hoch" ? ("schlecht" as const) : ("warnung" as const) }, { text: r.art }, { text: r.objekt }, { text: r.text, hinweis: fakt.id }];
      });
      bloecke.push({ art: "tabelle", spalten: [{ titel: tr.risikoSpalten.stufe }, { titel: tr.risikoSpalten.art }, { titel: tr.risikoSpalten.objekt }, { titel: tr.risikoSpalten.text }], zeilen });
    }
    // Chance: erwartete Miete der leeren Einheiten (aus Stammdaten, kein Versprechen)
    const leer = e.ist.luecken.erwarteteMiete;
    const chanceWert = leer.bekannt === 0 && leer.fehlend > 0 ? null : e.ist.erwartetLeerJahr;
    const chance = s.wert(id, tr.kennzahlen.erwartetLeer, chanceWert, "betrag", { stichtag, quelle: tr.quellen.stamm, herleitung: tr.herleitungen.erwartetLeer, fehlt: tr.fehlt.erwarteteMiete, nachtragen });
    if (leer.fehlend > 0 && chanceWert !== null) chance.text = `${chance.text}*`;
    bloecke.push({ art: "angaben", zeilen: [{ label: tr.chance, wert: { text: chance.text, typ: "betrag", roh: chance.roh, ...(chance.roh === null ? { unbekannt: true } : {}), hinweis: `${chance.id}: ${tr.herleitungen.erwartetLeer}`, stichtag, quelle: tr.quellen.stamm } }] });
    bloecke.push({ art: "text", text: tr.chanceHinweis, ton: "hinweis" });
    abschnitte.set(id, { id, titel: titel[id], bloecke });
  }

  // ── Ausblick ──────────────────────────────────────────────────────────
  {
    const id = "ausblick";
    const bloecke: Block[] = [{ art: "text", text: fuelle(tr.ausblickHinweis, { von: f.datum(e.ausblick.von), bis: f.datum(e.ausblick.bis) }), ton: "hinweis" }];
    const termine = [...e.termine].sort((x, y) => x.datum.localeCompare(y.datum) || x.art.localeCompare(y.art, "de"));
    if (termine.length === 0) bloecke.push({ art: "text", text: tr.keineTermine });
    else
      bloecke.push({
        art: "tabelle",
        spalten: [{ titel: tr.terminSpalten.datum, typ: "datum" }, { titel: tr.terminSpalten.art }, { titel: tr.terminSpalten.objekt }, { titel: tr.terminSpalten.grundlage }],
        zeilen: termine.map((x) => {
          const fakt = s.ereignis(id, `${x.art}: ${x.objekt}`, x.datum, x.grundlage);
          return [{ text: f.datum(x.datum), typ: "datum" as const, roh: x.datum, hinweis: fakt.id }, { text: x.art }, { text: x.objekt }, { text: x.grundlage }];
        }),
      });
    const enden = s.wert(id, tr.mietenden, dezimal(e.mietenden), "zahl", { zeitraum: `${f.datum(e.ausblick.von)} – ${f.datum(e.ausblick.bis)}`, herleitung: tr.mietendenHerleitung, quelle: tr.quellen.miete });
    bloecke.push({ art: "angaben", zeilen: [{ label: tr.mietenden, wert: { text: enden.text, typ: "zahl", roh: enden.roh, hinweis: `${enden.id}: ${tr.mietendenHerleitung}` } }] });
    abschnitte.set(id, { id, titel: titel[id], bloecke });
  }

  return { abschnitte, luecken };
}
