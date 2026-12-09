/**
 * Seiten-Export `exportRenditen` (/renditen): je Gesellschaft die Gesellschafter mit Einlagen, Rückflüssen,
 * EK-Multiple (Formel), NAV-Anteil als Restwert, Multiple inkl. NAV (Formel, wenn alle Anteile bekannt), IRR
 * realisiert/inkl. NAV (Werte aus der App) und Cash-on-Cash; Gesellschaftszeile, Investoren, Portfolio und
 * Kennzahlen wie die Kacheln. Unbekannte Werte bleiben unbekannt.
 */
import type { Texte } from "@/i18n";
import { fuelle } from "@/i18n/fuelle";
import type { ExportAbschnitt, ExportModell, ExportWert, ExportZeile } from "@/lib/export/modell";
import type { Formatierer } from "@/lib/format";
import type { Decimal } from "@/lib/geld";
import type { Rendite, RenditeInklNav } from "@/lib/rendite";
import { kennzahl, refAuf } from "./kreditlisten";
import { anteil, mitAbkuerzungen, rahmen, text, wert, type ExportKopf } from "./rahmen";

export type RenditeExportZeile = {
  name: string;
  unter?: string;
  r: Rendite;
  /** inkl. NAV über die bekannten Anteile; fehlen = Anteile mit unbekanntem NAV */
  nav: RenditeInklNav | null;
  fehlen: number;
  gruende: string;
  coc: Decimal | null;
};

export type RenditenGrundlage = {
  gesellschaften: Array<{ gesamt: RenditeExportZeile; kinder: RenditeExportZeile[]; vollstaendig: boolean }>;
  investoren: RenditeExportZeile[];
  portfolio: RenditeExportZeile;
  vorjahr: number;
  suche: string;
};

