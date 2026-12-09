/**
 * Seiten-Export des Hausblatts (/haeuser/[id], Art 2): Flächen und Leerstand → Mieteinnahmen (NKM Monat →
 * JNKM) → nicht umlagefähige Kosten → NOI → Kapitaldienst → Cashflow → Wert und Kennzahlen, mit
 * Diagramm „Mietverlauf“. Werte aus `hausKennzahlen` (wie die Seite); Rechenschritte sind Formeln,
 * solange die App den Wert kennt, sonst „unbekannt“ mit Grund.
 */
import type { Texte } from "@/i18n";
import { fuelle } from "@/i18n/fuelle";
import { BEWIRTSCHAFTUNG_ARTEN } from "@/lib/bewirtschaftung";
import type { IsoDatum } from "@/lib/datum";
import type { ExportModell, ExportWert, ExportZeile, Formel, SpaltenTyp } from "@/lib/export/modell";
import type { Formatierer } from "@/lib/format";
import { dezimal, type Decimal } from "@/lib/geld";
import { summeOderUnbekannt, vollstaendig, type Kennzahlen } from "@/lib/kennzahlen";
import { NUTZUNGSARTEN, inFlaeche } from "@/lib/nutzungsart";
import { anteil, mitAbkuerzungen, rahmen, wert, type ExportKopf } from "./rahmen";

export type HausGrundlage = {
  name: string;
  gesellschaft: string;
  k: Kennzahlen;
  kaufpreis: Decimal | null;
  kaufnebenkosten: Decimal | null;
  /** Mietverlauf wie auf der Seite (JNKM je Mieterliste) */
  verlauf: Array<{ stichtag: IsoDatum; sollJahr: Decimal | null; istJahr: Decimal | null }>;
  stichtag: IsoDatum;
};

