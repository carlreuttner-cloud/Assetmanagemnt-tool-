/**
 * Seiten-Export `exportWaterfall` (/gesellschaften/[id]/waterfall): verkaufte Häuser mit Preis, Kreditablösung je
 * Kredit, Verteilung vom Verkaufspreis über den Netto-Erlös auf die Stufen und Ergebnis je Gesellschafter. Summen,
 * Netto-Erlös, Stufen, Multiple und Gesamt als Formeln; auf Cent gerundete Beträge der App (Kosten, Ablösung,
 * Verteilung je Gesellschafter) stehen als Werte.
 */
import type { Texte } from "@/i18n";
import { fuelle } from "@/i18n/fuelle";
import type { IsoDatum } from "@/lib/datum";
import type { ExportAbschnitt, ExportModell, ExportWert, ExportZeile, Formel } from "@/lib/export/modell";
import type { Formatierer } from "@/lib/format";
import type { Decimal } from "@/lib/geld";
import type { WaterfallErgebnis } from "@/lib/waterfall";
import { zwischensumme } from "./finanzierung";
import { kennzahl } from "./kreditlisten";
import { anteil, datum, mitAbkuerzungen, rahmen, text, wert, type ExportKopf } from "./rahmen";

export type WaterfallGrundlage = {
  gesellschaft: string;
  datum: IsoDatum;
  verkaeufe: Array<{ name: string; preis: Decimal | null; preisAnnahme: boolean; annahmeText: string | null }>;
  verkaufskostenProzent: Decimal | null;
  e: WaterfallErgebnis;
  nichtAbgeloest: string[];
  vertrag: string | null;
};