export function exportRenditen(g: RenditenGrundlage, kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const ts = t.export.seiten;
  const tx = ts.renditenExport;
  const tr = t.renditen;
  const m = rahmen(t, f, kopf, { blatt: tx.blatt, titel: tx.titel, filter: g.suche ? [g.suche] : [], bezeichnung: tx.name });
  m.spalten = [
    { id: "einlagen", titel: tx.einlagen, typ: "betrag", breite: 13 },
    { id: "rueckfluesse", titel: tx.rueckfluesse, typ: "betrag", breite: 13 },
    { id: "multiple", titel: tx.multiple, typ: "faktor", stellen: 2, breite: 11 },
    { id: "restwert", titel: tx.restwert, typ: "betrag", breite: 13 },
    { id: "rueckNav", titel: tx.rueckNav, typ: "betrag", breite: 13 },
    { id: "multipleNav", titel: tx.multipleNav, typ: "faktor", stellen: 2, breite: 11 },
    { id: "irr", titel: tx.irr, typ: "prozent", breite: 10 },
    { id: "irrNav", titel: tx.irrNav, typ: "prozent", breite: 10 },
    { id: "coc", titel: fuelle(tx.coc, { jahr: g.vorjahr }), typ: "prozent", stellen: 1, breite: 10 },
  ];
  const irrWert = (irr: Decimal | null, grund: string | null): ExportWert =>
    irr !== null ? anteil(irr) : grund === "keinRueckfluss" || grund === "keineLoesung" ? text(tr.irrGruende[grund]) : { w: null };
  /** Werte einer Zeile; `summen` = Zeilen, deren Einlagen/Rückflüsse sie per Formel addiert */
  const werte = (z: RenditeExportZeile, summen?: string[]): Record<string, ExportWert> => {
    const r = z.r;
    const n = z.nav;
    const voll = n !== null && z.fehlen === 0;
    return {
      einlagen: wert(r.einlagen, summen ? { formel: { art: "summe", teile: summen } } : {}),
      rueckfluesse: wert(r.rueckfluesse, summen ? { formel: { art: "summe", teile: summen } } : {}),
      multiple: r.multiple === null ? { w: null } : wert(r.multiple, { formel: { art: "quotient", zaehler: "@rueckfluesse", nenner: "@einlagen" } }),
      restwert: n ? wert(n.restwert) : { w: null },
      rueckNav: voll ? wert(r.rueckfluesse.plus(n.restwert), { formel: { art: "summe", teile: ["@rueckfluesse", "@restwert"] } }) : { w: null },
      multipleNav: !n || n.multiple === null ? { w: null } : voll ? wert(n.multiple, { formel: { art: "quotient", zaehler: "@rueckNav", nenner: "@einlagen" } }) : wert(n.multiple),
      irr: irrWert(r.irr, r.irrGrund),
      irrNav: !n ? { w: null } : irrWert(n.irr, n.irrGrund),
      coc: anteil(z.coc, { stellen: 1 }),
    };
  };
  const herleitung = (z: RenditeExportZeile) =>
    [
      z.r.ersteZahlung && z.r.letzteZahlung ? fuelle(tr.zeitraum, { von: f.datum(z.r.ersteZahlung), bis: f.datum(z.r.letzteZahlung), anzahl: z.r.anzahl }) : "",
      z.r.ohneDatum ? fuelle(tr.ohneDatum, { anzahl: z.r.ohneDatum }) : "",
      z.fehlen ? fuelle(tx.teilweise, { anzahl: z.fehlen, gruende: z.gruende }) : "",
    ]
      .filter(Boolean)
      .join(" · ");
  const zeile = (nr: string, z: RenditeExportZeile, art: ExportZeile["art"] = "detail", bezeichnung = z.name, summen?: string[], id?: string): ExportZeile => ({
    ...(id ? { id } : { nr }),
    art,
    bezeichnung: bezeichnung + (z.fehlen && z.nav ? ` ${ts.unvollstaendig}` : ""),
    werte: werte(z, summen),
    herleitung: [z.unter ?? "", herleitung(z)].filter(Boolean).join(" · "),
  });

  const abschnitte: ExportAbschnitt[] = g.gesellschaften.map((ge, gi) => {
    const n = String(gi + 1);
    const detail = ge.kinder.map((k, i) => zeile(`${n}.${i + 1}`, k));
    const gesamt = zeile("", ge.gesamt, "zwischensumme", fuelle(tx.gesellschaftGesamt, { name: ge.gesamt.name }), ge.vollstaendig ? detail.map((d) => d.nr!) : undefined, `${n}.S`);
    return { id: `a${n}`, nr: n, titel: ge.gesamt.name, zeilen: [...detail, gesamt] };
  });
  const gesellschaftsSummen = abschnitte.map((a) => `${a.nr}.S`);
  const nP = String(abschnitte.length + 1);
  const portfolio = zeile("", g.portfolio, "ergebnis", tx.portfolioZeile, g.suche ? undefined : gesellschaftsSummen, "P");
  abschnitte.push({ id: "aP", nr: nP, titel: tx.portfolio, zeilen: [portfolio] });
  if (g.investoren.length) {
    const n = String(abschnitte.length + 1);
    const detail = g.investoren.map((z, i) => zeile(`${n}.${i + 1}`, z));
    abschnitte.push({ id: "aI", nr: n, titel: tx.investoren, bezeichnung: tx.investor, zeilen: detail });
  }
  const nK = String(abschnitte.length + 1);
  const p = g.portfolio;
  const kz: ExportZeile[] = [
    kennzahl(`${nK}.1`, tr.kacheln.irr, { ...portfolio.werte!.irr, typ: "prozent" }, tr.ohneRestwert),
    kennzahl(`${nK}.2`, tr.kacheln.irrNav + (p.fehlen ? ` ${ts.unvollstaendig}` : ""), { ...portfolio.werte!.irrNav, typ: "prozent" }, p.fehlen ? fuelle(tr.ohneGesellschaften, { anzahl: p.fehlen }) : tr.mitRestwert),
    kennzahl(`${nK}.3`, tr.kacheln.multiple, { ...refAuf(portfolio, "multiple", "faktor"), stellen: 2 }),
    kennzahl(`${nK}.4`, tr.kacheln.multipleNav + (p.fehlen ? ` ${ts.unvollstaendig}` : ""), { ...refAuf(portfolio, "multipleNav", "faktor"), stellen: 2 }, tr.mitRestwert),
    kennzahl(`${nK}.5`, tr.kacheln.einlagen, refAuf(portfolio, "einlagen")),
    kennzahl(`${nK}.6`, tr.kacheln.rueckfluesse, refAuf(portfolio, "rueckfluesse"), `${tr.rueckzahlungen} ${f.betragGanz(p.r.rueckzahlungen)} · ${tr.ausschuettungen} ${f.betragGanz(p.r.ausschuettungen)}`),
  ];
  abschnitte.push({ id: "aK", nr: nK, titel: tx.kennzahlen, zeilen: kz });
  m.abschnitte = abschnitte;
  m.aufEinenBlick = kz.map((z) => ({ bezeichnung: z.bezeichnung, ref: z.nr }));
  const mitMultiple = g.gesellschaften.filter((x) => x.gesamt.r.multiple !== null || x.gesamt.nav?.multiple);
  if (mitMultiple.length) {
    m.diagramme = [
      {
        titel: tx.diagramm,
        einheit: "×",
        art: "balken",
        typ: "faktor",
        x: mitMultiple.map((x) => x.gesamt.name),
        reihen: [
          { name: tx.reiheRealisiert, werte: mitMultiple.map((x) => x.gesamt.r.multiple?.toString() ?? null) },
          { name: tx.reiheNav, werte: mitMultiple.map((x) => x.gesamt.nav?.multiple?.toString() ?? null) },
        ],
      },
    ];
  }
  m.hinweise = [
    ...(p.fehlen ? [{ text: fuelle(tx.teilweise, { anzahl: p.fehlen, gruende: p.gruende }), luecke: true }] : []),
    ...(p.r.ohneDatum ? [{ text: fuelle(tr.ohneDatum, { anzahl: p.r.ohneDatum }), luecke: true }] : []),
    ...(g.suche ? [{ text: fuelle(tx.hSuche, { suche: g.suche }) }] : []),
    { text: `${tr.spalten.multiple}: ${tr.herleitungMultiple}` },
    { text: `${tr.spalten.multipleNav}: ${tr.herleitungMultipleNav}` },
    { text: tx.hIrr },
    { text: `${fuelle(tr.spalten.coc, { jahr: g.vorjahr })}: ${tr.herleitungCoc}` },
    { text: tr.navHinweis },
  ];
  m.quellen = [tx.quellen];
  return mitAbkuerzungen(m, t);
}
