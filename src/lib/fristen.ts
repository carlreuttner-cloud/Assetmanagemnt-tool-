/**
 * Fristen-Kalender: Zinsbindungsenden, Kreditlaufzeiten, Enden von Zinssicherungen, Mietvertragsenden und mögliche
 * Mieterhöhungen. Reine Funktionen ohne Datenbank.
 *
 * Mieterhöhung (nur Wohnraum, Vergleichsmiete nach § 558 BGB): Das Erhöhungsverlangen ist
 * frühestens 12 Monate nach Mietbeginn bzw. nach Wirksamwerden der letzten Erhöhung möglich,
 * wirksam wird die Erhöhung frühestens 15 Monate danach. Staffel- und Indexmieten sowie
 * Gewerbemieten folgen dem Vertrag; diese Regeln sind nicht erfasst und werden als Lücke gezeigt.
 */
import { testTermine } from "./covenant-nachweis";
import { plusMonate, type IsoDatum } from "./datum";
import { DRINGEND_MONATE, refinanzierungsEreignis, vorbereitungAb } from "./refinanzierung";
import type { Nutzungsart } from "./nutzungsart";
import type { Decimal } from "./geld";

/** Reihenfolge = Wichtigkeit: erst Finanzierung, dann Mietverträge, zuletzt Gebäude. */
export const FRIST_ARTEN = [
  "zinsbindung",
  "zinsanpassung",
  "kreditende",
  "sicherungsende",
  "covenanttest",
  "sondertilgung",
  "refinanzierung",
  "kapitalabruf",
  "mietrueckstand",
  "mietende",
  "mieterhoehung",
  "indexanpassung",
  "versicherung",
  "energieausweis",
  "notiz",
] as const;

/** Gruppen für die Anzeige (Kacheln, Filter) in der Reihenfolge der Wichtigkeit. */
export const FRIST_GRUPPEN = {
  finanzierung: ["zinsbindung", "zinsanpassung", "kreditende", "sicherungsende", "covenanttest", "sondertilgung", "refinanzierung", "kapitalabruf"],
  mietvertraege: ["mietrueckstand", "mietende", "mieterhoehung", "indexanpassung"],
  gebaeude: ["versicherung", "energieausweis"],
  notizen: ["notiz"],
} as const satisfies Record<string, readonly FristArt[]>;

/** Rückstand ab diesem Vielfachen der Monatsmiete ist eine eigene Frist/Warnung (§ 543 Abs. 2 Nr. 3 BGB). */
export const RUECKSTAND_MONATSMIETEN = 2;

/** Sortierung nach Wichtigkeit der Art, dann Datum, dann Titel. */
export function nachWichtigkeit<T extends { art: FristArt; datum: IsoDatum; titel: string }>(liste: T[]): T[] {
  const rang = (a: FristArt) => FRIST_ARTEN.indexOf(a);
  return [...liste].sort((a, b) => rang(a.art) - rang(b.art) || (a.datum === b.datum ? a.titel.localeCompare(b.titel) : a.datum < b.datum ? -1 : 1));
}

/** Ohne Zeitraumgrenze werden Covenant-Tests so weit im Voraus gezeigt. */
export const COVENANT_VORLAUF_MONATE = 24;
export type FristArt = (typeof FRIST_ARTEN)[number];

export type Frist = {
  art: FristArt;
  datum: IsoDatum;
  /** Objekt, z. B. Kredit- oder Einheitsbezeichnung */
  titel: string;
  unter: string;
  href: string;
  gesellschaftId: string;
  /** Kurze Herleitung des Datums (Quelle und Regel) */
  grundlage: string;
  /** Mieterhöhung während einer befristeten Minderung: Hinweis „Minderung läuft bis …“; zählt nicht als normaler Kandidat */
  minderung?: string;
  /** Das Datum ist selbst ein Ausgangswert (z. B. Zinsbindung bis): Feld für den Bearbeiten-Modus */
  quelle?: { tabelle: "Kredit" | "Mietverhaeltnis"; id: string; feld: "zinsbindungBis" | "laufzeitBis" | "ende" };
};