export function exportWaterfall(g: WaterfallGrundlage, kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const ts = t.export.seiten;
  const tx = ts.waterfallExport;
  const tw = t.waterfall;
  const { e } = g;
  const m = rahmen(t, f, kopf, { blatt: tx.blatt, titel: fuelle(tx.titel, { name: g.gesellschaft, datum: f.datum(g.datum) }), filter: [g.gesellschaft], bezeichnung: "" });
  m.spalten = [];
  const b = (d: Decimal | null | undefined, formel?: Formel): ExportWert => wert(d, { typ: "betrag", stellen: 2, ...(formel && d != null ? { formel } : {}) });
  const abschnitte: ExportAbschnitt[] = [];

  // 1 Verkaufte Häuser
  const haeuser: ExportZeile[] = g.verkaeufe.map((v, i) => ({
    nr: `1.${i + 1}`,
    art: "detail",
    bezeichnung: v.name,
    werte: { preis: b(v.preis), grundlage: text(v.preis === null ? "" : v.preisAnnahme ? (v.annahmeText ?? "") : tx.eingabe) },
  }));
  const summeHaeuser = haeuser.length ? zwischensumme("1.S", tx.summeHaeuser, haeuser, ["preis"], () => g.verkaeufe.map((v) => v.preis), t) : null;
  if (haeuser.length)
    abschnitte.push({
      id: "a1",
      nr: "1",
      titel: tw.haeuser,
      bezeichnung: tx.haus,
      spalten: [
        { id: "preis", titel: tw.preis, typ: "betrag", stellen: 2, breite: 15 },
        { id: "grundlage", titel: tx.grundlage, typ: "text", breite: 44 },
      ],
      zeilen: [...haeuser, summeHaeuser!],
    });

  // 2 Kredite
  let summeKredite: ExportZeile | null = null;
  const kredite: ExportZeile[] = e.kredite.map((k, i) => ({
    nr: `2.${i + 1}`,
    art: "detail",
    bezeichnung: k.name,
    werte: {
      art: text(t.kreditarten[k.art]),
      nachrangig: text(k.nachrangig ? tx.ja : tx.nein),
      rang: text(k.nachrangig ? (k.rang === null ? tw.ohneRang : fuelle(tw.rangWert, { rang: String(k.rang) })) : ""),
      anteil: anteil(k.anteilProzent, { stellen: 1 }),
      restschuld: b(k.restschuld),
      stichtag: datum(k.restschuldStichtag),
      abloesung: b(k.abloesung),
      vfe: b(k.vorfaelligkeit),
      gezahlt: k.nachrangig ? b(k.gezahlt) : text(tw.vorNetto),
    },
    herleitung: k.abloesung !== null ? `${tw.formeln.kreditabloesung} (${tx.gerundet})` : undefined,
  }));
  if (kredite.length) {
    const nachrang = e.kredite.filter((k) => k.nachrangig);
    summeKredite = zwischensumme(
      "2.S",
      tx.summeKredite,
      kredite,
      ["restschuld", "abloesung", "vfe", "gezahlt"],
      (sid) => (sid === "restschuld" ? e.kredite.map((k) => k.restschuld) : sid === "abloesung" ? e.kredite.map((k) => k.abloesung) : sid === "vfe" ? e.kredite.map((k) => k.vorfaelligkeit) : nachrang.map((k) => k.gezahlt)),
      t,
    );
    abschnitte.push({
      id: "a2",
      nr: "2",
      titel: tw.kreditTabelle,
      bezeichnung: tx.kredit,
      spalten: [
        { id: "art", titel: t.kredite.kreditart, typ: "text", breite: 16 },
        { id: "nachrangig", titel: tx.nachrangig, typ: "text", breite: 10 },
        { id: "rang", titel: "", typ: "text", breite: 14 },
        { id: "anteil", titel: tw.anteil, typ: "prozent", stellen: 1, breite: 10 },
        { id: "restschuld", titel: tw.restschuld, typ: "betrag", stellen: 2, breite: 15 },
        { id: "stichtag", titel: tx.stichtag, typ: "datum", breite: 11 },
        { id: "abloesung", titel: tw.abloesung, typ: "betrag", stellen: 2, breite: 15 },
        { id: "vfe", titel: tw.stufen.vorfaelligkeit, typ: "betrag", stellen: 2, breite: 14 },
        { id: "gezahlt", titel: tw.gezahlt, typ: "betrag", stellen: 2, breite: 16 },
      ],
      zeilen: [...kredite, summeKredite],
    });
  }

  // 4 Gesellschafter (vor 3 gebaut, damit die Stufen darauf verweisen)
  let summeGs: ExportZeile | null = null;
  const gsZeilen: ExportZeile[] = e.gesellschafter.map((gs, i) => {
    const bisher = gs.rueckzahlungenBisher.plus(gs.ausschuettungenBisher);
    const rueckGesamt = gs.summe ? gs.summe.plus(bisher) : null;
    return {
      nr: `4.${i + 1}`,
      art: "detail",
      bezeichnung: gs.name,
      werte: {
        einlagen: b(gs.einlagen),
        bisher: b(bisher),
        offeneVorzug: b(gs.offeneVorzugsrendite),
        rueckzahlung: b(gs.rueckzahlung),
        vorzugsrendite: b(gs.vorzugsrendite),
        gewinn: b(gs.gewinn),
        summe: b(gs.summe, { art: "summe", teile: ["@rueckzahlung", "@vorzugsrendite", "@gewinn"] }),
        rueckGesamt: b(rueckGesamt, { art: "summe", teile: ["@summe", "@bisher"] }),
        multiple: { w: gs.multiple?.toString() ?? null, typ: "faktor", stellen: 2, ...(gs.multiple ? { formel: { art: "quotient" as const, zaehler: "@rueckGesamt", nenner: "@einlagen" } } : {}) },
        darlehen: b(gs.darlehen),
        gesamt: b(gs.gesamt, { art: "summe", teile: ["@summe", "@darlehen"] }),
      },
    };
  });
  const gsSpalten = ["einlagen", "bisher", "offeneVorzug", "rueckzahlung", "vorzugsrendite", "gewinn", "summe", "rueckGesamt", "darlehen", "gesamt"] as const;
  if (gsZeilen.length) {
    summeGs = zwischensumme(
      "4.S",
      tx.summeGesellschafter,
      gsZeilen,
      [...gsSpalten],
      (sid) =>
        e.gesellschafter.map((gs) => {
          const bisher = gs.rueckzahlungenBisher.plus(gs.ausschuettungenBisher);
          return sid === "einlagen" ? gs.einlagen : sid === "bisher" ? bisher : sid === "offeneVorzug" ? gs.offeneVorzugsrendite : sid === "rueckzahlung" ? gs.rueckzahlung : sid === "vorzugsrendite" ? gs.vorzugsrendite : sid === "gewinn" ? gs.gewinn : sid === "summe" ? gs.summe : sid === "rueckGesamt" ? (gs.summe ? gs.summe.plus(bisher) : null) : sid === "darlehen" ? gs.darlehen : gs.gesamt;
        }),
      t,
    );
    summeGs.werte!.multiple = text("");
  }

  // 3 Verteilung des Verkaufserlöses
  const ref = (z: ExportZeile | null, sid: string, d: Decimal | null): ExportWert => (z && d !== null && z.werte![sid]?.w != null ? b(d, { art: "ref", ref: `${z.id}@${sid}` }) : b(d));
  const bank = kredite.filter((_, i) => !e.kredite[i].nachrangig);
  const nachrangig = e.kredite.some((k) => k.nachrangig);
  const stufen: ExportZeile[] = [
    kennzahl("3.1", tw.stufen.verkaufspreis, ref(summeHaeuser, "preis", e.verkaufspreis), tw.formeln.verkaufspreis),
    kennzahl("3.2", tw.stufen.verkaufskosten, b(e.verkaufskosten), `${tw.formeln.verkaufskosten}${g.verkaufskostenProzent ? ` (${f.prozent(g.verkaufskostenProzent, 2)})` : ""}, ${tx.gerundet}`),
    kennzahl(
      "3.3",
      tw.stufen.kreditabloesung,
      b(e.kreditabloesung, bank.length ? { art: "summeWenn", von: kredite[0].nr!, bis: kredite.at(-1)!.nr!, spalte: "abloesung", kriterien: [{ spalte: "nachrangig", gleich: tx.nein }] } : undefined),
      tw.formeln.kreditabloesung,
    ),
    kennzahl("3.4", tw.stufen.vorfaelligkeit, kredite.length ? ref(summeKredite, "vfe", e.vorfaelligkeit) : b(e.vorfaelligkeit), tw.formeln.vorfaelligkeit),
    kennzahl("3.5", tw.stufen.steuern, b(e.steuern), tw.formeln.steuern),
    kennzahl("3.6", tx.netto, b(e.nettoErloes, { art: "differenz", von: "3.1", minus: ["3.2", "3.3", "3.4", "3.5"] }), tw.formeln.nettoErloes),
    ...(nachrangig ? [kennzahl("3.7", tw.stufen.nachrang, ref(summeKredite, "gezahlt", e.stufen.nachrang), tw.formeln.nachrang)] : []),
    kennzahl("3.8", tw.stufen.rueckzahlung, ref(summeGs, "rueckzahlung", e.stufen.rueckzahlung), tw.formeln.rueckzahlung),
    kennzahl("3.9", tw.stufen.vorzugsrendite, ref(summeGs, "vorzugsrendite", e.stufen.vorzugsrendite), tw.formeln.vorzugsrendite),
    kennzahl("3.10", tw.stufen.gewinn, ref(summeGs, "gewinn", e.stufen.gewinn), tw.formeln.gewinn),
  ];
  abschnitte.push({ id: "a3", nr: "3", titel: tx.ergebnis, zeilen: stufen });
  if (gsZeilen.length)
    abschnitte.push({
      id: "a4",
      nr: "4",
      titel: tw.gesellschafterTabelle,
      bezeichnung: tx.gesellschafter,
      spalten: [
        { id: "einlagen", titel: tw.einlagen, typ: "betrag", stellen: 2, breite: 14 },
        { id: "bisher", titel: tw.bisherZurueck, typ: "betrag", stellen: 2, breite: 14 },
        { id: "offeneVorzug", titel: tw.offeneVorzugsrendite, typ: "betrag", stellen: 2, breite: 14 },
        { id: "rueckzahlung", titel: tw.stufen.rueckzahlung, typ: "betrag", stellen: 2, breite: 14 },
        { id: "vorzugsrendite", titel: tw.stufen.vorzugsrendite, typ: "betrag", stellen: 2, breite: 14 },
        { id: "gewinn", titel: tw.stufen.gewinn, typ: "betrag", stellen: 2, breite: 14 },
        { id: "summe", titel: tw.summe, typ: "betrag", stellen: 2, breite: 14 },
        { id: "rueckGesamt", titel: tx.rueckGesamt, typ: "betrag", stellen: 2, breite: 14 },
        { id: "multiple", titel: tw.multiple, typ: "faktor", stellen: 2, breite: 9 },
        { id: "darlehen", titel: tw.darlehen, typ: "betrag", stellen: 2, breite: 14 },
        { id: "gesamt", titel: tw.gesamt, typ: "betrag", stellen: 2, breite: 15 },
      ],
      zeilen: [...gsZeilen, summeGs!],
    });
  m.abschnitte = abschnitte;
  m.aufEinenBlick = ["3.1", "3.3", "3.6", "3.8", "3.10"].map((r) => ({ bezeichnung: stufen.find((z) => z.nr === r)!.bezeichnung.replace(/^= /, ""), ref: r }));

  const minus = (d: Decimal | null) => (d ? d.negated() : null);
  const reihe: Array<[string, Decimal | null]> = [
    [tw.stufenKurz.verkaufspreis, e.verkaufspreis],
    [tw.stufenKurz.verkaufskosten, minus(e.verkaufskosten)],
    [tw.stufenKurz.kreditabloesung, minus(e.kreditabloesung)],
    [tw.stufenKurz.vorfaelligkeit, minus(e.vorfaelligkeit)],
    [tw.stufenKurz.steuern, minus(e.steuern)],
    [tw.stufenKurz.nettoErloes, e.nettoErloes],
    ...(nachrangig ? [[tw.stufenKurz.nachrang, minus(e.stufen.nachrang)] as [string, Decimal | null]] : []),
    [tw.stufenKurz.rueckzahlung, minus(e.stufen.rueckzahlung)],
    [tw.stufenKurz.vorzugsrendite, minus(e.stufen.vorzugsrendite)],
    [tw.stufenKurz.gewinn, minus(e.stufen.gewinn)],
  ];
  m.diagramme = [{ titel: tw.diagramm.replace(/ \(in €\)$/, ""), einheit: "€", art: "wasserfall", x: reihe.map((s) => s[0]), reihen: [{ name: tw.stufenTitel, werte: reihe.map((s) => s[1]?.toString() ?? null) }], summen: [0, 5] }];
  m.hinweise = [
    ...e.luecken.map((l) => ({ text: fuelle(tw.lueckenText[l.art], { bezug: l.bezug ?? "" }), luecke: true })),
    ...(e.nettoErloes?.isNegative() ? [{ text: tw.negativ }] : []),
    ...(e.nachrangUnterdeckung ? [{ text: tw.nachrangUnterdeckung }] : []),
    ...(e.unterdeckung && !e.nachrangUnterdeckung && !e.nettoErloes?.isNegative() ? [{ text: tw.unterdeckung }] : []),
    ...(g.nichtAbgeloest.length ? [{ text: fuelle(tw.teilverkaufNachrang, { namen: g.nichtAbgeloest.join(", ") }) }] : []),
    ...(kredite.length ? [{ text: tx.stichtagHinweis }] : []),
    ...(g.vertrag ? [{ text: g.vertrag }] : []),
    { text: tw.multipleHinweis },
    { text: tw.nichtEnthalten },
  ];
  m.quellen = [tx.quellen];
  return mitAbkuerzungen(m, t);
}
