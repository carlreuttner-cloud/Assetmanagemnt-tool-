/**
 * Seiten-Export `exportBeteiligte` (/beteiligte, gewählter Reiter): Übersicht je Beteiligtem mit eingezahlt,
 * zurückerhalten, erwartet bei Exit und Multiple = (Exit + zurückerhalten) ÷ eingezahlt als Formel (nur wenn
 * alle Exit-Werte bekannt), Summen und Kennzahlen wie die Kacheln, danach die Beteiligungen im Einzelnen.
 */
import type { Texte } from "@/i18n";
import { fuelle } from "@/i18n/fuelle";
import { bisherErhalten, exitWert, type Beteiligter } from "@/lib/beteiligte";
import type { ExportAbschnitt, ExportModell, ExportZeile } from "@/lib/export/modell";
import type { Formatierer } from "@/lib/format";
import { zwischensumme } from "./finanzierung";
import { kennzahl, refAuf } from "./kreditlisten";
import { anteil, mitAbkuerzungen, rahmen, text, wert, type ExportKopf } from "./rahmen";


export function exportBeteiligte(
  g: { art: string; liste: Beteiligter[]; luecken: (b: Beteiligter["beteiligungen"][number]) => string[]; hinweise: string[] },
  kopf: ExportKopf,
  t: Texte,
  f: Formatierer,
): ExportModell {
  const ts = t.export.seiten;
  const tx = ts.beteiligteExport;
  const tb = t.beteiligte;
  const m = rahmen(t, f, kopf, { blatt: tb.titel, titel: fuelle(tx.titel, { art: g.art }), filter: [g.art], bezeichnung: tb.name });
  m.spalten = [
    { id: "anzahl", titel: tx.anzahl, typ: "zahl", breite: 11 },
    { id: "einlagen", titel: tb.einlagen, typ: "betrag", breite: 13 },
    { id: "erhalten", titel: tb.erhalten, typ: "betrag", breite: 13 },
    { id: "exit", titel: tb.exit, typ: "betrag", breite: 13 },
    { id: "rueckGesamt", titel: tx.rueckGesamt, typ: "betrag", breite: 13 },
    { id: "multiple", titel: tx.multiple, typ: "faktor", stellen: 2, breite: 9 },
  ];
  const exitVon = (p: Beteiligter) => (p.exitUnbekannt === p.beteiligungen.length ? null : p.exitBekannt);
  const detail: ExportZeile[] = g.liste.map((p, i) => {
    const voll = p.exitUnbekannt === 0;
    return {
      nr: `1.${i + 1}`,
      art: "detail",
      bezeichnung: p.name + (p.exitUnbekannt && !voll && exitVon(p) ? ` ${ts.unvollstaendig}` : ""),
      werte: {
        anzahl: { w: String(p.beteiligungen.length) },
        einlagen: wert(p.einlagen),
        erhalten: wert(p.bisherErhalten),
        exit: wert(exitVon(p)),
        rueckGesamt: voll ? wert(p.exitBekannt.plus(p.bisherErhalten), { formel: { art: "summe", teile: ["@exit", "@erhalten"] } }) : { w: null },
        multiple: p.multiple === null ? { w: null } : wert(p.multiple, { formel: { art: "quotient", zaehler: "@rueckGesamt", nenner: "@einlagen" } }),
      },
      herleitung: [
        p.beteiligungen.map((b) => `${b.gesellschaft.name} ${b.beteiligungProzent === null ? t.allgemein.unbekannt : f.prozent(b.beteiligungProzent, 2)}`).join(", "),
        p.exitUnbekannt ? fuelle(tb.exitTeilweise, { anzahl: p.exitUnbekannt }) : "",
        p.ohneDatum ? fuelle(tb.ohneDatum, { anzahl: p.ohneDatum }) : "",
      ]
        .filter(Boolean)
        .join(" · "),
    };
  });
  const abschnitte: ExportAbschnitt[] = [];
  let summe: ExportZeile | null = null;
  const exitFehlt = g.liste.reduce((n, p) => n + p.exitUnbekannt, 0);
  if (detail.length) {
    summe = zwischensumme(
      "1.S",
      fuelle(tx.summe, { art: g.art }),
      detail,
      ["einlagen", "erhalten", "exit"],
      (sid) => g.liste.map((p) => (sid === "einlagen" ? p.einlagen : sid === "erhalten" ? p.bisherErhalten : exitVon(p))),
      t,
    );
    if (exitFehlt && !summe.bezeichnung.endsWith(ts.unvollstaendig)) summe.bezeichnung += ` ${ts.unvollstaendig}`;
    summe.werte!.anzahl = { w: String(g.liste.reduce((n, p) => n + p.beteiligungen.length, 0)), formel: { art: "summe", teile: detail.map((d) => d.nr!) } };
  }
  abschnitte.push({ id: "a1", nr: "1", titel: tb.uebersicht, zeilen: summe ? [...detail, summe] : [{ nr: "1.1", art: "detail", bezeichnung: tb.keine, werte: { einlagen: text("–") } }] });

  const einzeln = g.liste.flatMap((p) => p.beteiligungen.map((b) => ({ p, b })));
  if (einzeln.length) {
    const zeilen: ExportZeile[] = einzeln.map(({ p, b }, i) => {
      const luecken = g.luecken(b);
      return {
        nr: `2.${i + 1}`,
        art: "detail",
        bezeichnung: p.name + (b.investor && b.name !== b.investor.name ? ` (${b.name})` : ""),
        werte: {
          gesellschaft: { w: b.gesellschaft.name },
          beteiligung: anteil(b.beteiligungProzent),
          einlagen: wert(b.konto.einlagen),
          erhalten: wert(bisherErhalten(b.konto)),
          exit: wert(exitWert(b.exit)),
          multiple: wert(b.exit?.multiple ?? null),
          luecken: { w: luecken.length ? luecken.join("; ") : tb.keineLuecken },
        },
      };
    });
    const s2 = zwischensumme(
      "2.S",
      fuelle(tx.summe, { art: g.art }),
      zeilen,
      ["einlagen", "erhalten", "exit"],
      (sid) => einzeln.map(({ b }) => (sid === "einlagen" ? b.konto.einlagen : sid === "erhalten" ? bisherErhalten(b.konto) : exitWert(b.exit))),
      t,
    );
    abschnitte.push({
      id: "a2",
      nr: "2",
      titel: tb.einzeln,
      bezeichnung: tb.name,
      spalten: [
        { id: "gesellschaft", titel: tb.gesellschaft, typ: "text", breite: 18 },
        { id: "beteiligung", titel: tx.beteiligung, typ: "prozent", stellen: 2, breite: 10 },
        { id: "einlagen", titel: tb.einlagen, typ: "betrag", breite: 13 },
        { id: "erhalten", titel: tb.erhalten, typ: "betrag", breite: 13 },
        { id: "exit", titel: tb.exit, typ: "betrag", breite: 13 },
        { id: "multiple", titel: tx.multipleEinzeln, typ: "faktor", stellen: 2, breite: 10 },
        { id: "luecken", titel: tb.luecken, typ: "text", breite: 24 },
      ],
      zeilen: [...zeilen, s2],
    });
  }

  const kz: ExportZeile[] = [kennzahl("3.1", tb.kachelAnzahl, { w: String(g.liste.length), typ: "zahl" })];
  if (summe) {
    const alleUnbekannt = exitFehlt === g.liste.reduce((n, p) => n + p.beteiligungen.length, 0);
    kz.push(
      kennzahl("3.2", tb.kachelEinlagen, refAuf(summe, "einlagen"), tb.einlagenFormel),
      kennzahl("3.3", tb.kachelErhalten, refAuf(summe, "erhalten"), tb.erhaltenFormel),
      kennzahl("3.4", tb.kachelExit + (exitFehlt && !alleUnbekannt ? ` ${ts.unvollstaendig}` : ""), alleUnbekannt ? { w: null, typ: "betrag" } : refAuf(summe, "exit"), exitFehlt ? fuelle(tb.exitTeilweise, { anzahl: exitFehlt }) : tb.kachelExitUnter),
    );
  }
  abschnitte.push({ id: "aK", nr: "3", titel: tx.kennzahlen, zeilen: kz });
  m.abschnitte = abschnitte;
  m.aufEinenBlick = kz.map((z) => ({ bezeichnung: z.bezeichnung, ref: z.nr }));
  const oben = [...g.liste].sort((a, b) => b.einlagen.comparedTo(a.einlagen)).slice(0, 10);
  if (oben.length) {
    m.diagramme = [
      {
        titel: fuelle(tx.diagramm, { anzahl: oben.length }),
        einheit: "€",
        art: "balken",
        x: oben.map((p) => p.name),
        reihen: [
          { name: tb.einlagen, werte: oben.map((p) => p.einlagen.toString()) },
          { name: tb.erhalten, werte: oben.map((p) => p.bisherErhalten.toString()) },
          { name: tb.exit, werte: oben.map((p) => exitVon(p)?.toString() ?? null) },
        ],
      },
    ];
  }
  m.hinweise = [
    ...(exitFehlt ? [{ text: fuelle(tb.exitTeilweise, { anzahl: exitFehlt }), luecke: true }] : []),
    { text: `${tx.multiple.replace(/^= /, "")}: ${tb.multipleFormel}` },
    { text: `${tb.exit}: ${tb.exitFormel}` },
    ...g.hinweise.map((h) => ({ text: h })),
  ];
  m.quellen = [tx.quellen];
  return mitAbkuerzungen(m, t);
}