export type FristLuecke = { art: FristArt; titel: string; unter: string; href: string; grund: string };

export type MieterhoehungErgebnis =
  | { art: "moeglich"; verlangenAb: IsoDatum; wirksamAb: IsoDatum; basis: "letzteErhoehung" | "mietbeginn"; basisDatum: IsoDatum }
  | { art: "unbekannt"; grund: "gewerbe" | "stellplatz" };

/** Frühestes Erhöhungsverlangen und Wirksamwerden nach § 558 BGB (nur Wohnraum). */
export function naechsteMieterhoehung(mv: { einheitArt: Nutzungsart; beginn: IsoDatum; letzteMieterhoehung: IsoDatum | null }): MieterhoehungErgebnis {
  if (mv.einheitArt !== "WOHNUNG") return { art: "unbekannt", grund: mv.einheitArt === "STELLPLATZ" ? "stellplatz" : "gewerbe" };
  const basis = mv.letzteMieterhoehung && mv.letzteMieterhoehung > mv.beginn ? "letzteErhoehung" : "mietbeginn";
  const basisDatum = basis === "letzteErhoehung" ? mv.letzteMieterhoehung! : mv.beginn;
  return { art: "moeglich", verlangenAb: plusMonate(basisDatum, 12), wirksamAb: plusMonate(basisDatum, 15), basis, basisDatum };
}

export type FristTexte = {
  grundZinsbindung: string;
  grundKreditende: string;
  /** mit {art} und {satz} */
  grundSicherungsende?: string;
  /** mit {referenz}, {marge}, {monate}, {herkunft} */
  grundZinsanpassung?: string;
  /** mit {fehlt} */
  zinsanpassungOhneTermin?: string;
  grundMietende: string;
  grundMieterhoehung: string;
  /** mit {aenderung}, {neu}, {wirksam} */
  grundIndexanpassung?: string;
  /** mit {kennzahl}, {vergleich}, {schwelle}, {monate}, {erster} */
  grundCovenanttest?: string;
  /** mit {kennzahl} */
  covenantOhneTermin?: string;
  /** mit {ereignis}, {datum}, {monate}, {dringend} */
  grundRefinanzierung?: string;
  ereignisse?: { zinsbindung: string; kreditende: string };
  /** mit {bezeichnung}, {offen}, {betrag}, {anzahl} */
  grundKapitalabruf?: string;
  /** mit {art}, {klasse} */
  grundEnergieausweis?: string;
  /** Versicherung: je Terminart, mit {versicherer}, {datum}, {frist} */
  grundVersicherung?: { ablauf: string; kuendigung: string; verpasst: string; ohneNachfolger: string; nachweis: string; nachweisFaellig: string };
  /** mit {fehlt} */
  versicherungOhneTermin?: string;
  /** mit {autor}, {text} */
  grundNotiz?: string;
  /** mit {betrag}, {monatsmieten}, {stand} */
  grundMietrueckstand?: string;
  /** mit {offen}, {datum}, {regel}, {verfall} */
  grundSondertilgung?: string;
  sondertilgungVerfall?: string;
  sondertilgungUebertrag?: string;
  sondertilgungOhneRecht?: string;
  basisLetzte: string;
  basisBeginn: string;
  gewerbe: string;
  /** Stellplätze: Erhöhung nach Vertrag; fehlt der Text, gilt der Gewerbetext */
  stellplatz?: string;
};

