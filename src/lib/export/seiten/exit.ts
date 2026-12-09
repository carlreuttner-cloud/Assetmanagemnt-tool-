/**
 * Seiten-Export `exportExit` (/exit, gewähltes Haus): Preisvorschläge, Annahmen, Kreditablöse je Kredit mit Summe,
 * Ergebnis vom Preis über Netto-Erlös und Ablöse zum Erlös und Wertzuwachs als Formeln, Wasserfall-Diagramm.
 * Auf Cent gerundete Beträge der App (Kosten, Ablöse je Kredit) stehen als Werte.
 */
import type { Texte } from "@/i18n";
import { fuelle } from "@/i18n/fuelle";
import type { ExitErgebnis, ExitParameter, Preisvorschlaege } from "@/lib/exit";
import type { ExportAbschnitt, ExportModell, ExportWert, ExportZeile, Formel } from "@/lib/export/modell";
import type { Formatierer } from "@/lib/format";
import type { Decimal } from "@/lib/geld";
import { zwischensumme } from "./finanzierung";
import { kennzahl } from "./kreditlisten";
import { anteil, mitAbkuerzungen, rahmen, text, wert, type ExportKopf } from "./rahmen";

export type ExitGrundlage = {
  haus: string;
  p: ExitParameter;
  v: Preisvorschlaege;
  e: ExitErgebnis;
  kaufpreis: Decimal | null;
  investitionen: Decimal;
  kredite: Map<string, string>;
  rechnung: string | null;
};

