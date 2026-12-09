/**
 * Seiten-Exporte der Bestandslisten mit Kennzahlen je Zeile (Art 1): Häuser (/haeuser, je Gesellschaft)
 * und Gesellschaften (/gesellschaften). Jede Zeile bringt das Kennzahlen-Objekt mit, das die Seite zeigt
 * (`hausKennzahlen` bzw. `gruppenKennzahlen`); Summenzeilen addieren wie die Seite (`addiere` →
 * `kennzahlenAus`). Quoten sind Formeln, solange die App sie kennt, sonst „unbekannt“ ohne Formel.
 */
import type { Texte } from "@/i18n";
import { fuelle } from "@/i18n/fuelle";
import type { ExportAbschnitt, ExportModell, ExportSpalte, ExportWert, ExportZeile, Formel } from "@/lib/export/modell";
import type { Formatierer } from "@/lib/format";
import { addiere, kennzahlenAus, leereSummen, summeOderUnbekannt, type Kennzahlen, type Summen } from "@/lib/kennzahlen";
import { dezimal } from "@/lib/geld";
import { anteil, mitAbkuerzungen, rahmen, wert, type ExportKopf } from "./rahmen";

type SpaltenId = keyof Texte["export"]["seiten"]["bestand"]["spalten"];

export type BestandZeile = {
  name: string;
  /** Gruppe (z. B. Gesellschaft eines Hauses); ohne Gruppe ein Abschnitt für alle */
  gruppe?: { id: string; name: string };
  k: Kennzahlen;
  /** Zusatzwerte, die nicht im Kennzahlen-Objekt stehen (z. B. Anzahl Kredite) */
  extra?: Partial<Record<SpaltenId, number>>;
  herleitung?: string;
};

const TYP: Record<SpaltenId, ExportSpalte["typ"]> = {
  haeuser: "zahl",
  kredite: "zahl",
  einheiten: "zahl",
  leer: "zahl",
  flaeche: "flaeche",
  leerFlaeche: "flaeche",
  leerQuote: "prozent",
  verkehrswert: "betrag",
  restschuld: "betrag",
  ltv: "prozent",
  sollMonat: "betrag",
  sollJahr: "betrag",
  istJahr: "betrag",
  kaufpreis: "betrag",
  kapitaldienst: "betrag",
  dscr: "faktor",
};
const BREITE: Partial<Record<SpaltenId, number>> = { haeuser: 7, kredite: 7, einheiten: 7, leer: 7, leerQuote: 8, ltv: 8, dscr: 8, flaeche: 12, leerFlaeche: 10 };

/** Quoten: Zähler, Nenner und der Wert der App aus dem Kennzahlen-Objekt (Prozent als Anteil). */
const QUOTE: Partial<Record<SpaltenId, { zaehler: SpaltenId; nenner: SpaltenId; wert: (k: Kennzahlen) => ExportWert }>> = {
  leerQuote: { zaehler: "leerFlaeche", nenner: "flaeche", wert: (k) => anteil(k.leerstandQuote) },
  ltv: { zaehler: "restschuld", nenner: "verkehrswert", wert: (k) => anteil(k.ltv) },
  dscr: { zaehler: "istJahr", nenner: "kapitaldienst", wert: (k) => wert(k.dscr) },
};