export type FristEingabe = {
  kredite: Array<{ id: string; bezeichnung: string; gesellschaftId: string; gesellschaft: string; zinsArt: "FEST" | "VARIABEL"; zinsbindungBis: IsoDatum | null; laufzeitBis: IsoDatum | null; sicherungen?: Array<{ art: string; satz: string; ende: IsoDatum }>; covenants?: Array<{ kennzahl: string; bedingung: string; ersterTest: IsoDatum | null; intervallMonate: number | null }>;
    /** laufendes Sondertilgungsjahr mit offenem Betrag; "unbekannt", wenn das Recht nicht erfasst ist */
    sondertilgung?: { bis: IsoDatum; offen: string; regel: string; uebertragbar: boolean } | "unbekannt" | null;
    /** nächster Zinsanpassungstermin variabler Kredite (Texte schon formatiert); `fehlt` = nicht berechenbar */
    zinsanpassung?: { naechste: IsoDatum; referenz: string; marge: string; monate: number; herkunft: string } | { fehlt: string } | null;
  }>;
  /** Kapitalabrufe mit offenem Betrag (Beträge schon formatiert) */
  kapitalabrufe?: Array<{ id: string; bezeichnung: string; gesellschaftId: string; gesellschaft: string; faelligAm: IsoDatum; offen: string; betrag: string; offeneGesellschafter: number }>;
  /** maßgeblicher Energieausweis je Haus mit Gültigkeitsende */
  /** Notizen mit Fälligkeit (nur die für den Benutzer sichtbaren) */
  notizen?: Array<{ id: string; text: string; objekt: string; href: string; gesellschaftId: string; gesellschaft: string; faelligAm: IsoDatum; autor: string }>;
  /** Versicherungstermine (Ablauf, letzter Kündigungstermin, Nachweis an Bank), Texte schon formatiert */
  versicherungen?: Array<{ art: "ablauf" | "kuendigung" | "verpasst" | "ohneNachfolger" | "nachweis" | "nachweisFaellig"; datum: IsoDatum; titel: string; gesellschaftId: string; gesellschaft: string; href: string; werte: Record<string, string> }>;
  /** Policen ohne berechenbaren Termin (Ablauf oder Kündigungsfrist fehlt) */
  versicherungsluecken?: Array<{ titel: string; gesellschaft: string; href: string; fehlt: string }>;
  energieausweise?: Array<{ hausId: string; haus: string; gesellschaftId: string; gesellschaft: string; gueltigBis: IsoDatum; art: string; klasse: string }>;
  /** Mietrückstände über RUECKSTAND_MONATSMIETEN Monatsmieten (nur mit Recht auf Hausverwaltungsdetails) */
  rueckstaende?: Array<{ id: string; mieter: string; einheit: string; haus: string; gesellschaftId: string; stand: IsoDatum; betrag: string; betragWert: Decimal; monatsmieten: string; /** Entwicklung zum Vormonat als Satz */ entwicklung?: string }>;
  mietverhaeltnisse: Array<{
    id: string;
    mieter: string;
    einheit: string;
    einheitArt: Nutzungsart;
    haus: string;
    gesellschaftId: string;
    beginn: IsoDatum;
    ende: IsoDatum | null;
    letzteMieterhoehung: IsoDatum | null;
    /** Hinweis zur Kappungsgrenze (§ 558 Abs. 3 BGB), schon formuliert; fehlt = nicht gezeigt */
    kappung?: string;
    /** laufende befristete Minderung, schon formuliert („Minderung läuft bis …“); fehlt = keine */
    minderung?: string | null;
    /** Indexmiete (§ 557b BGB): statt § 558 gilt die Indexregel; null = keine Indexmiete */
    index?: { art: "berechnet"; schwelleErreicht: boolean; fruehestens: IsoDatum; wirksamAb: IsoDatum; neueMiete: string; aenderung: string } | { art: "unbekannt"; grund: string } | null;
  }>;
};

const fuelle = (text: string, werte: Record<string, string>) => text.replace(/\{(\w+)\}/g, (_, k: string) => werte[k] ?? "");

/**
 * Sammelt alle Fristen bis `bis` (einschließlich). Abgelaufene Zinsbindungen und Kreditenden
 * sowie schon mögliche Mieterhöhungen bleiben enthalten (Datum vor dem Stichtag), damit sie
 * als „fällig“ sichtbar sind. Beendete Mietverhältnisse werden übersprungen.
 */
