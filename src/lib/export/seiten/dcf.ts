/**
 * Seiten-Export `exportDcf` (/dcf, gewähltes Haus): Grundlage heute, Annahmen, Reinerträge und Barwerte je Jahr,
 * Verkauf, Ergebnis mit Vergleich zum Verkehrswert und Sensitivität. Formeln für Jahresmiete, Rohertrag,
 * Mietausfall/Bewirtschaftung (× Annahme), Reinertrag, Barwert, Verkauf, DCF-Wert und Kennzahlen; Steigerungs-
 * und Abzinsungsfaktoren (Potenzen) als Werte aus der App. Fehlen Annahmen, bleibt das Ergebnis unbekannt.
 */
import type { Texte } from "@/i18n";
import { fuelle } from "@/i18n/fuelle";
import { ANNAHMEN, type DcfAnnahmen, type DcfErgebnis } from "@/lib/dcf";
import type { ExportAbschnitt, ExportModell, ExportWert, ExportZeile, Formel } from "@/lib/export/modell";
import type { Formatierer } from "@/lib/format";
import type { Decimal } from "@/lib/geld";
import { kennzahl } from "./kreditlisten";
import { mitAbkuerzungen, rahmen, text, wert, type ExportKopf } from "./rahmen";

export type DcfGrundlageExport = {
  haus: string;
  stichtag: string;
  sollMonat: Decimal;
  erwartetLeerMonat: Decimal;
  leerOhneErwartung: number;
  flaeche: Decimal;
  vergleich: { wert: Decimal; stichtag: string; quelle: string | null } | null;
  a: DcfAnnahmen;
  e: DcfErgebnis;
  sens: Array<Array<{ diskontzins: Decimal; exitRendite: Decimal; wert: Decimal | null }>> | null;
  rechnung: string | null;
};

const PROZENT = new Set(["mietsteigerung", "mietausfall", "bewirtschaftung", "kostensteigerung", "diskontzins", "exitRendite", "verkaufskosten"]);