/** Werte einer Zeile je Spalte (Summen mit fehlenden Teilen: Teilsumme; nichts bekannt: unbekannt). */
function zellen(k: Kennzahlen, spalten: SpaltenId[], extra: BestandZeile["extra"], summenZeile: string[] | null): Record<string, ExportWert> {
  const formel: Formel | undefined = summenZeile ? { art: "summe", teile: summenZeile } : undefined;
  const w = (_s: SpaltenId, x: ReturnType<typeof dezimal> | null, extraW: Partial<ExportWert> = {}): ExportWert => ({ ...wert(x), ...(x !== null && formel ? { formel } : {}), ...extraW });
  const l = k.luecken;
  const basis: Record<SpaltenId, () => ExportWert> = {
    haeuser: () => w("haeuser", dezimal(k.haeuser)),
    kredite: () => w("kredite", dezimal(extra?.kredite ?? 0)),
    einheiten: () => w("einheiten", dezimal(k.einheiten)),
    leer: () => w("leer", dezimal(k.leereEinheiten)),
    flaeche: () => w("flaeche", k.flaeche),
    leerFlaeche: () => w("leerFlaeche", k.leerFlaeche),
    leerQuote: () => ({ w: null }),
    verkehrswert: () => w("verkehrswert", summeOderUnbekannt(k.verkehrswert, l.verkehrswert)),
    restschuld: () => w("restschuld", summeOderUnbekannt(k.restschuld, l.restschuld)),
    ltv: () => ({ w: null }),
    sollMonat: () => w("sollMonat", k.sollMonat, { stellen: 2 }),
    // JNKM = Monat × 12 (jahresNettokaltmiete); in Summenzeilen ebenfalls Summe
    sollJahr: () => (summenZeile ? w("sollJahr", k.sollJahr) : wert(k.sollJahr, { formel: { art: "produkt", faktoren: ["@sollMonat", { zahl: "12" }] } })),
    istJahr: () => w("istJahr", k.istJahr),
    kaufpreis: () => w("kaufpreis", summeOderUnbekannt(k.kaufpreis, l.kaufpreis)),
    kapitaldienst: () => w("kapitaldienst", summeOderUnbekannt(k.kapitaldienstJahr, l.kapitaldienst)),
    dscr: () => ({ w: null }),
  };
  const ergebnis: Record<string, ExportWert> = {};
  for (const s of spalten) {
    const q = QUOTE[s];
    if (q) {
      const app = q.wert(k);
      ergebnis[s] = app.w !== null && spalten.includes(q.zaehler) && spalten.includes(q.nenner) ? { ...app, formel: { art: "quotient", zaehler: `@${q.zaehler}`, nenner: `@${q.nenner}` } } : app;
    } else ergebnis[s] = basis[s]();
  }
  return ergebnis;
}

/** Lücken eines Kennzahlen-Objekts in Worten (für Herleitung und Hinweise). */
function luecken(k: Summen, t: Texte, spalten: SpaltenId[]): string[] {
  const tb = t.export.seiten.bestand;
  const l = k.luecken;
  return [
    spalten.includes("verkehrswert") && l.verkehrswert.fehlend ? fuelle(tb.lVerkehrswert, { anzahl: l.verkehrswert.fehlend }) : "",
    spalten.includes("restschuld") && l.restschuld.fehlend ? fuelle(tb.lRestschuld, { anzahl: l.restschuld.fehlend }) : "",
    spalten.includes("kapitaldienst") && l.kapitaldienst.fehlend ? fuelle(tb.lKapitaldienst, { anzahl: l.kapitaldienst.fehlend }) : "",
    spalten.includes("kaufpreis") && l.kaufpreis.fehlend ? fuelle(tb.lKaufpreis, { anzahl: l.kaufpreis.fehlend }) : "",
    l.miete.fehlend ? fuelle(tb.lMiete, { anzahl: l.miete.fehlend }) : "",
  ].filter(Boolean);
}

