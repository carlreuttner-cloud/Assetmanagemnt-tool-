/**
 * Indexmieten (reine Funktionen). Die Miete folgt dem Verbraucherpreisindex (VPI):
 *   Änderung % = (aktueller Index ÷ Ausgangsindex − 1) × 100
 *   neue Miete = Ausgangsmiete × (1 + Änderung % × Weitergabe % ÷ 10 000)
 * Angepasst wird erst, wenn die vertragliche Schwelle erreicht ist (in Prozent oder Indexpunkten)
 * und der Mindestabstand seit der letzten Anpassung abgelaufen ist (Wohnraum: § 557b Abs. 2 BGB,
 * mindestens ein Jahr unverändert). Bei Wohnraum gilt die neue Miete ab dem übernächsten Monat
 * nach Zugang der Erklärung (§ 557b Abs. 3 BGB); bei Gewerbe nach Vertrag (hier: Beginn des nächsten
 * Monats, in der Ansicht als Hinweis gekennzeichnet).
 * Werte verschiedener Basisjahre werden nie vermischt; fehlt ein Wert, bleibt das Ergebnis unbekannt.
 */
import { monatsanfang, monatsNummer, plusMonate, type IsoDatum } from "./datum";
import { aufCent, dezimal, type Decimal } from "./geld";
import type { Nutzungsart } from "./nutzungsart";

export type Indexpunkt = { basisjahr: number; monat: IsoDatum; wert: Decimal; quelle: string; abgerufenAm: IsoDatum };

export type IndexRegel = {
  einheitArt: Nutzungsart;
  /** gespeicherte Soll-Miete (Nettokaltmiete/Monat); gilt als Ausgangsmiete der Anpassung */
  miete: Decimal;
  beginn: IsoDatum;
  letzteMieterhoehung: IsoDatum | null;
  basisMonat: IsoDatum | null;
  basisjahr: number | null;
  basisWert: Decimal | null;
  schwelle: Decimal | null;
  schwelleArt: "PROZENT" | "PUNKTE" | null;
  weitergabeProzent: Decimal | null;
  mindestabstandMonate: number | null;
};

export type IndexLuecke = "basisMonat" | "basisjahr" | "basisWert" | "aktuellerWert" | "weitergabe" | "schwelleArt" | "mindestabstand";

export type IndexErgebnis =
  | { art: "unbekannt"; luecken: IndexLuecke[] }
  | {
      art: "berechnet";
      basis: { monat: IsoDatum; wert: Decimal; ausVertrag: boolean };
      aktuell: Indexpunkt;
      aenderungProzent: Decimal;
      aenderungPunkte: Decimal;
      schwelleErreicht: boolean;
      weitergabeProzent: Decimal;
      neueMiete: Decimal;
      differenz: Decimal;
      /** frühester Zeitpunkt für die Anpassungserklärung (Mindestabstand seit letzter Anpassung) */
      fruehestens: IsoDatum;
      /** ab wann die neue Miete frühestens gilt, wenn heute bzw. am frühesten Termin erklärt wird */
      wirksamAb: IsoDatum;
      /** fällig: Schwelle erreicht und Mindestabstand abgelaufen */
      status: "faellig" | "wartefrist" | "schwelleNichtErreicht";
    };

/**
 * Mindestabstand: Vertrag, bei Wohnraum mindestens 12 Monate (§ 557b Abs. 2 BGB). Bei Gewerbe ohne
 * Angabe im Vertrag unbekannt (keine Annahme).
 */
export function mindestabstand(regel: Pick<IndexRegel, "mindestabstandMonate" | "einheitArt">): { monate: number; quelle: "vertrag" | "gesetz" } | null {
  const gesetz = regel.einheitArt === "WOHNUNG" ? 12 : 0;
  if (regel.mindestabstandMonate !== null) return { monate: Math.max(regel.mindestabstandMonate, gesetz), quelle: regel.mindestabstandMonate >= gesetz ? "vertrag" : "gesetz" };
  return regel.einheitArt === "WOHNUNG" ? { monate: 12, quelle: "gesetz" } : null;
}

const monatVon = (d: IsoDatum) => monatsanfang(monatsNummer(d));

/** Jüngster Indexwert des Basisjahrs bis einschließlich Stichtag. */
export function aktuellerIndex(werte: Indexpunkt[], basisjahr: number, stichtag: IsoDatum): Indexpunkt | null {
  let best: Indexpunkt | null = null;
  for (const w of werte) if (w.basisjahr === basisjahr && w.monat <= stichtag && (!best || w.monat > best.monat)) best = w;
  return best;
}