export function sammleFristen(e: FristEingabe, stichtag: IsoDatum, bis: IsoDatum | null, t: FristTexte, datum: (d: IsoDatum) => string) {
  const fristen: Frist[] = [];
  const luecken: FristLuecke[] = [];
  const imRahmen = (d: IsoDatum) => bis === null || d <= bis;

  for (const k of e.kredite) {
    const href = `/gesellschaften/kredite/${k.id}`;
    if (k.zinsArt === "FEST" && k.zinsbindungBis && imRahmen(k.zinsbindungBis)) {
      fristen.push({ art: "zinsbindung", datum: k.zinsbindungBis, titel: k.bezeichnung, unter: k.gesellschaft, href, gesellschaftId: k.gesellschaftId, grundlage: t.grundZinsbindung, quelle: { tabelle: "Kredit", id: k.id, feld: "zinsbindungBis" } });
    }
    const za = k.zinsanpassung;
    if (za && "fehlt" in za) {
      if (t.zinsanpassungOhneTermin) luecken.push({ art: "zinsanpassung", titel: k.bezeichnung, unter: k.gesellschaft, href, grund: fuelle(t.zinsanpassungOhneTermin, { fehlt: za.fehlt }) });
    } else if (za && t.grundZinsanpassung && imRahmen(za.naechste)) {
      fristen.push({
        art: "zinsanpassung",
        datum: za.naechste,
        titel: k.bezeichnung,
        unter: k.gesellschaft,
        href: `/zinsanpassungen#kredit-${k.id}`,
        gesellschaftId: k.gesellschaftId,
        grundlage: fuelle(t.grundZinsanpassung, { referenz: za.referenz, marge: za.marge, monate: String(za.monate), herkunft: za.herkunft }),
      });
    }
    if (k.laufzeitBis && imRahmen(k.laufzeitBis)) {
      fristen.push({ art: "kreditende", datum: k.laufzeitBis, titel: k.bezeichnung, unter: k.gesellschaft, href, gesellschaftId: k.gesellschaftId, grundlage: t.grundKreditende, quelle: { tabelle: "Kredit", id: k.id, feld: "laufzeitBis" } });
    }
    const e = refinanzierungsEreignis(k);
    if (e && e.datum >= stichtag && t.grundRefinanzierung && imRahmen(vorbereitungAb(e))) {
      fristen.push({
        art: "refinanzierung",
        datum: vorbereitungAb(e),
        titel: k.bezeichnung,
        unter: k.gesellschaft,
        href: `/refinanzierung/${k.id}`,
        gesellschaftId: k.gesellschaftId,
        grundlage: fuelle(t.grundRefinanzierung, { ereignis: t.ereignisse?.[e.art] ?? e.art, datum: datum(e.datum), monate: "24", dringend: String(DRINGEND_MONATE) }),
      });
    }
    if (k.sondertilgung === "unbekannt") {
      if (k.zinsArt === "FEST" && k.zinsbindungBis && k.zinsbindungBis >= stichtag && t.sondertilgungOhneRecht) {
        luecken.push({ art: "sondertilgung", titel: k.bezeichnung, unter: k.gesellschaft, href: `${href}#sondertilgung`, grund: t.sondertilgungOhneRecht });
      }
    } else if (k.sondertilgung && t.grundSondertilgung && imRahmen(k.sondertilgung.bis)) {
      const st = k.sondertilgung;
      fristen.push({
        art: "sondertilgung",
        datum: st.bis,
        titel: k.bezeichnung,
        unter: k.gesellschaft,
        href: `${href}#sondertilgung`,
        gesellschaftId: k.gesellschaftId,
        grundlage: fuelle(t.grundSondertilgung, { offen: st.offen, datum: datum(st.bis), regel: st.regel, verfall: (st.uebertragbar ? t.sondertilgungUebertrag : t.sondertilgungVerfall) ?? "" }),
      });
    }
    for (const c of k.covenants ?? []) {
      if (!c.ersterTest || !c.intervallMonate) {
        luecken.push({ art: "covenanttest", titel: k.bezeichnung, unter: k.gesellschaft, href, grund: fuelle(t.covenantOhneTermin ?? "", { kennzahl: c.kennzahl }) });
        continue;
      }
      const ende = bis ?? plusMonate(stichtag, COVENANT_VORLAUF_MONATE);
      for (const d of testTermine(c.ersterTest, c.intervallMonate, stichtag, ende)) {
        fristen.push({
          art: "covenanttest",
          datum: d,
          titel: `${k.bezeichnung} · ${c.kennzahl}`,
          unter: k.gesellschaft,
          href: `${href}#covenant-nachweis`,
          gesellschaftId: k.gesellschaftId,
          grundlage: fuelle(t.grundCovenanttest ?? "", { kennzahl: c.kennzahl, vergleich: c.bedingung, schwelle: "", monate: String(c.intervallMonate), erster: datum(c.ersterTest) }).replace(/\s+:/, ":"),
        });
      }
    }
    for (const s of k.sicherungen ?? []) {
      if (s.ende < stichtag || !imRahmen(s.ende)) continue; // abgelaufene Sicherungen sind keine Frist mehr
      fristen.push({ art: "sicherungsende", datum: s.ende, titel: k.bezeichnung, unter: k.gesellschaft, href, gesellschaftId: k.gesellschaftId, grundlage: fuelle(t.grundSicherungsende ?? "", { art: s.art, satz: s.satz }) });
    }
  }

  for (const a of e.kapitalabrufe ?? []) {
    if (!t.grundKapitalabruf || !imRahmen(a.faelligAm)) continue;
    fristen.push({
      art: "kapitalabruf",
      datum: a.faelligAm,
      titel: a.bezeichnung,
      unter: a.gesellschaft,
      href: `/kapitalabrufe/${a.id}`,
      gesellschaftId: a.gesellschaftId,
      grundlage: fuelle(t.grundKapitalabruf, { bezeichnung: a.bezeichnung, offen: a.offen, betrag: a.betrag, anzahl: String(a.offeneGesellschafter) }),
    });
  }

  // Abgelaufene Ausweise bleiben als „fällig“ sichtbar: für vermietete Gebäude ist ein gültiger Ausweis Pflicht.
  for (const n of e.notizen ?? []) {
    if (!t.grundNotiz || !imRahmen(n.faelligAm)) continue;
    const zeile = n.text.trim().split(/\r?\n/)[0];
    fristen.push({ art: "notiz", datum: n.faelligAm, titel: n.objekt, unter: n.gesellschaft, href: n.href, gesellschaftId: n.gesellschaftId, grundlage: fuelle(t.grundNotiz, { autor: n.autor, text: zeile.length > 140 ? `${zeile.slice(0, 139)}…` : zeile }) });
  }
  // Versicherungen: verpasste Kündigung und Ablauf ohne Nachfolger bleiben mit ihrem Datum als „fällig“ sichtbar.
  for (const v of e.versicherungen ?? []) {
    if (!t.grundVersicherung || !imRahmen(v.datum)) continue;
    fristen.push({ art: "versicherung", datum: v.datum, titel: v.titel, unter: v.gesellschaft, href: v.href, gesellschaftId: v.gesellschaftId, grundlage: fuelle(t.grundVersicherung[v.art], v.werte) });
  }
  for (const l of e.versicherungsluecken ?? []) {
    if (t.versicherungOhneTermin) luecken.push({ art: "versicherung", titel: l.titel, unter: l.gesellschaft, href: l.href, grund: fuelle(t.versicherungOhneTermin, { fehlt: l.fehlt }) });
  }
  for (const a of e.energieausweise ?? []) {
    if (!t.grundEnergieausweis || !imRahmen(a.gueltigBis)) continue;
    fristen.push({
      art: "energieausweis",
      datum: a.gueltigBis,
      titel: a.haus,
      unter: a.gesellschaft,
      href: `/energie/${a.hausId}`,
      gesellschaftId: a.gesellschaftId,
      grundlage: fuelle(t.grundEnergieausweis, { art: a.art, klasse: a.klasse }),
    });
  }

  // Mietrückstand: Datum = Stand der Rückstandsliste, damit er oben unter „fällig“ steht.
  for (const r of e.rueckstaende ?? []) {
    if (!t.grundMietrueckstand) continue;
    fristen.push({
      art: "mietrueckstand",
      datum: r.stand,
      titel: `${r.einheit} · ${r.haus}`,
      unter: r.mieter,
      href: `/mieter/vertraege/${r.id}`,
      gesellschaftId: r.gesellschaftId,
      grundlage: fuelle(t.grundMietrueckstand, { betrag: r.betrag, monatsmieten: r.monatsmieten, stand: datum(r.stand), entwicklung: r.entwicklung ? `${r.entwicklung.replace(/\.$/, "")}.` : "" }).replace(/\s{2,}/g, " "),
    });
  }

  for (const m of e.mietverhaeltnisse) {
    if (m.ende && m.ende < stichtag) continue; // beendet
    const href = `/mieter/vertraege/${m.id}`;
    const titel = `${m.einheit} · ${m.haus}`;
    if (m.ende && imRahmen(m.ende)) {
      fristen.push({ art: "mietende", datum: m.ende, titel, unter: m.mieter, href, gesellschaftId: m.gesellschaftId, grundlage: t.grundMietende, quelle: { tabelle: "Mietverhaeltnis", id: m.id, feld: "ende" } });
    }
    if (m.index) {
      // Indexmiete: keine Erhöhung nach § 558 BGB, sondern Anpassung nach dem Index.
      const ix = m.index;
      if (ix.art === "unbekannt") luecken.push({ art: "indexanpassung", titel, unter: m.mieter, href: `${href}#indexmiete`, grund: ix.grund });
      else if (ix.schwelleErreicht) {
        const d = ix.fruehestens > stichtag ? ix.fruehestens : stichtag;
        if (imRahmen(d) && (!m.ende || ix.wirksamAb <= m.ende)) {
          fristen.push({
            art: "indexanpassung",
            datum: d,
            titel,
            unter: m.mieter,
            href: `${href}#indexmiete`,
            gesellschaftId: m.gesellschaftId,
            grundlage: fuelle(t.grundIndexanpassung ?? "", { aenderung: ix.aenderung, neu: ix.neueMiete, wirksam: datum(ix.wirksamAb) }),
          });
        }
      }
      continue;
    }
    const erh = naechsteMieterhoehung(m);
    if (erh.art === "unbekannt") {
      luecken.push({ art: "mieterhoehung", titel, unter: m.mieter, href, grund: erh.grund === "stellplatz" ? (t.stellplatz ?? t.gewerbe) : t.gewerbe });
    } else if (imRahmen(erh.verlangenAb) && (!m.ende || erh.wirksamAb <= m.ende)) {
      fristen.push({
        art: "mieterhoehung",
        datum: erh.verlangenAb,
        titel,
        unter: m.mieter,
        href,
        gesellschaftId: m.gesellschaftId,
        grundlage: `${m.minderung ? `${m.minderung}. ` : ""}${fuelle(t.grundMieterhoehung, {
          basis: fuelle(erh.basis === "letzteErhoehung" ? t.basisLetzte : t.basisBeginn, { datum: datum(erh.basisDatum) }),
          wirksam: datum(erh.wirksamAb),
          kappung: m.kappung ? ` ${m.kappung}` : "",
        })}`,
        ...(m.minderung ? { minderung: m.minderung } : {}),
      });
    }
  }

  fristen.sort((a, b) => (a.datum === b.datum ? a.titel.localeCompare(b.titel) : a.datum < b.datum ? -1 : 1));
  return { fristen, luecken };
}

/** Teilt in „fällig/überschritten“ (vor dem Stichtag) und kommende Fristen je Monat (JJJJ-MM). */
export function nachMonat(fristen: Frist[], stichtag: IsoDatum) {
  const faellig = fristen.filter((f) => f.datum < stichtag);
  const monate = new Map<string, Frist[]>();
  for (const f of fristen.filter((x) => x.datum >= stichtag)) {
    const m = f.datum.slice(0, 7);
    monate.set(m, [...(monate.get(m) ?? []), f]);
  }
  return { faellig, monate: [...monate.entries()] };
}
