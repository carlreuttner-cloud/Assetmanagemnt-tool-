import { istProzentKennzahl } from "@/lib/kredit";
import "server-only";
import { ladeNotizFristen } from "./notizen";
import { ladeVersicherungen, versicherungsFristen } from "./versicherungen";
import { bereichsSicht } from "@/lib/auth/auswahl";
import type { Kontext } from "@/lib/auth/kontext";
import { ansichtStichtag } from "@/lib/stand";
import { darf } from "@/lib/auth/rechte";
import { isoDatum } from "@/lib/datum";
import { dezimal, formatProzent } from "@/lib/geld";
import { naechsteMieterhoehung, RUECKSTAND_MONATSMIETEN, type FristEingabe } from "@/lib/fristen";
import { brauchtHistorie, kappungsgrenze, kappungText } from "@/lib/kappungsgrenze";
import { wirksamAb } from "@/lib/serienbrief";
import { historieFuer, ladeMiethistorie } from "./miethistorie";
import { ladeMietaenderungen, mvIdsMitEntscheidung } from "./mietaenderungen";
import { laufendeMinderung, ohneMinderung, vertraglicheMiete, wirksameLetzteErhoehung, type Mietaenderung } from "@/lib/mietaenderung";
import { entwicklungText, ladeEntwicklungen } from "./rueckstaende";
import { monatsmieteBasis } from "@/lib/rueckstand";
import { fuelle, texte, type Texte } from "@/i18n";
import { anpassungsTermin } from "@/lib/zinsanpassung";
import { formatierer, type Formatierer } from "@/lib/format";
import { erlaubt } from "./portfolio";
import { ladeKapitalabrufe } from "./kapitalabruf";
import { SONDERTILGUNG_FELDER, sondertilgungAusDb } from "./sondertilgung";
import { indexAnpassung } from "@/lib/indexmiete";
import { INDEX_FELDER, indexRegelAus, ladeIndexwerte } from "./indexmieten";
import { laufendesJahr, sondertilgung, sondertilgungRegel } from "@/lib/sondertilgung";

/** Laufendes Sondertilgungsjahr mit offenem Betrag für den Kalender. */
function sondertilgungFrist(k: Parameters<typeof sondertilgungAusDb>[0], stichtag: string, t: Texte, f: Formatierer) {
  const eingabe = sondertilgungAusDb(k);
  const erg = sondertilgung(eingabe, stichtag);
  if (erg.art === "unbekannt") return erg.grund === "recht" ? ("unbekannt" as const) : null;
  const j = laufendesJahr(erg);
  if (!j || !j.offen.greaterThan(0)) return null;
  return { bis: j.bis, offen: f.betragGanz(j.offen), regel: sondertilgungRegel(eingabe, t.sondertilgung, f), uebertragbar: eingabe.uebertragbar };
}

/** Nächster Zinsanpassungstermin eines variablen Kredits für den Kalender (null bei Festzins). */
function zinsanpassungFrist(
  k: { zinsArt: "FEST" | "VARIABEL"; referenzzins: string | null; marge: { toFixed(): string } | null; zinsanpassungMonate: number | null; zinsanpassungAb: Date | null; auszahlungsdatum: Date | null; laufzeitBis: Date | null },
  stichtag: string,
  t: Texte,
  f: Formatierer,
) {
  if (k.zinsArt !== "VARIABEL") return null;
  if (k.laufzeitBis && isoDatum(k.laufzeitBis) < stichtag) return null;
  const tz = t.zinsanpassungen;
  const { termin, fehlt } = anpassungsTermin(
    { zinsArt: k.zinsArt, referenzzins: k.referenzzins, zinsanpassungMonate: k.zinsanpassungMonate, zinsanpassungAb: isoDatum(k.zinsanpassungAb), auszahlungsdatum: isoDatum(k.auszahlungsdatum), laufzeitBis: isoDatum(k.laufzeitBis) },
    stichtag,
  );
  if (!termin) return fehlt.length ? { fehlt: fehlt.map((x) => tz.fehlt[x]).join(", ") } : null;
  return {
    naechste: termin.naechste,
    referenz: k.referenzzins ?? t.allgemein.unbekannt,
    marge: k.marge ? f.prozent(dezimal(k.marge), 2) : t.allgemein.unbekannt,
    monate: termin.monate,
    herkunft: `${tz.intervallHerkunft[termin.intervallHerkunft]}, ${fuelle(tz.terminHerkunft[termin.terminHerkunft], { datum: f.datum(termin.basis) })}`,
  };
}

