/**
 * Seiten-Export `exportSzenario` (/szenarien/[id] bzw. neu): Ergebnis je Jahr für Szenario und Basis (Zeilen =
 * Kennzahlen, Spalten = heute, Jahre, Summe), Kapitaldienst, Cashflow, LTV und DSCR als Formeln, Abweichung
 * Szenario − Basis, Kennzahlen wie die Kacheln (Summen, Restschuld/LTV am Ende, niedrigster DSCR als MIN) und
 * Liniendiagramm. Auf Cent gerundete Jahreswerte (Miete, Einnahmen, Zinsen, Tilgung, Verkehrswert) als Werte.
 */
import type { Texte } from "@/i18n";
import { fuelle } from "@/i18n/fuelle";
import type { ExportAbschnitt, ExportModell, ExportSpalte, ExportWert, ExportZeile, Formel } from "@/lib/export/modell";
import type { Formatierer } from "@/lib/format";
import { dezimal, type Decimal } from "@/lib/geld";
import type { SzenarioErgebnis, SzenarioJahr } from "@/lib/szenario";
import { kennzahl } from "./kreditlisten";
import { mitAbkuerzungen, rahmen, type ExportKopf } from "./rahmen";

type ZeilenArt = "sollMiete" | "einnahmen" | "zinsen" | "tilgung" | "kapitaldienst" | "cashflow" | "verkaufNetto" | "restschuld" | "verkehrswert" | "ltv" | "dscr";
const ZEILEN: ZeilenArt[] = ["sollMiete", "einnahmen", "zinsen", "tilgung", "kapitaldienst", "cashflow", "verkaufNetto", "restschuld", "verkehrswert", "ltv", "dscr"];
const FLUSS = new Set<ZeilenArt>(["einnahmen", "zinsen", "tilgung", "kapitaldienst", "cashflow", "verkaufNetto"]);
const nr = (n: string, z: ZeilenArt) => `${n}.${ZEILEN.indexOf(z) + 1}`;