export function exportHaus(g: HausGrundlage, kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const ts = t.export.seiten;
  const th = ts.haus;
  const { k } = g;
  const m = rahmen(t, f, kopf, { blatt: g.name, titel: fuelle(th.titel, { name: g.name }), wer: [g.gesellschaft, g.name], bezeichnung: th.posten });
  m.spalten = [{ id: "wert", titel: th.wert, typ: "betrag", breite: 16 }];
  const unbekannt = (grund: string) => fuelle(ts.unbekanntWeil, { grund });
  /** Kennzahl-Zeile; berechnete Zeilen bekommen die Formel nur, wenn die App den Wert kennt. */
  const z = (nr: string, bezeichnung: string, w: Decimal | null, typ: SpaltenTyp, o: { formel?: Formel; herleitung?: string; stellen?: number; prozent?: boolean; grund?: string } = {}): ExportZeile => {
    const zelle: ExportWert = o.prozent ? anteil(w, { typ, stellen: o.stellen }) : wert(w, { typ, stellen: o.stellen });
    return {
      nr,
      art: "kennzahl",
      bezeichnung,
      berechnet: !!o.formel,
      wert: { ...zelle, ...(o.formel && w !== null ? { formel: o.formel } : {}) },
      herleitung: w === null && o.grund ? unbekannt(o.grund) : o.herleitung,
    };
  };
  const art = (a: (typeof NUTZUNGSARTEN)[number]) => t.nutzungsarten[a];
  const l = k.luecken;

  // ---- 1 Flächen und Leerstand ----
  const flaechen: ExportZeile[] = [
    z("1.1", fuelle(th.flaecheArt, { art: art("WOHNUNG") }), k.nachArt.WOHNUNG.flaeche, "flaeche"),
    z("1.2", fuelle(th.flaecheArt, { art: art("GEWERBE") }), k.nachArt.GEWERBE.flaeche, "flaeche"),
    z("1.3", th.flaeche, k.flaeche, "flaeche", { formel: { art: "summe", teile: ["1.1", "1.2"] }, herleitung: fuelle(ts.summeFormel, { a: "1.1", b: "1.2" }) }),
    z("1.4", th.leerFlaeche, k.leerFlaeche, "flaeche"),
    z("1.5", th.leerQuote, k.leerstandQuote, "prozent", { prozent: true, formel: { art: "quotient", zaehler: "1.4", nenner: "1.3" }, herleitung: fuelle(ts.quotient, { zaehler: "1.4", nenner: "1.3" }) }),
    z("1.6", th.einheiten, dezimal(k.einheiten), "zahl"),
    z("1.7", th.leereEinheiten, dezimal(k.leereEinheiten), "zahl"),
  ];

  // ---- 2 Mieteinnahmen: Soll je Nutzung → Monat → Jahr; Ist ----
  const mieteBekannt = vollstaendig(l.miete);
  const mieteGrund = fuelle(ts.bestand.lMiete, { anzahl: l.miete.fehlend });
  const mieten: ExportZeile[] = [
    ...NUTZUNGSARTEN.map((a, i) => z(`2.${i + 1}`, fuelle(th.sollArt, { art: art(a) }), k.nachArt[a].sollMonat, "betrag", { stellen: 2 })),
    z("2.4", th.sollMonat, k.sollMonat, "betrag", { stellen: 2, formel: { art: "summe", teile: ["2.1", "2.2", "2.3"] }, herleitung: "= 2.1 + 2.2 + 2.3" }),
    z("2.5", th.sollJahr, k.sollJahr, "betrag", { formel: { art: "produkt", faktoren: ["2.4", { zahl: "12" }] }, herleitung: fuelle(th.hMal12, { nr: "2.4" }) }),
    z("2.6", th.istMonat, k.istMonat, "betrag", { stellen: 2 }),
    z("2.7", th.istJahr, k.istJahr, "betrag", { formel: { art: "produkt", faktoren: ["2.6", { zahl: "12" }] }, herleitung: fuelle(th.hMal12, { nr: "2.6" }) }),
    z("2.8", th.erwartet, k.erwartetLeerMonat, "betrag", { stellen: 2, herleitung: th.hErwartet }),
  ];
  if (!mieteBekannt) mieten.forEach((x) => (x.herleitung = [x.herleitung, fuelle(ts.bestand.hLuecke, { liste: mieteGrund })].filter(Boolean).join(" · ")));

  // ---- 3 Nicht umlagefähige Kosten (maßgebliches Kalenderjahr) ----
  const kostenBekannt = vollstaendig(l.bewirtschaftung);
  const fehlend = BEWIRTSCHAFTUNG_ARTEN.filter((a) => k.kostenFehlend[a] > 0).map((a) => t.ertrag.arten[a]);
  const kostenJahr = l.bewirtschaftung.bis?.slice(0, 4);
  const kostenGrund = fuelle(th.hKostenFehlen, { liste: fehlend.join(", ") || "–" });
  const kosten: ExportZeile[] = [
    ...BEWIRTSCHAFTUNG_ARTEN.map((a, i) => z(`3.${i + 1}`, t.ertrag.arten[a], kostenBekannt ? k.kostenNachArt[a] : null, "betrag", { herleitung: kostenJahr ? fuelle(th.hKostenJahr, { jahr: kostenJahr }) : "", grund: kostenGrund })),
    z("3.5", th.kostenSumme, kostenBekannt ? k.bewirtschaftungJahr : null, "betrag", { formel: { art: "summe", teile: ["3.1", "3.2", "3.3", "3.4"] }, herleitung: "= 3.1 + 3.2 + 3.3 + 3.4", grund: kostenGrund }),
  ];

  // ---- 4 NOI = Ist-JNKM − Kosten ----
  const noi: ExportZeile[] = [
    z("4.1", th.istJahrRef, k.istJahr, "betrag", { formel: { art: "ref", ref: "2.7" }, herleitung: fuelle(ts.ausZeile, { nr: "2.7" }) }),
    z("4.2", th.kostenRef, kostenBekannt ? k.bewirtschaftungJahr : null, "betrag", { formel: { art: "ref", ref: "3.5" }, herleitung: fuelle(ts.ausZeile, { nr: "3.5" }), grund: kostenGrund }),
    z("4.3", th.noiZeile, k.noi, "betrag", { formel: { art: "differenz", von: "4.1", minus: ["4.2"] }, herleitung: fuelle(ts.differenz, { von: "4.1", minus: "4.2" }), grund: !kostenBekannt ? kostenGrund : mieteGrund }),
  ];
  noi[0].berechnet = false;
  noi[1].berechnet = false;

  // ---- 5 Kapitaldienst (anteilig) ----
  const kdBekannt = vollstaendig(l.kapitaldienst);
  const kdGrund = fuelle(ts.bestand.lKapitaldienst, { anzahl: l.kapitaldienst.fehlend });
  const kd: ExportZeile[] = [
    z("5.1", th.zinsen, kdBekannt ? k.zinsenJahr : null, "betrag", { herleitung: ts.bestand.hAnteilig, grund: kdGrund }),
    z("5.2", th.tilgung, kdBekannt ? k.tilgungJahr : null, "betrag", { herleitung: ts.bestand.hAnteilig, grund: kdGrund }),
    z("5.3", th.kd, kdBekannt ? k.kapitaldienstJahr : null, "betrag", { formel: { art: "summe", teile: ["5.1", "5.2"] }, herleitung: fuelle(ts.summeFormel, { a: "5.1", b: "5.2" }), grund: kdGrund }),
  ];

  // ---- 6 Cashflow nach Kapitaldienst = NOI − Kapitaldienst ----
  const cashflow: ExportZeile[] = [z("6.1", th.cashflowZeile, k.cashflow, "betrag", { formel: { art: "differenz", von: "4.3", minus: ["5.3"] }, herleitung: fuelle(ts.differenz, { von: "4.3", minus: "5.3" }), grund: [k.noi === null ? th.noiRef : "", kdBekannt ? "" : kdGrund].filter(Boolean).join(", ") })];

  // ---- 7 Wert und Kennzahlen ----
  const vw = summeOderUnbekannt(k.verkehrswert, l.verkehrswert);
  const rest = vollstaendig(l.restschuld) ? k.restschuld : null;
  const ek = vw !== null && vollstaendig(l.verkehrswert) && rest !== null ? vw.minus(rest) : null;
  const anschaffung = g.kaufpreis !== null && g.kaufnebenkosten !== null ? g.kaufpreis.plus(g.kaufnebenkosten) : null;
  const restGrund = fuelle(ts.bestand.lRestschuld, { anzahl: l.restschuld.fehlend });
  const vwGrund = fuelle(ts.bestand.lVerkehrswert, { anzahl: l.verkehrswert.fehlend });
  const werte: ExportZeile[] = [
    z("7.1", th.verkehrswert, vw, "betrag", { herleitung: l.verkehrswert.bis ? fuelle(th.hVerkehrswert, { datum: f.datum(l.verkehrswert.bis) }) : "", grund: vwGrund }),
    z("7.2", th.restschuld, rest, "betrag", { herleitung: th.hRestschuld, grund: restGrund }),
    z("7.3", th.eigenkapital, ek, "betrag", { formel: { art: "differenz", von: "7.1", minus: ["7.2"] }, herleitung: fuelle(ts.differenz, { von: "7.1", minus: "7.2" }), grund: [vw === null ? vwGrund : "", rest === null ? restGrund : ""].filter(Boolean).join(", ") }),
    z("7.4", th.ltv, k.ltv, "prozent", { prozent: true, formel: { art: "quotient", zaehler: "7.2", nenner: "7.1" }, herleitung: fuelle(ts.quotient, { zaehler: "7.2", nenner: "7.1" }), grund: [vw === null ? vwGrund : "", rest === null ? restGrund : ""].filter(Boolean).join(", ") }),
    z("7.5", th.dscr, k.dscr, "faktor", { formel: { art: "quotient", zaehler: "2.7", nenner: "5.3" }, herleitung: fuelle(ts.quotient, { zaehler: "2.7", nenner: "5.3" }), grund: [kdBekannt ? "" : kdGrund, mieteBekannt ? "" : mieteGrund].filter(Boolean).join(", ") }),
    z("7.6", th.kaufpreis, g.kaufpreis, "betrag", { grund: fuelle(ts.bestand.lKaufpreis, { anzahl: 1 }) }),
    z("7.7", th.kaufnebenkosten, g.kaufnebenkosten, "betrag", { grund: th.kaufnebenkosten }),
    z("7.8", th.anschaffung, anschaffung, "betrag", { formel: { art: "summe", teile: ["7.6", "7.7"] }, herleitung: fuelle(ts.summeFormel, { a: "7.6", b: "7.7" }), grund: [g.kaufpreis === null ? th.kaufpreis : "", g.kaufnebenkosten === null ? th.kaufnebenkosten : ""].filter(Boolean).join(", ") }),
    z("7.9", th.niy, k.niy, "prozent", { prozent: true, stellen: 2, formel: { art: "quotient", zaehler: "4.3", nenner: "7.8" }, herleitung: fuelle(ts.quotient, { zaehler: "4.3", nenner: "7.8" }), grund: [k.noi === null ? th.noiRef : "", anschaffung === null ? th.anschaffung.replace("= ", "") : ""].filter(Boolean).join(", ") }),
  ];
  // Verweise/Zeilen ohne eigene Rechnung nicht fett
  for (const r of [...werte.slice(0, 2), werte[5], werte[6]]) r.berechnet = false;

  m.abschnitte = [
    { id: "flaechen", nr: "1", titel: th.flaechen, zeilen: flaechen },
    { id: "mieten", nr: "2", titel: th.mieten, zeilen: mieten },
    { id: "kosten", nr: "3", titel: th.kosten, zeilen: kosten },
    { id: "noi", nr: "4", titel: th.noi, zeilen: noi },
    { id: "kapitaldienst", nr: "5", titel: th.kapitaldienst, zeilen: kd },
    { id: "cashflow", nr: "6", titel: th.cashflow, zeilen: cashflow },
    { id: "werte", nr: "7", titel: th.wert7, zeilen: werte },
  ];
  m.aufEinenBlick = [
    { bezeichnung: th.sollJahr.replace("= ", ""), ref: "2.5" },
    { bezeichnung: th.noiZeile.replace("= ", ""), ref: "4.3" },
    { bezeichnung: th.cashflowZeile.replace("= ", ""), ref: "6.1" },
    { bezeichnung: "LTV", ref: "7.4", zusatz: ts.bestand.blickLtvZusatz },
  ];
  if (g.verlauf.length > 1) {
    m.diagramme = [
      {
        titel: th.diagramm,
        einheit: "€",
        art: "linie",
        x: g.verlauf.map((p) => f.datum(p.stichtag)),
        reihen: [
          { name: th.reiheSoll, werte: g.verlauf.map((p) => p.sollJahr?.toString() ?? null) },
          { name: th.reiheIst, werte: g.verlauf.map((p) => p.istJahr?.toString() ?? null) },
        ],
      },
    ];
  }
  const luecken = [
    vollstaendig(l.verkehrswert) ? "" : vwGrund,
    vollstaendig(l.restschuld) ? "" : restGrund,
    kdBekannt ? "" : kdGrund,
    kostenBekannt ? "" : kostenGrund,
    mieteBekannt ? "" : mieteGrund,
    g.kaufpreis === null ? th.kaufpreis : "",
    g.kaufnebenkosten === null ? th.kaufnebenkosten : "",
  ].filter(Boolean);
  m.hinweise = [
    ...(luecken.length ? [{ text: fuelle(ts.bestand.nLuecken, { liste: luecken.join(", ") }), luecke: true }] : []),
    ...(g.verlauf.length ? [{ text: fuelle(th.nVerlauf, { anzahl: g.verlauf.length, von: f.datum(g.verlauf[0].stichtag), bis: f.datum(g.verlauf.at(-1)!.stichtag) }) }] : []),
    ...(NUTZUNGSARTEN.some((a) => !inFlaeche(a) && k.nachArt[a].einheiten > 0) ? [{ text: ts.mieterliste.nStellplatz }] : []),
  ];
  m.quellen = [th.quellen];
  return mitAbkuerzungen(m, t);
}
