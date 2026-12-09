/**
 * Seiten-Export des Kreditblatts (/gesellschaften/kredite/[id], Art 2): Vertragsdaten → Zins →
 * Rate und Kapitaldienst → Restschuld je Jahr (belegt, Plan, Abweichung) → Kennzahlen, mit Diagramm
 * „Restschuld je Jahr“. Werte aus denselben Funktionen wie die Seite.
 */
import type { Texte } from "@/i18n";
import { fuelle } from "@/i18n/fuelle";
import type { IsoDatum } from "@/lib/datum";
import type { ExportAbschnitt, ExportModell, ExportWert, ExportZeile, Formel, SpaltenTyp } from "@/lib/export/modell";
import type { Formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import type { Kennzahlen } from "@/lib/kennzahlen";
import {
  gesicherterSatz,
  kapitaldienstJahr,
  referenzzinsAm,
  restschuldNachweis,
  saldenJahresvergleich,
  vertragsrate,
  zinssatz,
  zinsUntergrenze,
  type KreditDaten,
  type ReferenzWert,
} from "@/lib/kredit";
import { anteil, datum, mitAbkuerzungen, rahmen, text, wert, type ExportKopf } from "./rahmen";

export type KreditblattGrundlage = {
  kredit: KreditDaten;
  gesellschaft: string;
  bank: string | null;
  kreditnummer: string | null;
  referenzwerte: ReferenzWert[];
  stichtag: IsoDatum;
  /** wie Covenant-Prüfung der Seite (`covenantKennzahlen`) */
  werte: Kennzahlen;
};

const v = (x: ExportWert, typ: SpaltenTyp, extra: Partial<ExportWert> = {}): ExportWert => ({ ...x, typ, ...extra });

export function exportKreditblatt(g: KreditblattGrundlage, kopf: ExportKopf, t: Texte, f: Formatierer): ExportModell {
  const ts = t.export.seiten;
  const tb = ts.kreditblatt;
  const th = t.herleitung;
  const { kredit: k, stichtag, referenzwerte } = g;
  const m = rahmen(t, f, kopf, { blatt: k.bezeichnung, titel: fuelle(tb.titel, { name: k.bezeichnung }), wer: [g.gesellschaft, k.bezeichnung], bezeichnung: tb.posten });
  m.spalten = [{ id: "wert", titel: tb.wert, typ: "betrag", breite: 16 }];
  const kz = (nr: string, bezeichnung: string, w: ExportWert, herleitung = "", berechnet = false): ExportZeile => ({ nr, art: "kennzahl", bezeichnung, wert: w, herleitung, berechnet });

  // ---- 1 Vertragsdaten ----
  const rate = vertragsrate(k);
  const vertrag: ExportZeile[] = [
    kz("1.1", tb.gesellschaft, { w: g.gesellschaft, typ: "text" }),
    kz("1.2", tb.bank, g.bank ? { w: g.bank, typ: "text" } : v(text("–"), "text")),
    kz("1.3", tb.kreditnummer, g.kreditnummer ? { w: g.kreditnummer, typ: "text" } : v(text("–"), "text")),
    kz("1.4", tb.kreditart, { w: t.kreditarten[k.kreditart ?? "BANK"], typ: "text" }),
    kz("1.5", tb.ursprungsbetrag, wert(k.ursprungsbetrag, { typ: "betrag" })),
    kz("1.6", tb.auszahlung, v(datum(k.auszahlungsdatum), "datum")),
    kz("1.7", tb.laufzeit, v(datum(k.laufzeitBis), "datum")),
    kz("1.8", tb.zinsbindung, k.zinsArt === "FEST" ? v(datum(k.zinsbindungBis), "datum") : v(text(ts.kredite.variabel), "datum")),
    kz("1.9", tb.tilgungsart, { w: t.tilgungsarten[k.tilgungsart], typ: "text" }),
    kz("1.10", tb.zahlweise, { w: t.zahlweisen[k.zahlweise], typ: "text" }),
    kz("1.11", tb.anfTilgung, k.tilgungsart === "ENDFAELLIG" ? v(text("–"), "prozent") : anteil(k.anfaenglicheTilgung, { typ: "prozent", stellen: 2 })),
    kz("1.12", tb.rateVertrag, k.tilgungsart === "ENDFAELLIG" ? v(text("–"), "betrag") : wert(k.ratenbetrag, { typ: "betrag", stellen: 2 })),
    kz(
      "1.13",
      tb.rateBerechnet,
      k.tilgungsart === "ENDFAELLIG" ? v(text("–"), "betrag") : wert(rate.rate, { typ: "betrag", stellen: 2 }),
      k.tilgungsart === "ANNUITAET" ? t.kredite.rateFormelAnnuitaet : k.tilgungsart === "RATENTILGUNG" ? t.kredite.rateFormelRatentilgung : "",
    ),
  ];

  // ---- 2 Zins: Referenzzins (mindestens Floor) + Marge, Sicherungen gewichtet → Zinssatz ----
  const satz = zinssatz(k, referenzwerte, stichtag);
  const nachweis = restschuldNachweis(k, stichtag);
  const zins: ExportZeile[] = [kz("2.1", tb.zinsart, { w: t.zinsArten[k.zinsArt], typ: "text" })];
  let satzNr = "2.3";
  if (k.zinsArt === "FEST") {
    zins.push(kz("2.2", tb.sollzins, anteil(k.sollzins, { typ: "zins", stellen: 3 }), tb.hFest));
    zins.push(kz("2.3", tb.zinssatz, anteil(satz, { typ: "zins", stellen: 3, ...(satz !== null ? { formel: { art: "ref", ref: "2.2" } } : {}) }), "= 2.2", true));
  } else {
    const ref = k.referenzzins ? referenzzinsAm(referenzwerte, k.referenzzins, stichtag) : null;
    const floor = zinsUntergrenze(k);
    const basis = ref ? (ref.satz.greaterThan(floor) ? ref.satz : floor) : null;
    zins.push(kz("2.2", ref ? fuelle(tb.referenz, { referenz: ref.referenz, datum: f.datum(ref.stichtag) }) : fuelle(tb.referenz, { referenz: k.referenzzins ?? "–", datum: "–" }), anteil(ref?.satz ?? null, { typ: "zins", stellen: 3 }), ref ? tb.hReferenz : th.zinssatzUnbekannt));
    zins.push(kz("2.3", tb.floor, anteil(floor, { typ: "zins", stellen: 3 }), tb.hFloor));
    zins.push(kz("2.4", tb.referenzMitFloor, anteil(basis, { typ: "zins", stellen: 3, ...(basis !== null ? { formel: { art: "max", teile: ["2.2", "2.3"] } } : {}) }), fuelle(tb.hMax, { a: "2.2", b: "2.3" }), true));
    zins.push(kz("2.5", tb.marge, anteil(k.marge ?? dezimal(0), { typ: "zins", stellen: 3 })));
    const ungesichert = basis === null ? null : basis.plus(k.marge ?? 0);
    const gs = ref ? gesicherterSatz(k, ref.satz, stichtag, nachweis?.betrag ?? null) : null;
    const gesichert = !!gs && gs.teile.some((x) => x.sicherung);
    zins.push(kz("2.6", gesichert || (ref && !gs) ? tb.ungesichert : tb.zinssatz, anteil(ungesichert, { typ: "zins", stellen: 3, ...(ungesichert !== null ? { formel: { art: "summe", teile: ["2.4", "2.5"] } } : {}) }), fuelle(ts.summeFormel, { a: "2.4", b: "2.5" }), true));
    satzNr = "2.6";
    if (gs && gesichert) {
      // je Teil: Anteil, Satz und Beitrag (Anteil × Satz); Zinssatz = Summe der Beiträge
      let i = 7;
      const beitraege: string[] = [];
      for (const teil of gs.teile) {
        const name = teil.sicherung ? fuelle(tb.sicherung, { art: t.zinssicherungen.arten[teil.sicherung.art], satz: f.prozent(teil.sicherung.satz, 3), datum: f.datum(teil.sicherung.ende) }) : th.zinssatzOhneSicherung;
        const a = `2.${i}`;
        const s = `2.${i + 1}`;
        const b = `2.${i + 2}`;
        zins.push(kz(a, `${name}: ${t.kredite.anteil}`, wert(teil.anteil, { typ: "prozent", stellen: 1 }), fuelle(tb.hSicherung, { anteil: f.prozent(teil.anteil.times(100), 1), satz: f.prozent(teil.satz, 3) })));
        zins.push(kz(s, `${name}: ${tb.zinssatz.replace("= ", "")}`, anteil(teil.satz, { typ: "zins", stellen: 3 })));
        zins.push(kz(b, `= ${name}`, wert(teil.anteil.times(teil.satz).dividedBy(100), { typ: "zins", stellen: 3, formel: { art: "produkt", faktoren: [a, s] } }), `= ${a} × ${s}`, true));
        beitraege.push(b);
        i += 3;
      }
      satzNr = `2.${i}`;
      zins.push(kz(satzNr, tb.zinssatz, anteil(satz, { typ: "zins", stellen: 3, ...(satz !== null ? { formel: { art: "summe", teile: beitraege } } : {}) }), `${tb.hGesichert}: ${beitraege.join(" + ")}`, true));
    } else if (ref && !gs) {
      // Sicherung mit Nominal, aber Restschuld unbekannt: gesicherter Satz unbekannt
      satzNr = "2.7";
      zins.push(kz("2.7", tb.zinssatz, anteil(satz), th.zinssatzSicherungUnbekannt, true));
    }
  }

  // ---- 3 Rate und Kapitaldienst ----
  const kd = kapitaldienstJahr(k, referenzwerte, stichtag);
  const kdHerleitung = !kd
    ? fuelle(ts.unbekanntWeil, { grund: th.kapitaldienstUnbekannt })
    : kd.quelle === "buchungen"
      ? fuelle(th.kapitaldienstBuchungen, { von: f.datum(kd.von ?? null), bis: f.datum(kd.bis ?? null) })
      : fuelle(th.kapitaldienstSchaetzung, { saldo: f.betrag(kd.saldo ?? null), satz: f.prozent(kd.zinssatz ?? null, 3) });
  const kapitaldienst: ExportZeile[] = [
    kz("3.1", tb.zinsen, wert(kd?.zins ?? null, { typ: "betrag" }), kdHerleitung),
    kz("3.2", tb.tilgung, wert(kd?.tilgung ?? null, { typ: "betrag" }), kdHerleitung),
    kz("3.3", tb.kd, wert(kd?.summe ?? null, { typ: "betrag", ...(kd ? { formel: { art: "summe", teile: ["3.1", "3.2"] } as Formel } : {}) }), fuelle(ts.summeFormel, { a: "3.1", b: "3.2" }), true),
  ];

  // ---- 4 Restschuld je Jahr (wie Tabelle der Seite: jüngster Saldo je Jahr, Entwurf gekennzeichnet) ----
  const darlehen = saldenJahresvergleich(k, "DARLEHEN");
  const jahre = darlehen.jahre;
  const jahrZeilen: ExportZeile[] = jahre.map((j, i) => {
    const nr = `4.${i + 1}`;
    const vorjahr = i > 0 && jahre[i - 1].jahr === j.jahr - 1 ? `4.${i}` : null;
    const quelle = j.saldo.herkunft === "buchung" ? t.kredite.saldoHerkunftBuchung : t.saldoQuellen[j.saldo.quelle];
    return {
      nr,
      art: "detail",
      bezeichnung: String(j.jahr),
      werte: {
        stichtag: datum(j.saldo.stichtag),
        betrag: wert(j.saldo.betrag),
        // wie die Seite: ohne Vorjahr bzw. ohne Plan „–“ (kein Vergleich möglich, keine Lücke)
        veraenderung: j.veraenderung !== null && vorjahr ? wert(j.veraenderung, { formel: { art: "differenz", von: "@betrag", minus: [`${vorjahr}@betrag`] } }) : text("–"),
        plan: j.plan !== null ? wert(j.plan) : text("–"),
        abweichung: j.plan !== null ? wert(j.saldo.betrag.minus(j.plan), { formel: { art: "differenz", von: "@betrag", minus: ["@plan"] } }) : text("–"),
        quelle: { w: j.saldo.status === "ENTWURF" ? `${quelle} · ${tb.entwurf}` : quelle },
      },
      herleitung: [j.saldo.quelleText ?? "", j.saldo.status === "ENTWURF" ? tb.entwurf : "", j.plan !== null ? tb.hPlanAbw : ""].filter(Boolean).join(" · "),
    };
  });

  // ---- 5 Kennzahlen wie Covenant-Prüfung der Seite ----
  const w = g.werte;
  const ltvGrund = [!w.luecken.restschuld.fehlend ? "" : ts.kredite.hRestLuecke.replace("{anzahl}", String(w.luecken.restschuld.fehlend)), !w.luecken.verkehrswert.fehlend ? "" : fuelle(ts.kredite.hVerkehrswertLuecke, { fehlend: w.luecken.verkehrswert.fehlend, anzahl: w.haeuser })].filter(Boolean).join(", ");
  const dscrGrund = [!w.luecken.kapitaldienst.fehlend ? "" : fuelle(ts.kredite.hKdLuecke, { anzahl: w.luecken.kapitaldienst.fehlend }), !w.luecken.miete.fehlend ? "" : fuelle(ts.kredite.hMieteLuecke, { fehlend: w.luecken.miete.fehlend })].filter(Boolean).join(", ");
  const kennzahlen: ExportZeile[] = [
    kz("5.1", tb.restBelegt, wert(nachweis?.betrag ?? null, { typ: "betrag" }), nachweis ? (nachweis.herkunft === "nichtAusgezahlt" ? th.restschuldNichtAusgezahlt : fuelle(th.restschuldSaldo, { datum: f.datum(nachweis.stichtag) })) : fuelle(ts.unbekanntWeil, { grund: th.restschuldUnbekannt })),
    kz("5.2", tb.restAlle, wert(w.luecken.restschuld.bekannt === 0 && w.luecken.restschuld.fehlend > 0 ? null : w.restschuld, { typ: "betrag" }), tb.hKovenant),
    kz("5.3", tb.verkehrswert, wert(w.luecken.verkehrswert.bekannt === 0 && w.luecken.verkehrswert.fehlend > 0 ? null : w.verkehrswert, { typ: "betrag" }), tb.hKovenant),
    kz("5.4", tb.ltv, anteil(w.ltv, { typ: "prozent", ...(w.ltv !== null ? { formel: { art: "quotient", zaehler: "5.2", nenner: "5.3" } } : {}) }), w.ltv !== null ? fuelle(ts.quotient, { zaehler: "5.2", nenner: "5.3" }) : fuelle(ts.unbekanntWeil, { grund: ltvGrund }), true),
    kz("5.5", tb.jnkm, wert(w.luecken.miete.bekannt === 0 && w.luecken.miete.fehlend > 0 ? null : w.istJahr, { typ: "betrag" }), tb.hKovenant),
    kz("5.6", tb.kdAlle, wert(w.kapitaldienstJahr, { typ: "betrag" }), tb.hKovenant),
    kz("5.7", tb.dscr, wert(w.dscr, { typ: "faktor", ...(w.dscr !== null ? { formel: { art: "quotient", zaehler: "5.5", nenner: "5.6" } } : {}) }), w.dscr !== null ? fuelle(ts.quotient, { zaehler: "5.5", nenner: "5.6" }) : fuelle(ts.unbekanntWeil, { grund: dscrGrund }), true),
  ];

  const abschnitte: ExportAbschnitt[] = [
    { id: "vertrag", nr: "1", titel: tb.vertrag, zeilen: vertrag },
    { id: "zins", nr: "2", titel: tb.zins, zeilen: zins },
    { id: "kapitaldienst", nr: "3", titel: tb.kapitaldienst, zeilen: kapitaldienst },
  ];
  if (jahrZeilen.length) {
    abschnitte.push({
      id: "restschuld",
      nr: "4",
      titel: tb.restschuld,
      bezeichnung: tb.jahr,
      spalten: [
        { id: "stichtag", titel: tb.stichtag, typ: "datum", breite: 11 },
        { id: "betrag", titel: tb.betrag, typ: "betrag" },
        { id: "veraenderung", titel: tb.veraenderung, typ: "betrag" },
        { id: "plan", titel: tb.plan, typ: "betrag" },
        { id: "abweichung", titel: tb.abweichung, typ: "betrag" },
        { id: "quelle", titel: tb.quelle, typ: "text", breite: 24 },
      ],
      zeilen: jahrZeilen,
    });
  }
  abschnitte.push({ id: "kennzahlen", nr: jahrZeilen.length ? "5" : "4", titel: tb.kennzahlen, zeilen: jahrZeilen.length ? kennzahlen : kennzahlen.map((z) => ({ ...z, nr: z.nr!.replace(/^5\./, "4."), herleitung: z.herleitung?.replace(/5\.(\d)/g, "4.$1"), wert: z.wert && umnummern(z.wert) })) });
  m.abschnitte = abschnitte;

  const kn = jahrZeilen.length ? "5" : "4";
  m.aufEinenBlick = [
    { bezeichnung: tb.restBelegt, ref: `${kn}.1`, zusatz: nachweis && nachweis.herkunft !== "nichtAusgezahlt" ? f.datum(nachweis.stichtag) : undefined },
    { bezeichnung: tb.zinssatz.replace("= ", ""), ref: satzNr },
    { bezeichnung: tb.kd.replace("= ", ""), ref: "3.3" },
    { bezeichnung: "LTV", ref: `${kn}.4`, zusatz: ts.kredite.blickLtvZusatz },
  ];

  if (jahre.length) {
    m.diagramme = [
      {
        titel: tb.diagramm,
        einheit: "€",
        art: "saeulen",
        x: jahre.map((j) => String(j.jahr)),
        reihen: [
          { name: t.kredite.saldenDiagrammBeleg, werte: jahre.map((j) => (j.saldo.status === "BELEGT" ? j.saldo.betrag.toString() : null)) },
          ...(jahre.some((j) => j.saldo.status === "ENTWURF") ? [{ name: t.kredite.saldenDiagrammEntwurf, werte: jahre.map((j) => (j.saldo.status === "ENTWURF" ? j.saldo.betrag.toString() : null)) }] : []),
          ...(jahre.some((j) => j.plan !== null) ? [{ name: t.kredite.saldenDiagrammPlan, werte: jahre.map((j) => j.plan?.toString() ?? null), art: "linie" as const, gestrichelt: true }] : []),
        ],
      },
    ];
  }
  const entwurfJahre = jahre.filter((j) => j.saldo.status === "ENTWURF").map((j) => String(j.jahr));
  m.hinweise = [
    ...(nachweis ? [] : [{ text: fuelle(ts.kredite.nOhneBeleg, { liste: k.bezeichnung }), luecke: true }]),
    ...(kd ? [] : [{ text: fuelle(ts.kredite.nKdUnbekannt, { liste: k.bezeichnung }), luecke: true }]),
    ...(entwurfJahre.length ? [{ text: fuelle(tb.nEntwurf, { liste: entwurfJahre.join(", ") }) }] : []),
    ...(darlehen.unklar.length ? [{ text: fuelle(tb.nUnklar, { anzahl: darlehen.unklar.length }) }] : []),
  ];
  m.quellen = [tb.quellen];
  return mitAbkuerzungen(m, t);
}

/** Formeln der Kennzahlen auf Abschnitt 4 umnummern (wenn es keine Jahrestabelle gibt). */
function umnummern(w: ExportWert): ExportWert {
  if (!w.formel || w.formel.art !== "quotient") return w;
  const r = (x: string) => x.replace(/^5\./, "4.");
  return { ...w, formel: { art: "quotient", zaehler: r(w.formel.zaehler), nenner: r(w.formel.nenner) } };
}