export function indexAnpassung(regel: IndexRegel, werte: Indexpunkt[], stichtag: IsoDatum): IndexErgebnis {
  const luecken: IndexLuecke[] = [];
  if (!regel.basisMonat) luecken.push("basisMonat");
  if (regel.basisjahr === null) luecken.push("basisjahr");
  if (regel.weitergabeProzent === null) luecken.push("weitergabe");
  if (regel.schwelle !== null && !regel.schwelleArt) luecken.push("schwelleArt");
  const abstand = mindestabstand(regel);
  if (!abstand) luecken.push("mindestabstand");
  if (luecken.length > 0) return { art: "unbekannt", luecken };

  const basisMonat = monatVon(regel.basisMonat!);
  const basisjahr = regel.basisjahr!;
  const ausReihe = werte.find((w) => w.basisjahr === basisjahr && w.monat === basisMonat);
  const basisWert = regel.basisWert ?? ausReihe?.wert ?? null;
  const aktuell = aktuellerIndex(werte, basisjahr, stichtag);
  if (basisWert === null || basisWert.lessThanOrEqualTo(0)) luecken.push("basisWert");
  if (!aktuell) luecken.push("aktuellerWert");
  if (luecken.length > 0) return { art: "unbekannt", luecken };

  const aenderungProzent = aktuell!.wert.dividedBy(basisWert!).minus(1).times(100);
  const aenderungPunkte = aktuell!.wert.minus(basisWert!);
  let schwelleErreicht = true;
  if (regel.schwelle !== null) {
    const gemessen = regel.schwelleArt === "PUNKTE" ? aenderungPunkte : aenderungProzent;
    schwelleErreicht = gemessen.abs().greaterThanOrEqualTo(regel.schwelle);
  }
  const weitergabe = regel.weitergabeProzent!;
  const neueMiete = aufCent(regel.miete.times(dezimal(1).plus(aenderungProzent.times(weitergabe).dividedBy(10_000))));

  const letzte = regel.letzteMieterhoehung && regel.letzteMieterhoehung > regel.beginn ? regel.letzteMieterhoehung : regel.beginn;
  const fruehestens = plusMonate(letzte, abstand!.monate);
  const erklaerung = fruehestens > stichtag ? fruehestens : stichtag;
  // Wohnraum: Beginn des übernächsten Monats nach Zugang der Erklärung (§ 557b Abs. 3 BGB).
  const wirksamAb = monatsanfang(monatsNummer(erklaerung) + (regel.einheitArt === "WOHNUNG" ? 2 : 1));
  const status = !schwelleErreicht ? "schwelleNichtErreicht" : fruehestens > stichtag ? "wartefrist" : "faellig";
  return {
    art: "berechnet",
    basis: { monat: basisMonat, wert: basisWert!, ausVertrag: regel.basisWert !== null },
    aktuell: aktuell!,
    aenderungProzent,
    aenderungPunkte,
    schwelleErreicht,
    weitergabeProzent: weitergabe,
    neueMiete,
    differenz: neueMiete.minus(regel.miete),
    fruehestens,
    wirksamAb,
    status,
  };
}

// ---------------------------------------------------------------------------
// Einlesen von Indexreihen (Destatis GENESIS „ffcsv“, Destatis-Tabellen-CSV, eigene CSV)
// ---------------------------------------------------------------------------

const MONATE = ["januar", "februar", "märz", "april", "mai", "juni", "juli", "august", "september", "oktober", "november", "dezember"];

function monatAus(zelle: string): number | null {
  const z = zelle.trim().toLowerCase().replace(/^"|"$/g, "");
  const name = MONATE.findIndex((m) => z === m || (z.length >= 3 && m.startsWith(z.replace(/\.$/, ""))));
  if (name >= 0) return name + 1;
  const code = /^monat(\d{2})$/.exec(z);
  if (code) return Number(code[1]);
  return null;
}

export type GeleseneReihe = { basisjahr: number | null; werte: Array<{ monat: IsoDatum; wert: string }>; uebersprungen: number };

/**
 * Liest Monatswerte aus CSV-Text, unabhängig von der genauen Spaltenfolge: Je Zeile werden ein
 * Jahr (vierstellig), ein Monat (Name, Abkürzung, „MONAT01“ oder JJJJ-MM) und ein Indexwert
 * (Zahl mit Komma oder Punkt) gesucht. Das Basisjahr steht im Kopf (z. B. „2020=100“).
 * Zeilen ohne Wert („...“, „-“, „x“) werden übersprungen, nicht als 0 gelesen.
 */
export function leseIndexCsv(text: string): GeleseneReihe {
  const basis = /(?<!\d)((?:19|20)\d{2})\s*=\s*100(?!\d)/.exec(text);
  const werte = new Map<IsoDatum, string>();
  let uebersprungen = 0;
  for (const zeile of text.split(/\r?\n/)) {
    const zellen = zeile.split(/[;\t]/).map((z) => z.trim().replace(/^"|"$/g, ""));
    if (zellen.length < 2) continue;
    let jahr: number | null = null;
    let monat: number | null = null;
    for (const z of zellen) {
      const jm = /^((?:19|20)\d{2})-(\d{2})(?:-01)?$/.exec(z);
      if (jm) {
        jahr = Number(jm[1]);
        monat = Number(jm[2]);
        break;
      }
    }
    if (jahr === null) {
      const jz = zellen.findIndex((z) => /^(19|20)\d{2}$/.test(z));
      if (jz < 0) continue;
      jahr = Number(zellen[jz]);
      for (const z of zellen) {
        const m = monatAus(z);
        if (m !== null) {
          monat = m;
          break;
        }
      }
    }
    if (monat === null || monat < 1 || monat > 12) continue;
    // Wert: letzte Zahl mit Nachkommastelle (Indexwerte haben eine), die kein Jahr ist.
    const kandidat = [...zellen].reverse().find((z) => /^\d{1,4}[.,]\d{1,3}$/.test(z));
    if (!kandidat) {
      uebersprungen++;
      continue;
    }
    werte.set(`${jahr}-${String(monat).padStart(2, "0")}-01`, kandidat.replace(",", "."));
  }
  return { basisjahr: basis ? Number(basis[1]) : null, werte: [...werte].map(([monat, wert]) => ({ monat, wert })).sort((a, b) => a.monat.localeCompare(b.monat)), uebersprungen };
}