export function exportExit(g: ExitGrundlage, kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const ts = t.export.seiten;
  const tx = ts.exitExport;
  const te = t.exit;
  const { p, v, e } = g;
  const m = rahmen(t, f, kopf, { blatt: tx.blatt, titel: fuelle(tx.titel, { haus: g.haus, datum: f.datum(p.verkaufsdatum) }), filter: [g.haus, g.rechnung ?? ""], bezeichnung: "" });
  m.spalten = [];
  const b = (d: Decimal | null | undefined, formel?: Formel): ExportWert => ({ w: d == null ? null : d.toString(), typ: "betrag", stellen: 2, ...(formel && d != null ? { formel } : {}) });
  const prozent = (d: Decimal | null): ExportWert => ({ ...anteil(d, { stellen: 2 }), typ: "prozent" });
  const markiert = (basis: ExitParameter["basis"], s: string) => (p.basis === basis ? `${s} ${tx.gewaehlt}` : s);
  const abschnitte: ExportAbschnitt[] = [
    {
      id: "a1",
      nr: "1",
      titel: te.vorschlaege,
      zeilen: [
        kennzahl("1.1", tx.sollMonat, b(v.miete.sollMonat)),
        kennzahl("1.2", tx.jahresmiete, b(v.miete.jahresmiete, { art: "produkt", faktoren: ["1.1", { zahl: "12" }] })),
        kennzahl("1.3", te.faktorWert, { w: v.miete.faktor?.toString() ?? null, typ: "faktor", stellen: 2 }, v.miete.faktorQuelle === "eingabe" ? te.faktorEingabe : v.miete.faktorQuelle === "gutachten" ? fuelle(te.faktorAusGutachten, { datum: f.datum(v.miete.faktorStichtag!) }) : te.faktorFehlt),
        kennzahl("1.4", markiert("miete", tx.preisMiete), b(v.miete.preis), te.vorschlagMieteFormel),
        kennzahl("1.5", markiert("marktwert", te.vorschlagMarktwert), b(v.marktwert?.wert), v.marktwert ? `${f.datum(v.marktwert.stichtag)}${v.marktwert.quelle ? ` · ${v.marktwert.quelle}` : ""}` : te.marktwertFehlt),
        kennzahl("1.6", markiert("gutachten", te.vorschlagGutachten), b(v.gutachten?.wert), v.gutachten ? `${f.datum(v.gutachten.stichtag)}${v.gutachten.gutachter ? ` · ${v.gutachten.gutachter}` : ""}` : te.gutachtenFehlt),
      ],
    },
    {
      id: "a2",
      nr: "2",
      titel: te.annahmen,
      zeilen: [
        kennzahl("2.1", te.verkaufsdatum, { w: p.verkaufsdatum, typ: "datum" }),
        kennzahl("2.2", tx.basis, text(te.basen[p.basis])),
        ...(p.basis === "frei" ? [kennzahl("2.3", te.preis, b(p.preis))] : []),
        kennzahl("2.4", te.makler, prozent(p.maklerProzent), te.kostenLeer),
        kennzahl("2.5", te.sonstige, prozent(p.sonstigeProzent), te.sonstigeHinweis),
        kennzahl("2.6", te.vfe, prozent(p.vfeProzent), te.vfeHinweis),
      ],
    },
  ];
  const preisRef = p.basis === "miete" ? "1.4" : p.basis === "marktwert" ? "1.5" : p.basis === "gutachten" ? "1.6" : "2.3";

  // 3 Kredite
  let summe: ExportZeile | null = null;
  if (e.kredite.length) {
    const detail: ExportZeile[] = e.kredite.map((k, i) => ({
      nr: `3.${i + 1}`,
      art: "detail",
      bezeichnung: g.kredite.get(k.kreditId) ?? k.kreditId,
      werte: {
        restschuld: wert(k.restschuld, { stellen: 2 }),
        herkunft: { w: k.herkunft ? te.herkunft[k.herkunft] : "" },
        stichtag: { w: k.stichtag },
        anteil: anteil(k.anteilProzent, { stellen: 2 }),
        abloese: wert(k.abloese, { stellen: 2 }),
        vfe: k.vfePflichtig ? wert(k.vfe, { stellen: 2 }) : text("–"),
      },
      herleitung: [k.herkunft ? te.herkunftHinweis[k.herkunft] : te.lueckeTexte.restschuld, k.anteilProzent.equals(100) ? "" : te.gesamtgrundschuld, tx.kosten].filter(Boolean).join(" · "),
    }));
    summe = zwischensumme("3.S", tx.summeKredite, detail, ["abloese", "vfe"], (sid) => e.kredite.filter((k) => sid === "abloese" || k.vfePflichtig).map((k) => (sid === "abloese" ? k.abloese : k.vfe)), t);
    abschnitte.push({
      id: "a3",
      nr: "3",
      titel: te.kredite,
      bezeichnung: te.kredit,
      spalten: [
        { id: "restschuld", titel: te.restschuld, typ: "betrag", stellen: 2, breite: 14 },
        { id: "herkunft", titel: tx.herkunft, typ: "text", breite: 14 },
        { id: "stichtag", titel: t.allgemein.stichtag, typ: "datum", breite: 11 },
        { id: "anteil", titel: te.anteil, typ: "prozent", stellen: 2, breite: 9 },
        { id: "abloese", titel: te.abloese, typ: "betrag", stellen: 2, breite: 14 },
        { id: "vfe", titel: te.vfeSpalte, typ: "betrag", stellen: 2, breite: 12 },
      ],
      zeilen: [...detail, summe],
    });
  }

  // 4 Ergebnis
  const ref = (z: ExportZeile | null, sid: string, d: Decimal | null): ExportWert => (z && d !== null && z.werte![sid].w !== null ? b(d, { art: "ref", ref: `${z.id}@${sid}` }) : b(d));
  const vfe0 = e.kredite.every((k) => !k.vfePflichtig);
  const ergebnis: ExportZeile[] = [
    kennzahl("4.1", te.kachelPreis, b(e.preis, { art: "ref", ref: preisRef }), te.basen[p.basis]),
    kennzahl("4.2", te.stufen.makler, b(e.makler), tx.kosten),
    kennzahl("4.3", te.stufen.sonstige, b(e.sonstige), tx.kosten),
    kennzahl("4.4", tx.netto, b(e.nettoErloes, { art: "differenz", von: "4.1", minus: ["4.2", "4.3"] }), te.nettoFormel),
    kennzahl("4.5", tx.abloese, e.kredite.length ? ref(summe, "abloese", e.abloese) : b(e.abloese)),
    kennzahl("4.6", tx.vfe, vfe0 ? b(e.vfe) : ref(summe, "vfe", e.vfe)),
    kennzahl("4.7", tx.ergebnis, b(e.ergebnis, { art: "differenz", von: "4.4", minus: ["4.5", "4.6"] }), te.ergebnisFormel),
    kennzahl("4.8", te.kaufpreis, b(g.kaufpreis)),
    kennzahl("4.9", te.investitionen, b(g.investitionen)),
    kennzahl("4.10", tx.einstand, b(e.einstand, { art: "summe", teile: ["4.8", "4.9"] })),
    kennzahl("4.11", tx.wertzuwachs, b(e.wertzuwachs, { art: "differenz", von: "4.4", minus: ["4.10"] }), `${te.wertzuwachsFormel}. ${te.wertzuwachsHinweis}`),
  ];
  abschnitte.push({ id: "a4", nr: "4", titel: fuelle(te.ergebnis, { datum: f.datum(p.verkaufsdatum) }), zeilen: ergebnis });
  m.abschnitte = abschnitte;
  m.aufEinenBlick = ["4.1", "4.4", "4.5", "4.7", "4.11"].map((r) => ({ bezeichnung: ergebnis.find((z) => z.nr === r)!.bezeichnung.replace(/^= /, ""), ref: r }));
  const stufen: Array<[string, Decimal | null]> = [
    [te.stufenKurz.preis, e.preis],
    [te.stufenKurz.makler, e.makler ? e.makler.negated() : null],
    [te.stufenKurz.sonstige, e.sonstige ? e.sonstige.negated() : null],
    [te.stufenKurz.abloese, e.abloese ? e.abloese.negated() : null],
    [te.stufenKurz.vfe, e.vfe ? e.vfe.negated() : null],
    [te.stufenKurz.ergebnis, e.ergebnis],
  ];
  m.diagramme = [{ titel: te.diagramm.replace(/ \(€\)$/, ""), einheit: "€", art: "wasserfall", x: stufen.map((s) => s[0]), reihen: [{ name: te.kachelErgebnis, werte: stufen.map((s) => s[1]?.toString() ?? null) }], summen: [0, 5] }];
  m.hinweise = [...e.luecken.map((l) => ({ text: te.lueckeTexte[l], luecke: true })), { text: te.steuernHinweis }, { text: te.vorschlaegeHinweis }, ...(e.ergebnis?.isNegative() ? [{ text: te.negativ }] : [])];
  m.quellen = [tx.quellen];
  return mitAbkuerzungen(m, t);
}