export function exportDcf(g: DcfGrundlageExport, kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const ts = t.export.seiten;
  const tx = ts.dcfExport;
  const td = t.dcf;
  const { a, e } = g;
  const m = rahmen(t, f, kopf, { blatt: tx.blatt, titel: fuelle(tx.titel, { haus: g.haus }), filter: [g.haus, g.rechnung ?? ""], bezeichnung: "" });
  m.spalten = [];
  const k = (nr: string, bez: string, w: ExportWert, herleitung?: string) => kennzahl(nr, bez, w, herleitung);
  const betrag = (d: Decimal | null, formel?: Formel): ExportWert => ({ w: d === null ? null : d.toString(), typ: "betrag", ...(formel && d !== null ? { formel } : {}) });
  const quote = (d: Decimal | null, formel?: Formel): ExportWert => ({ w: d === null ? null : d.dividedBy(100).toString(), typ: "prozent", stellen: 2, ...(formel && d !== null ? { formel } : {}) });

  // 1 Grundlage
  const abschnitte: ExportAbschnitt[] = [];
  abschnitte.push({
    id: "a1",
    nr: "1",
    titel: fuelle(tx.grundlage, { stichtag: f.datum(g.stichtag) }),
    zeilen: [
      k("1.1", tx.sollMonat, { ...betrag(g.sollMonat), stellen: 2 }),
      k("1.2", tx.jnkmVermietet, { ...betrag(e.jnkmVermietet, { art: "produkt", faktoren: ["1.1", { zahl: "12" }] }), stellen: 2 }, td.jnkmVermietetFormel),
      k("1.3", tx.erwartetMonat + (g.leerOhneErwartung ? ` ${ts.unvollstaendig}` : ""), { ...betrag(g.erwartetLeerMonat), stellen: 2 }, g.leerOhneErwartung ? fuelle(td.leerOhne, { anzahl: g.leerOhneErwartung }) : undefined),
      k("1.4", tx.jnkmLeerstand, a.leerstandEinrechnen ? { ...betrag(e.jnkmLeerstand, { art: "produkt", faktoren: ["1.3", { zahl: "12" }] }), stellen: 2 } : { ...text(tx.nichtEingerechnet), typ: "betrag" }, td.leerstandEinrechnen),
      k("1.5", tx.rohertrag1, { ...betrag(e.rohertrag1, { art: "summe", teile: ["1.2", "1.4"] }), stellen: 2 }),
      k("1.6", td.flaeche, { w: g.flaeche.toString(), typ: "zahl", stellen: 2 }),
      k("1.7", td.vergleichswert, betrag(g.vergleich?.wert ?? null), g.vergleich ? `${f.datum(g.vergleich.stichtag)}${g.vergleich.quelle ? ` · ${g.vergleich.quelle}` : ""}` : td.keinVergleich),
    ],
  });

  // 2 Annahmen
  abschnitte.push({
    id: "a2",
    nr: "2",
    titel: tx.annahmen,
    zeilen: ANNAHMEN.map((x, i) => {
      const v = a[x] as Decimal | number | null;
      const w: ExportWert = v === null ? { w: null, typ: "zahl" } : PROZENT.has(x) ? quote(v as Decimal) : { w: String(v), typ: x === "haltedauer" ? "zahl" : "betrag", stellen: x === "haltedauer" ? 0 : 2 };
      return k(`2.${i + 1}`, td.felder[x], w, td.hinweise[x]);
    }),
  });
  const ref = (x: (typeof ANNAHMEN)[number]) => `2.${ANNAHMEN.indexOf(x) + 1}`;

  if (e.jahre.length) {
    const n = e.jahre.length;
    const jahrStart = Number(g.stichtag.slice(0, 4));
    const zeilen: ExportZeile[] = e.jahre.map((j) => ({
      nr: `3.${j.jahr}`,
      art: "detail",
      bezeichnung: `${j.jahr} (${jahrStart + j.jahr - 1}/${String(jahrStart + j.jahr).slice(2)})`,
      werte: {
        rohertrag: j.jahr === 1 ? wert(j.rohertrag, { formel: { art: "ref", ref: "1.5" } }) : wert(j.rohertrag),
        mietausfall: wert(j.mietausfall, { formel: { art: "produkt", faktoren: ["@rohertrag", ref("mietausfall")] } }),
        bewirtschaftung: wert(j.bewirtschaftung, { formel: { art: "produkt", faktoren: ["@rohertrag", ref("bewirtschaftung")] } }),
        instandhaltung: j.jahr === 1 ? wert(j.instandhaltung, { formel: { art: "produkt", faktoren: ["1.6", ref("instandhaltungQm")] } }) : wert(j.instandhaltung),
        reinertrag: wert(j.reinertrag, { formel: { art: "differenz", von: "@rohertrag", minus: ["@mietausfall", "@bewirtschaftung", "@instandhaltung"] } }),
        abzinsung: wert(j.abzinsung, { stellen: 4 }),
        barwert: wert(j.barwert, { formel: { art: "produkt", faktoren: ["@reinertrag", "@abzinsung"] } }),
      },
    }));
    abschnitte.push({
      id: "a3",
      nr: "3",
      titel: tx.jahre,
      bezeichnung: td.spalten.jahr,
      spalten: [
        { id: "rohertrag", titel: td.spalten.rohertrag, typ: "betrag", breite: 13 },
        { id: "mietausfall", titel: `= ${td.spalten.mietausfall}`, typ: "betrag", breite: 12 },
        { id: "bewirtschaftung", titel: `= ${td.spalten.bewirtschaftung}`, typ: "betrag", breite: 13 },
        { id: "instandhaltung", titel: td.spalten.instandhaltung, typ: "betrag", breite: 13 },
        { id: "reinertrag", titel: `= ${td.spalten.reinertrag}`, typ: "betrag", breite: 13 },
        { id: "abzinsung", titel: td.spalten.abzinsung, typ: "faktor", stellen: 4, breite: 12 },
        { id: "barwert", titel: `= ${td.spalten.barwert}`, typ: "betrag", breite: 13 },
      ],
      zeilen: [
        ...zeilen,
        {
          id: "3.N1",
          art: "zwischensumme",
          bezeichnung: fuelle(tx.jahrN1, { n: n + 1 }),
          werte: {
            reinertrag: wert(e.reinertragExit),
            rohertrag: text(""),
            mietausfall: text(""),
            bewirtschaftung: text(""),
            instandhaltung: text(""),
            abzinsung: text(""),
            barwert: text(""),
          },
          herleitung: tx.hFaktoren,
        },
      ],
    });
    abschnitte.push({
      id: "a4",
      nr: "4",
      titel: fuelle(tx.verkauf, { n }),
      zeilen: [
        k("4.1", fuelle(tx.reinertragExit, { n: n + 1 }), betrag(e.reinertragExit, { art: "ref", ref: "3.N1@reinertrag" })),
        k("4.2", tx.verkaufswert, betrag(e.verkaufswert, { art: "quotient", zaehler: "4.1", nenner: ref("exitRendite") })),
        k("4.3", tx.verkaufskosten, betrag(e.verkaufskosten, { art: "produkt", faktoren: ["4.2", ref("verkaufskosten")] })),
        k("4.4", tx.verkaufNetto, betrag(e.verkaufNetto, { art: "differenz", von: "4.2", minus: ["4.3"] })),
        k("4.5", fuelle(tx.abzinsungN, { n }), { w: e.jahre[n - 1].abzinsung.toString(), typ: "faktor", stellen: 4, formel: { art: "ref", ref: `3.${n}@abzinsung` } }),
        k("4.6", tx.verkaufBarwert, betrag(e.verkaufBarwert, { art: "produkt", faktoren: ["4.4", "4.5"] })),
      ],
    });
  }

  // 5 Ergebnis wie die Kacheln
  const n = a.haltedauer ?? 0;
  const abw = e.wert && g.vergleich && !g.vergleich.wert.isZero() ? e.wert.minus(g.vergleich.wert) : null;
  const ergebnis: ExportZeile[] = e.jahre.length
    ? [
        k("5.1", fuelle(tx.summeBarwerte, { n }), betrag(e.summeBarwerte, { art: "summe", teile: e.jahre.map((j) => `3.${j.jahr}@barwert`) })),
        k("5.2", tx.wert + (e.unvollstaendig ? ` ${ts.unvollstaendig}` : ""), betrag(e.wert, { art: "summe", teile: ["5.1", "4.6"] }), fuelle(td.wertFormel, { n })),
        k("5.3", tx.abweichung, betrag(abw, { art: "differenz", von: "5.2", minus: ["1.7"] })),
        k("5.4", td.kachelVergleich, quote(abw ? abw.dividedBy(g.vergleich!.wert).times(100) : null, { art: "quotient", zaehler: "5.3", nenner: "1.7" }), td.vergleichFormel),
        k("5.5", td.kachelNar, quote(e.nettoanfangsrendite, { art: "quotient", zaehler: "3.1@reinertrag", nenner: "5.2" }), td.narFormel),
        k("5.6", td.kachelFaktor, { w: e.faktor?.toString() ?? null, typ: "faktor", stellen: 1, ...(e.faktor ? { formel: { art: "quotient" as const, zaehler: "5.2", nenner: "1.5" } } : {}) }, td.faktorFormel),
        k("5.7", td.kachelAnteil, quote(e.anteilVerkauf, { art: "quotient", zaehler: "4.6", nenner: "5.2" })),
      ]
    : [k("5.1", tx.wert, { w: null, typ: "betrag" }, fuelle(td.fehlend, { liste: e.fehlend.map((x) => td.felder[x]).join(", ") }))];
  abschnitte.push({ id: "a5", nr: "5", titel: tx.ergebnis, zeilen: ergebnis });

  if (g.sens) {
    const spalten = g.sens[0].map((z, i) => ({ id: `e${i}`, titel: `${td.kurz.exitRendite} ${f.prozent(z.exitRendite, 2)}`, typ: "betrag" as const, breite: 14 }));
    abschnitte.push({
      id: "a6",
      nr: "6",
      titel: tx.sensitivitaet,
      bezeichnung: tx.diskontzins,
      spalten,
      zeilen: g.sens.map((zeile, i) => ({
        nr: `6.${i + 1}`,
        art: "detail" as const,
        bezeichnung: `${td.kurz.diskontzins} ${f.prozent(zeile[0].diskontzins, 2)}`,
        werte: Object.fromEntries(zeile.map((z, j) => [`e${j}`, wert(z.wert)])),
      })),
    });
  }
  m.abschnitte = abschnitte;
  m.aufEinenBlick = e.jahre.length ? ["5.2", "5.4", "5.5", "5.6", "5.7"].map((r) => ({ bezeichnung: ergebnis.find((z) => z.nr === r)!.bezeichnung.replace(/^= /, ""), ref: r })) : [{ bezeichnung: tx.wert, ref: "5.1" }];
  if (e.jahre.length) {
    m.diagramme = [
      {
        titel: td.diagramm.replace(/ \(€\)$/, ""),
        einheit: "€",
        art: "saeulen",
        x: e.jahre.map((j) => String(Number(g.stichtag.slice(0, 4)) + j.jahr - 1)),
        reihen: [{ name: td.spalten.reinertrag, werte: e.jahre.map((j) => j.reinertrag.toString()) }],
      },
    ];
  }
  m.hinweise = [
    ...(e.fehlend.length ? [{ text: fuelle(td.fehlend, { liste: e.fehlend.map((x) => td.felder[x]).join(", ") }), luecke: true }] : []),
    ...(e.unvollstaendig ? [{ text: fuelle(td.unvollstaendig, { anzahl: g.leerOhneErwartung }), luecke: true }] : []),
    { text: td.ohneFinanzierung },
    ...(e.jahre.length ? [{ text: tx.hFaktoren }] : []),
    { text: td.sensitivitaetHinweis },
  ];
  m.quellen = [tx.quellen];
  return mitAbkuerzungen(m, t);
}