function bestandsliste(
  zeilen: BestandZeile[],
  spalten: SpaltenId[],
  o: { blatt: string; titel: string; bezeichnung: string; wer: string[]; filter: string[]; abschnitt?: string; quellen: string; kennzahlen: Array<"verkehrswert" | "restschuld" | "ltv" | "sollJahr" | "istJahr" | "kaufpreis" | "bar" | "kapitaldienst" | "dscr" | "leerQuote">; blick: string[] },
  kopf: ExportKopf,
  t: Texte,
  f: Formatierer,
): ExportModell {
  const ts = t.export.seiten;
  const tb = ts.bestand;
  const m = rahmen(t, f, kopf, { blatt: o.blatt, titel: o.titel, wer: o.wer, filter: o.filter, bezeichnung: o.bezeichnung });
  m.spalten = spalten.map((id) => ({ id, titel: tb.spalten[id], typ: TYP[id], breite: BREITE[id] ?? 12, ...(id === "sollMonat" ? { stellen: 2 } : {}) }));

  // Gruppen in der Reihenfolge des ersten Auftretens (die Seite sortiert schon)
  const gruppen = new Map<string, { name: string; zeilen: BestandZeile[] }>();
  for (const z of zeilen) {
    const id = z.gruppe?.id ?? "";
    const g = gruppen.get(id) ?? { name: z.gruppe?.name ?? o.abschnitt ?? "", zeilen: [] };
    g.zeilen.push(z);
    gruppen.set(id, g);
  }
  const abschnitte: ExportAbschnitt[] = [];
  const summenIds: string[] = [];
  let gesamt: Summen = leereSummen();
  [...gruppen.values()].forEach((g, gi) => {
    const nr = String(gi + 1);
    const ez: ExportZeile[] = g.zeilen.map((z, i) => {
      const lk = luecken(z.k, t, spalten);
      return { nr: `${nr}.${i + 1}`, art: "detail", bezeichnung: z.name, werte: zellen(z.k, spalten, z.extra, null), herleitung: [z.herleitung ?? "", lk.length ? fuelle(tb.hLuecke, { liste: lk.join(", ") }) : ""].filter(Boolean).join(" · ") };
    });
    const summe = g.zeilen.reduce<Summen>((s, z) => addiere(s, z.k), leereSummen());
    gesamt = addiere(gesamt, summe);
    const extra = { kredite: g.zeilen.reduce((s, z) => s + (z.extra?.kredite ?? 0), 0) };
    // Ohne Gruppen (eine Liste) nur die Gesamtzeile
    if (gruppen.size > 1) {
      const id = `${nr}.S`;
      const lk = luecken(summe, t, spalten);
      ez.push({
        id,
        art: "zwischensumme",
        bezeichnung: `${fuelle(ts.summe, { name: g.name })}${lk.length ? ` ${ts.unvollstaendig}` : ""}`,
        werte: zellen(kennzahlenAus(summe), spalten, extra, ez.map((x) => x.nr!)),
        herleitung: [fuelle(ts.summeVonBis, { von: ez[0].nr!, bis: ez.at(-1)!.nr! }), lk.join(", ")].filter(Boolean).join(" · "),
      });
      summenIds.push(id);
    } else summenIds.push(...ez.map((x) => x.nr!));
    abschnitte.push({ id: `g${nr}`, nr, titel: g.name, zeilen: ez });
  });

  const kg = kennzahlenAus(gesamt);
  const lg = luecken(gesamt, t, spalten);
  const gesamtExtra = { kredite: zeilen.reduce((s, z) => s + (z.extra?.kredite ?? 0), 0) };
  if (abschnitte.length) {
    abschnitte.at(-1)!.zeilen.push({
      id: "G",
      art: "ergebnis",
      bezeichnung: `${ts.gesamt}${lg.length ? ` ${ts.unvollstaendig}` : ""}`,
      werte: zellen(kg, spalten, gesamtExtra, summenIds),
      herleitung: [gruppen.size > 1 ? fuelle(ts.summeAbschnitte, { liste: summenIds.map((x) => x.replace(".S", "")).join(" + ") }) : fuelle(ts.summeVonBis, { von: summenIds[0], bis: summenIds.at(-1)! }), lg.join(", ")].filter(Boolean).join(" · "),
    });

    // ---- Kennzahlen am Ende: Verweise auf die Gesamtzeile und Quoten als Formel ----
    const kn = String(abschnitte.length + 1);
    const nr: Record<string, string> = {};
    const kz: ExportZeile[] = [];
    const ausGesamt = fuelle(ts.ausZeile, { nr: ts.gesamt.replace("= ", "") });
    const ref = (id: string, bezeichnung: string, spalte: SpaltenId, typ: ExportSpalte["typ"]) => {
      const zelle = zellen(kg, spalten, gesamtExtra, summenIds)[spalte];
      nr[id] = `${kn}.${kz.length + 1}`;
      kz.push({ nr: nr[id], art: "kennzahl", bezeichnung, wert: { ...zelle, typ, formel: zelle.w !== null ? { art: "ref", ref: `G@${spalte}` } : undefined }, herleitung: ausGesamt });
    };
    const quote = (id: string, bezeichnung: string, zaehler: string, nenner: string, app: ExportWert, typ: ExportSpalte["typ"]) => {
      if (!nr[zaehler] || !nr[nenner]) return;
      nr[id] = `${kn}.${kz.length + 1}`;
      kz.push({ nr: nr[id], art: "kennzahl", berechnet: true, bezeichnung, wert: { ...app, typ, ...(app.w !== null ? { formel: { art: "quotient", zaehler: nr[zaehler], nenner: nr[nenner] } } : {}) }, herleitung: app.w !== null ? fuelle(ts.quotient, { zaehler: nr[zaehler], nenner: nr[nenner] }) : fuelle(ts.unbekanntWeil, { grund: lg.join(", ") }) });
    };
    for (const k of o.kennzahlen) {
      if (k === "verkehrswert") ref(k, tb.verkehrswert, "verkehrswert", "betrag");
      if (k === "restschuld") ref(k, tb.restschuld, "restschuld", "betrag");
      if (k === "ltv") quote(k, tb.ltv, "restschuld", "verkehrswert", anteil(kg.ltv), "prozent");
      if (k === "sollJahr") ref(k, tb.sollJahr, "sollJahr", "betrag");
      if (k === "istJahr") ref(k, tb.istJahr, "istJahr", "betrag");
      if (k === "kaufpreis") ref(k, tb.kaufpreis, "kaufpreis", "betrag");
      if (k === "bar") quote(k, tb.bar, "sollJahr", "kaufpreis", anteil(kg.bruttoanfangsrendite), "prozent");
      if (k === "kapitaldienst") ref(k, tb.kapitaldienst, "kapitaldienst", "betrag");
      if (k === "dscr") quote(k, tb.dscr, "istJahr", "kapitaldienst", wert(kg.dscr), "faktor");
      if (k === "leerQuote" && spalten.includes("leerQuote")) {
        nr[k] = `${kn}.${kz.length + 1}`;
        kz.push({ nr: nr[k], art: "kennzahl", bezeichnung: tb.leerQuote, wert: { ...anteil(kg.leerstandQuote), typ: "prozent", ...(kg.leerstandQuote !== null ? { formel: { art: "ref", ref: "G@leerQuote" } } : {}) }, herleitung: ausGesamt });
      }
    }
    abschnitte.push({ id: "kennzahlen", nr: kn, titel: tb.kennzahlen, zeilen: kz });
    const zusatz: Record<string, string> = { ltv: tb.blickLtvZusatz, bar: tb.blickBarZusatz, dscr: tb.blickDscrZusatz };
    m.aufEinenBlick = o.blick.filter((b) => nr[b]).map((b) => ({ bezeichnung: kz.find((x) => x.nr === nr[b])!.bezeichnung.replace("= ", ""), ref: nr[b], zusatz: zusatz[b] }));
  }
  m.abschnitte = abschnitte;
  m.hinweise = [...(lg.length ? [{ text: fuelle(tb.nLuecken, { liste: lg.join(", ") }), luecke: true }] : []), ...(spalten.includes("restschuld") ? [{ text: tb.hAnteilig }] : [])];
  m.quellen = [o.quellen];
  return mitAbkuerzungen(m, t);
}