/** Grundlage des Fristen-Kalenders in der gewählten Ansicht; Kredite und Mieter nur mit Leserecht. */
export async function ladeFristEingabe(kontext: Kontext): Promise<FristEingabe & { gesellschaften: Array<{ id: string; name: string }> }> {
  const sicht = await bereichsSicht(kontext);
  const t = texte(kontext.mandant.sprache);
  const f = formatierer(kontext.mandant);
  const stichtag = ansichtStichtag(kontext);
  const mitKrediten = darf(kontext.rechte, "gesellschaften");
  const mitMietern = darf(kontext.rechte, "mieter");
  const mitHaeusern = darf(kontext.rechte, "haeuser");
  const [gesellschaften, kredite, mvs, abrufe, ausweise, indexwerte] = await Promise.all([
    kontext.db.gesellschaft.findMany({ where: { id: erlaubt(sicht.gesellschaftIds) }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    mitKrediten
      ? kontext.db.kredit.findMany({
          where: { gesellschaftId: erlaubt(sicht.gesellschaftIds) },
          select: {
            id: true,
            bezeichnung: true,
            zinsArt: true,
            referenzzins: true,
            marge: true,
            zinsanpassungMonate: true,
            zinsanpassungAb: true,
            gesellschaft: { select: { id: true, name: true } },
            zinssicherungen: { select: { art: true, satz: true, ende: true } },
            covenants: { select: { kennzahl: true, vergleich: true, schwellenwert: true, ersterTest: true, testIntervallMonate: true } },
            ...SONDERTILGUNG_FELDER,
          },
        })
      : [],
    mitMietern
      ? kontext.db.mietverhaeltnis.findMany({
          where: { einheit: { hausId: erlaubt(sicht.hausIds) } },
          select: {
            id: true,
            ende: true,
            ...INDEX_FELDER,
            rueckstand: true,
            rueckstandStichtag: true,
            istMiete: true,
            mieter: { select: { name: true } },
            einheit: { select: { id: true, bezeichnung: true, art: true, haus: { select: { bezeichnung: true, gesellschaftId: true } } } },
          },
        })
      : [],
    mitKrediten ? ladeKapitalabrufe(kontext) : [],
    mitHaeusern
      ? kontext.db.haus.findMany({
          where: { id: erlaubt(sicht.hausIds), energieausweise: { some: { gueltigBis: { not: null } } } },
          select: {
            id: true,
            bezeichnung: true,
            gesellschaft: { select: { id: true, name: true } },
            energieausweise: { where: { gueltigBis: { not: null } }, orderBy: { gueltigBis: "desc" }, take: 1, select: { gueltigBis: true, art: true, energieklasse: true } },
          },
        })
      : [],
    mitMietern ? ladeIndexwerte(kontext) : [],
  ]);
  const ti = t.indexmieten;
  const tma = t.mietaenderungen;
  /** Eingaben für die Kappungsgrenze; beendete Verträge zeigt der Kalender nicht (sammleFristen überspringt sie). */
  const basisMit = (m: (typeof mvs)[number], letzteMieterhoehung: string | null) => {
    if (m.indexmiete || (m.ende && isoDatum(m.ende)! < stichtag)) return null;
    const beginn = isoDatum(m.beginn);
    const erh = naechsteMieterhoehung({ einheitArt: m.einheit.art, beginn, letzteMieterhoehung });
    if (erh.art !== "moeglich") return null;
    return { beginn, letzteMieterhoehung, wirksamAb: wirksamAb(erh.wirksamAb, stichtag) };
  };
  // Die Mieterlisten-Historie (oft zehntausende Zeilen) nur für Verträge laden, bei denen sie gebraucht wird:
  // Kappungsgrenze mit Erhöhung im Drei-Jahres-Zeitraum und Verträge mit gespeicherter Entscheidung zu Mietänderungen.
  const mitEntscheidung = mitMietern ? await mvIdsMitEntscheidung(kontext) : new Set<string>();
  const brauchen = mvs.filter((m) => {
    if (mitEntscheidung.has(m.id)) return true;
    const b = basisMit(m, isoDatum(m.letzteMieterhoehung));
    return !!b && brauchtHistorie(b);
  });
  const historie = await ladeMiethistorie(kontext, [...new Set(brauchen.map((m) => m.einheit.id))]);
  // Mietänderungen (befristete Minderungen zählen nicht für die Frist, src/lib/mietaenderung.ts)
  const aenderungen: Map<string, Mietaenderung[]> = await ladeMietaenderungen(
    kontext,
    brauchen.map((m) => ({ id: m.id, einheitId: m.einheit.id, beginn: isoDatum(m.beginn), ende: isoDatum(m.ende), indexmiete: m.indexmiete })),
    historie,
  );
  const letzteJe = new Map(mvs.map((m) => [m.id, wirksameLetzteErhoehung(isoDatum(m.letzteMieterhoehung), isoDatum(m.beginn), aenderungen.get(m.id) ?? []).datum] as const));
  const kappungBasis = new Map(mvs.flatMap((m) => { const b = basisMit(m, letzteJe.get(m.id) ?? null); return b ? [[m.id, b] as const] : []; }));
  const kappung = (m: (typeof mvs)[number]) => {
    const b = kappungBasis.get(m.id);
    if (!b) return undefined;
    const liste = aenderungen.get(m.id) ?? [];
    // Grundlage ist die vertragliche Miete ohne Minderung, auch für die Mieterlisten-Werte im Zeitraum
    const aktuelleMiete = vertraglicheMiete(dezimal(m.sollMiete.toString()), liste, stichtag).miete;
    const k = kappungsgrenze({ aktuelleMiete, ...b, historie: ohneMinderung(historieFuer(historie.get(m.einheit.id), b.beginn), liste, t.kappung.ohneMinderung) });
    return kappungText(k, t.kappung, f);
  };
  const minderungText = (m: (typeof mvs)[number]) => {
    const x = laufendeMinderung(aenderungen.get(m.id) ?? [], stichtag);
    if (!x) return null;
    const text = x.abgelaufen ? fuelle(tma.minderungAbgelaufen, { bis: f.datum(x.bis) }) : x.bis ? fuelle(tma.minderungLaeuft, { bis: f.datum(x.bis) }) : tma.minderungLaeuftOffen;
    return `${text} (${fuelle(tma.vertraglich, { miete: f.betrag(x.vertraglicheMiete) })}), ${tma.keinKandidat}`;
  };
  // Rückstände gehören zu den Hausverwaltungsdetails (wie in der Übersicht).
  // Stichtags-Ansicht: Rückstände kennt die App nur mit ihrem letzten Stand, also nicht zum früheren Stichtag.
  const rueckstaende = kontext.rechte.hausverwaltungsdetails && !kontext.standZum
    ? mvs.flatMap((m) => {
        const rueck = dezimal(m.rueckstand.toString());
        const soll = dezimal(m.sollMiete.toString());
        // Monatsmieten wie in der Rückstandsliste: ÷ Ist-Miete, bei Ist 0 ÷ Soll-Miete
        const { miete, basis } = monatsmieteBasis(dezimal(m.istMiete.toString()), soll);
        if ((m.ende && isoDatum(m.ende)! < stichtag) || !miete || !rueck.greaterThan(miete.times(RUECKSTAND_MONATSMIETEN))) return [];
        return [
          {
            id: m.id,
            mieter: m.mieter.name,
            einheit: m.einheit.bezeichnung,
            haus: m.einheit.haus.bezeichnung,
            gesellschaftId: m.einheit.haus.gesellschaftId,
            stand: isoDatum(m.rueckstandStichtag) ?? stichtag,
            betrag: f.betrag(rueck),
            betragWert: rueck,
            monatsmieten: f.faktor(rueck.dividedBy(miete), 1) + (basis === "soll" ? ` ${t.rueckstaende.basisSollKurz}` : ""),
            sollMiete: soll,
            entwicklung: "",
          },
        ];
      })
    : [];
  // Entwicklung zum Vormonat (Mieterlisten) für die Warnung und die Anfrage an die Hausverwaltung
  if (rueckstaende.length) {
    const basis = mvs.filter((m) => rueckstaende.some((r) => r.id === m.id));
    const entw = await ladeEntwicklungen(
      kontext,
      basis.map((m) => ({
        id: m.id, einheitId: m.einheit.id, beginn: isoDatum(m.beginn)!, istMiete: dezimal(m.istMiete.toString()), sollMiete: dezimal(m.sollMiete.toString()),
        rueckstand: dezimal(m.rueckstand.toString()), rueckstandStichtag: isoDatum(m.rueckstandStichtag),
      })),
    );
    for (const r of rueckstaende) {
      const e = entw.get(r.id);
      const m = basis.find((x) => x.id === r.id);
      if (e && m) r.entwicklung = entwicklungText(e, isoDatum(m.beginn)!, t, f);
    }
  }
  // Versicherungen: Ablauf, letzter Kündigungstermin, Nachweise an die Bank (Ansicht „Versicherungen“)
  const versicherung = mitHaeusern ? versicherungsFristen(await ladeVersicherungen(kontext, { bereich: true, stichtag }), t, f) : {};
  return {
    ...versicherung,
    notizen: await ladeNotizFristen(kontext),
    rueckstaende,
    // In der Stichtags-Ansicht kann die mitgeladene Liste leer sein (Ausweis erst später ausgestellt).
    energieausweise: ausweise
      .filter((h) => h.energieausweise.length > 0)
      .map((h) => ({
      hausId: h.id,
      haus: h.bezeichnung,
      gesellschaftId: h.gesellschaft.id,
      gesellschaft: h.gesellschaft.name,
      gueltigBis: isoDatum(h.energieausweise[0].gueltigBis)!,
      art: t.energie.arten[h.energieausweise[0].art],
      klasse: h.energieausweise[0].energieklasse ?? t.energie.unbekannteKlasse,
    })),
    kapitalabrufe: abrufe
      .filter((a) => a.stand.offen.greaterThan(0))
      .map((a) => ({
        id: a.id,
        bezeichnung: a.bezeichnung,
        gesellschaftId: a.gesellschaftId,
        gesellschaft: a.gesellschaft,
        faelligAm: a.faelligAm,
        offen: f.betragGanz(a.stand.offen),
        betrag: f.betragGanz(a.stand.betrag),
        offeneGesellschafter: a.positionen.filter((p) => p.stand.offen.greaterThan(0)).length,
      })),
    gesellschaften,
    kredite: kredite.map((k) => ({
      id: k.id,
      bezeichnung: k.bezeichnung,
      gesellschaftId: k.gesellschaft.id,
      gesellschaft: k.gesellschaft.name,
      zinsArt: k.zinsArt,
      zinsbindungBis: isoDatum(k.zinsbindungBis),
      laufzeitBis: isoDatum(k.laufzeitBis),
      covenants: k.covenants.map((c) => ({
        kennzahl: c.kennzahl,
        bedingung:
          c.vergleich && c.schwellenwert !== null
            ? `${t.vergleiche[c.vergleich]} ${istProzentKennzahl(c.kennzahl) ? f.prozent(dezimal(c.schwellenwert), 1) : f.faktor(dezimal(c.schwellenwert))}`
            : "",
        ersterTest: isoDatum(c.ersterTest),
        intervallMonate: c.testIntervallMonate,
      })),
      sondertilgung: sondertilgungFrist(k, stichtag, t, f),
      zinsanpassung: zinsanpassungFrist(k, stichtag, t, f),
      sicherungen: k.zinssicherungen.map((s) => ({ art: s.art === "CAP" ? "Cap" : "Swap", satz: formatProzent(dezimal(s.satz), { sprache: kontext.mandant.sprache }), ende: isoDatum(s.ende) })),
    })),
    mietverhaeltnisse: mvs.map((m) => ({
      id: m.id,
      mieter: m.mieter.name,
      einheit: m.einheit.bezeichnung,
      einheitArt: m.einheit.art,
      haus: m.einheit.haus.bezeichnung,
      gesellschaftId: m.einheit.haus.gesellschaftId,
      beginn: isoDatum(m.beginn),
      ende: isoDatum(m.ende),
      letzteMieterhoehung: letzteJe.get(m.id) ?? null,
      kappung: kappung(m),
      minderung: minderungText(m),
      index: m.indexmiete
        ? (() => {
            const e = indexAnpassung(indexRegelAus(m, m.einheit.art), indexwerte, stichtag);
            return e.art === "unbekannt"
              ? { art: "unbekannt" as const, grund: e.luecken.map((l) => ti.luecken[l]).join(", ") }
              : { art: "berechnet" as const, schwelleErreicht: e.schwelleErreicht, fruehestens: e.fruehestens, wirksamAb: e.wirksamAb, neueMiete: `${f.betrag(e.neueMiete)} (${t.allgemein.jahr} ${f.jahresmiete(e.neueMiete)})`, aenderung: f.prozent(e.aenderungProzent, 2) };
          })()
        : null,
    })),
  };
}