export function exportSzenario(
  g: { name: string; bereich: string; annahmen: string; szenario: SzenarioErgebnis; basis: SzenarioErgebnis; luecken: string[]; startSalden: string | null },
  kopf: ExportKopf,
  t: Texte,
  f: Formatierer,
): ExportModell {
  const ts = t.export.seiten;
  const tx = ts.szenarioExport;
  const tz = t.szenarien;
  const m = rahmen(t, f, kopf, { blatt: tx.blatt, titel: fuelle(tx.titel, { name: g.name }), filter: [g.bereich], bezeichnung: tx.kennzahl });
  const jahre = g.szenario.jahre.map((j) => j.jahr);
  const sp = (jahr: number) => `j${jahr}`;
  const von = jahre[0];
  const bis = jahre.at(-1);
  m.spalten = [
    { id: "heute", titel: tz.heute, typ: "betrag", breite: 13 },
    ...jahre.map((j): ExportSpalte => ({ id: sp(j), titel: String(j), typ: "betrag", breite: 13 })),
    ...(von && bis ? [{ id: "summe", titel: fuelle(tx.summe, { von, bis }), typ: "betrag" as const, breite: 14 }] : []),
  ];
  const name: Record<ZeilenArt, string> = {
    sollMiete: tz.sollMieteJahr,
    einnahmen: tz.einnahmen,
    zinsen: tz.zinsen,
    tilgung: tz.tilgung,
    kapitaldienst: `= ${tz.kapitaldienst}`,
    cashflow: `= ${tz.cashflow}`,
    verkaufNetto: tz.verkaufNetto,
    restschuld: tz.restschuld,
    verkehrswert: tz.verkehrswert,
    ltv: `= ${tz.ltv}`,
    dscr: `= ${tz.dscr}`,
  };
  const typ = (z: ZeilenArt): ExportWert["typ"] => (z === "ltv" ? "prozent" : z === "dscr" ? "faktor" : "betrag");
  const zelle = (z: ZeilenArt, d: Decimal | null, formel?: Formel): ExportWert => ({
    w: d === null ? null : (z === "ltv" ? d.dividedBy(100) : d).toString(),
    typ: typ(z),
    stellen: z === "ltv" ? 1 : 2,
    ...(formel && d !== null ? { formel } : {}),
  });
  const formel = (n: string, z: ZeilenArt): Formel | undefined =>
    z === "kapitaldienst"
      ? { art: "summe", teile: [nr(n, "zinsen"), nr(n, "tilgung")] }
      : z === "cashflow"
        ? { art: "differenz", von: nr(n, "einnahmen"), minus: [nr(n, "kapitaldienst")] }
        : z === "ltv"
          ? { art: "quotient", zaehler: nr(n, "restschuld"), nenner: nr(n, "verkehrswert") }
          : z === "dscr"
            ? { art: "quotient", zaehler: nr(n, "einnahmen"), nenner: nr(n, "kapitaldienst") }
            : undefined;
  const block = (n: string, titel: string, e: SzenarioErgebnis): ExportAbschnitt => ({
    id: `a${n}`,
    nr: n,
    titel,
    zeilen: ZEILEN.map((z) => {
      const heute =
        z === "sollMiete" ? zelle(z, e.heute.sollMieteJahr) : z === "restschuld" ? zelle(z, e.heute.restschuld) : z === "verkehrswert" ? zelle(z, e.heute.verkehrswert) : z === "ltv" ? zelle(z, e.heute.ltv, formel(n, z)) : { w: null, text: "" };
      const werte: Record<string, ExportWert> = { heute };
      for (const j of e.jahre) werte[sp(j.jahr)] = zelle(z, j[z] as Decimal | null, formel(n, z));
      if (FLUSS.has(z) && jahre.length) {
        const s = e.jahre.reduce((a, j) => a.plus(j[z] as Decimal), dezimal(0));
        werte.summe = zelle(z, s, { art: "summe", teile: jahre.map((j) => `@${sp(j)}`) });
      } else if (jahre.length) werte.summe = { w: null, text: "" };
      return { nr: nr(n, z), art: z === "cashflow" ? "zwischensumme" : "detail", bezeichnung: name[z], werte };
    }),
  });
  const abschnitte: ExportAbschnitt[] = [block("1", `${tz.szenario}: ${g.annahmen}`, g.szenario), block("2", tz.basis, g.basis)];
  // Abweichung Szenario − Basis
  abschnitte.push({
    id: "a3",
    nr: "3",
    titel: tx.abweichung,
    zeilen: ZEILEN.map((z) => {
      const werte: Record<string, ExportWert> = {};
      for (const sid of ["heute", ...jahre.map(sp), "summe"]) {
        const a = abschnitte[0].zeilen[ZEILEN.indexOf(z)].werte![sid];
        const b = abschnitte[1].zeilen[ZEILEN.indexOf(z)].werte![sid];
        if (!a || !b || a.w === null || b.w === null || a.text != null || b.text != null) {
          werte[sid] = a?.text != null ? { w: null, text: "" } : { w: null };
          continue;
        }
        werte[sid] = { w: dezimal(a.w).minus(b.w).toString(), typ: typ(z), stellen: z === "ltv" ? 1 : 2, formel: { art: "differenz", von: nr("1", z), minus: [nr("2", z)] } };
      }
      return { nr: nr("3", z), art: "detail", bezeichnung: name[z].replace(/^= /, ""), werte };
    }),
  });

  // Kennzahlen wie die Kacheln
  const nK = "4";
  const letzte = bis ? sp(bis) : null;
  const dscrMin = (liste: SzenarioJahr[]) => liste.reduce<Decimal | null>((x, j) => (j.dscr && (!x || j.dscr.lessThan(x)) ? j.dscr : x), null);
  const zeitraum = von && bis ? fuelle(tz.kumuliert, { von, bis }) : "";
  const ref = (n: string, z: ZeilenArt, sid: string): ExportWert => {
    const w = abschnitte[Number(n) - 1].zeilen[ZEILEN.indexOf(z)].werte![sid];
    return { w: w?.w ?? null, typ: typ(z), stellen: z === "ltv" ? 1 : 2, ...(w?.w != null ? { formel: { art: "ref" as const, ref: `${nr(n, z)}@${sid}` } } : {}) };
  };
  const kz: ExportZeile[] = jahre.length
    ? [
        kennzahl(`${nK}.1`, `${tz.cashflow} · ${zeitraum}`, ref("1", "cashflow", "summe")),
        kennzahl(`${nK}.2`, `${tx.cashflowBasis} · ${zeitraum}`, ref("2", "cashflow", "summe")),
        kennzahl(`${nK}.3`, `${tz.zinsen} · ${zeitraum}`, ref("1", "zinsen", "summe")),
        kennzahl(`${nK}.4`, fuelle(tz.restschuldEnde, { jahr: bis! }), ref("1", "restschuld", letzte!)),
        kennzahl(`${nK}.5`, fuelle(tz.ltvEnde, { jahr: bis! }), ref("1", "ltv", letzte!)),
        kennzahl(`${nK}.6`, tz.dscrMin, { w: dscrMin(g.szenario.jahre)?.toString() ?? null, typ: "faktor", stellen: 2, ...(dscrMin(g.szenario.jahre) ? { formel: { art: "min" as const, teile: jahre.map((j) => `${nr("1", "dscr")}@${sp(j)}`) } } : {}) }),
        kennzahl(`${nK}.7`, `${tz.dscrMin} (${tz.basis})`, { w: dscrMin(g.basis.jahre)?.toString() ?? null, typ: "faktor", stellen: 2, ...(dscrMin(g.basis.jahre) ? { formel: { art: "min" as const, teile: jahre.map((j) => `${nr("2", "dscr")}@${sp(j)}`) } } : {}) }),
      ]
    : [];
  if (kz.length) abschnitte.push({ id: "aK", nr: nK, titel: tx.kennzahlen, zeilen: kz });
  m.abschnitte = abschnitte;
  m.aufEinenBlick = kz.map((z) => ({ bezeichnung: z.bezeichnung, ref: z.nr }));
  if (jahre.length > 1) {
    m.diagramme = [
      {
        titel: tx.diagramm,
        einheit: "€",
        art: "linie",
        x: jahre.map(String),
        reihen: [
          { name: tz.szenario, werte: g.szenario.jahre.map((j) => j.cashflow.toString()) },
          { name: tz.basis, werte: g.basis.jahre.map((j) => j.cashflow.toString()), gestrichelt: true },
        ],
      },
    ];
  }
  m.hinweise = [
    ...g.luecken.map((l) => ({ text: l, luecke: true })),
    ...(g.startSalden ? [{ text: g.startSalden }] : []),
    { text: fuelle(tx.bereich, { name: g.bereich }) },
    { text: tz.cashflowHinweis },
    { text: tz.erlaeuterung },
  ];
  m.quellen = [tx.quellen];
  return mitAbkuerzungen(m, t);
}