export function exportHaeuser(zeilen: BestandZeile[], filter: string[], kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const th = t.export.seiten.haeuser;
  return bestandsliste(
    zeilen,
    ["einheiten", "leer", "flaeche", "leerFlaeche", "leerQuote", "verkehrswert", "restschuld", "ltv", "sollMonat", "sollJahr", "istJahr", "kaufpreis"],
    { blatt: th.blatt, titel: th.titel, bezeichnung: th.haus, wer: filter.length ? filter : [th.alleGesellschaften], filter, quellen: th.quellen, kennzahlen: ["verkehrswert", "restschuld", "ltv", "sollJahr", "kaufpreis", "bar", "leerQuote"], blick: ["sollJahr", "ltv", "bar", "leerQuote"] },
    kopf,
    t,
    f,
  );
}

export function exportGesellschaften(zeilen: BestandZeile[], kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const tg = t.export.seiten.gesellschaften;
  return bestandsliste(
    zeilen,
    ["haeuser", "kredite", "flaeche", "leerFlaeche", "leerQuote", "verkehrswert", "restschuld", "ltv", "sollMonat", "sollJahr", "istJahr", "kapitaldienst", "dscr"],
    { blatt: tg.blatt, titel: tg.titel, bezeichnung: tg.gesellschaft, wer: [], filter: [], abschnitt: tg.abschnitt, quellen: tg.quellen, kennzahlen: ["verkehrswert", "restschuld", "ltv", "istJahr", "kapitaldienst", "dscr", "leerQuote"], blick: ["verkehrswert", "restschuld", "ltv", "dscr"] },
    kopf,
    t,
    f,
  );
}


/** Portfolios (/portfolios): je Portfolio die Gesellschaften mit Zwischensumme wie die Vergleichstabelle der Seite. */
export function exportPortfolios(zeilen: BestandZeile[], kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const tg = t.export.seiten.gesellschaften;
  const tp = t.export.seiten.portfoliosExport;
  return bestandsliste(
    zeilen,
    ["haeuser", "kredite", "flaeche", "leerFlaeche", "leerQuote", "verkehrswert", "restschuld", "ltv", "sollMonat", "sollJahr", "istJahr", "kapitaldienst", "dscr"],
    { blatt: tp.blatt, titel: tp.titel, bezeichnung: tg.gesellschaft, wer: [tp.alle], filter: [], quellen: tg.quellen, kennzahlen: ["verkehrswert", "restschuld", "ltv", "istJahr", "kapitaldienst", "dscr", "leerQuote"], blick: ["verkehrswert", "restschuld", "ltv", "dscr"] },
    kopf,
    t,
    f,
  );
}
