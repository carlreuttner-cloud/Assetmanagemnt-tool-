/**
 * Stichtags-Ansicht „Stand zum“ in der Datenbankschicht: Gelesen wird nur, was bis zum Stichtag
 * gilt. Maßgeblich ist das Wertdatum des Datensatzes (Stichtag, Buchungsdatum, Mietbeginn,
 * Kaufdatum), nicht der Tag der Eingabe. Die Regel gilt für direkte Abfragen und für mitgeladene
 * Listen (`include`/`select`), damit Ansichten, Diagramme, Exporte und Berichte dieselben Daten sehen.
 * Reine Funktionen, getestet in test/stand.test.ts.
 */
import type { IsoDatum } from "@/lib/datum";
import { RELATIONEN_GRAPH } from "./relationen";

type Daten = Record<string, unknown>;

/**
 * Modelle mit Wertdatum. `leer: true`: Datensätze ohne Datum bleiben sichtbar (z. B. Häuser ohne
 * Kaufdatum, Salden mit unklarem Stichtag, die ohnehin getrennt gezeigt werden).
 */
export const STAND_MODELLE: Record<string, { feld: string; leer: boolean }> = {
  Haus: { feld: "kaufdatum", leer: true },
  Verkehrswert: { feld: "stichtag", leer: false },
  Gutachten: { feld: "stichtag", leer: false },
  Mietverhaeltnis: { feld: "beginn", leer: false },
  Mieterstand: { feld: "stichtag", leer: false },
  Kredit: { feld: "auszahlungsdatum", leer: true },
  Kreditbuchung: { feld: "datum", leer: false },
  Kreditsaldo: { feld: "stichtag", leer: true },
  Bankkontostand: { feld: "stichtag", leer: false },
  Investition: { feld: "datum", leer: false },
  Kapitalbewegung: { feld: "datum", leer: true },
  Kapitalabruf: { feld: "abrufAm", leer: false },
  Energieausweis: { feld: "ausgestelltAm", leer: true },
  Mietaenderung: { feld: "datum", leer: false },
  HvKontostand: { feld: "stichtag", leer: false },
  HvUeberweisung: { feld: "datum", leer: false },
  Kontobewegung: { feld: "datum", leer: false },
  Leerstandsmeldung: { feld: "gemeldetAm", leer: false },
  Versicherung: { feld: "beginn", leer: true },
};

/** Ende des Stichtags (UTC), damit auch Zeitstempel am Stichtag selbst zählen. */
export const standGrenze = (stichtag: IsoDatum) => new Date(`${stichtag}T23:59:59.999Z`);

/** Bedingung „gilt bis zum Stichtag“ für ein Modell; undefined, wenn das Modell kein Wertdatum hat. */
export function standBedingung(modell: string | undefined, stichtag: IsoDatum): Daten | undefined {
  const regel = modell ? STAND_MODELLE[modell] : undefined;
  if (!regel) return undefined;
  const bis = { [regel.feld]: { lte: standGrenze(stichtag) } };
  return regel.leer ? { OR: [{ [regel.feld]: null }, bis] } : bis;
}

const mitBedingung = (where: unknown, bedingung: Daten): Daten => (where ? { AND: [where, bedingung] } : bedingung);

/**
 * Verkaufte Häuser: Ab dem Verkaufsdatum (Übergang Nutzen/Lasten) zählt ein Haus nicht mehr zum Bestand.
 * Ausgeblendet werden das Haus selbst und die Daten, die den Bestand beschreiben (Einheiten, Mietverträge,
 * Mieterlisten, Leerstandsmeldungen, HV-Konten, Versicherungen); Mieterlisten auch, damit Mieterlisten-
 * Vergleiche, Leerstands- und Mietverläufe nur den Bestand zeigen. Verkehrswerte, Gutachten, Kosten und
 * Dokumente hängen ohnehin am Haus und bleiben lesbar. `tag` ist der Stichtag der Ansicht (heute oder
 * „Stand zum“); vor dem Verkauf ist das Haus ganz normal im Bestand.
 */
export const BESTAND_MODELLE = ["Haus", "Einheit", "Mietverhaeltnis", "Mieterstand", "MieterstandZeile", "Leerstandsmeldung", "HvKonto", "Versicherung"];

/** Bedingung „Haus zum Tag nicht verkauft“. */
export function hausImBestand(tag: IsoDatum): Daten {
  return { OR: [{ verkaufsdatum: null }, { verkaufsdatum: { gt: standGrenze(tag) } }] };
}

/** Bestandsbedingung eines Modells; undefined, wenn das Modell nicht am Bestand hängt. */
export function bestandBedingung(modell: string | undefined, tag: IsoDatum): Daten | undefined {
  const h = hausImBestand(tag);
  switch (modell) {
    case "Haus":
      return h;
    case "Einheit":
    case "HvKonto":
    case "Mieterstand":
      return { haus: h };
    case "MieterstandZeile":
      return { stand: { haus: h } };
    case "Mietverhaeltnis":
    case "Leerstandsmeldung":
      return { einheit: { haus: h } };
    case "Versicherung":
      return { OR: [{ hausId: null }, { haus: h }] };
    default:
      return undefined;
  }
}

/** Alle Lesebedingungen eines Modells: Stichtag („Stand zum“) und Bestand (ohne verkaufte Häuser). */
export function leseBedingung(modell: string | undefined, o: { stand?: IsoDatum; bestandAm?: IsoDatum }): Daten | undefined {
  const teile = [o.stand ? standBedingung(modell, o.stand) : undefined, o.bestandAm ? bestandBedingung(modell, o.bestandAm) : undefined].filter((x): x is Daten => !!x);
  return teile.length === 0 ? undefined : teile.length === 1 ? teile[0] : { AND: teile };
}

/**
 * Setzt die Stichtags-Bedingung in alle mitgeladenen Listen-Relationen einer Abfrage auf `modell`
 * (beliebig tief, auch `_count`). Einzelbezüge (z. B. `einheit.haus`) lassen sich nicht filtern und
 * bleiben unverändert.
 */
export function standInAuswahl(args: Daten, modell: string, stichtag: IsoDatum): Daten {
  return bedingungInAuswahl(args, modell, (kind) => standBedingung(kind, stichtag));
}

/** Wie `standInAuswahl`, aber mit beliebiger Bedingung je Kind-Modell (z. B. `leseBedingung`). */
export function bedingungInAuswahl(args: Daten, modell: string, bedingungFuer: (modell: string) => Daten | undefined): Daten {
  const ebene = (auswahl: unknown, eltern: string): unknown => {
    if (!auswahl || typeof auswahl !== "object") return auswahl;
    const felder = RELATIONEN_GRAPH[eltern] ?? {};
    const aus: Daten = {};
    for (const [k, v] of Object.entries(auswahl as Daten)) {
      if (k === "_count" && v && typeof v === "object") {
        aus[k] = { ...(v as Daten), select: ebene((v as Daten).select, eltern) };
        continue;
      }
      const ziel = felder[k];
      if (!ziel || v === false || v === undefined || v === null) {
        aus[k] = v;
        continue;
      }
      const liste = ziel.endsWith("[]");
      const kind = liste ? ziel.slice(0, -2) : ziel;
      const bedingung = liste ? bedingungFuer(kind) : undefined;
      if (bedingung) {
        const o = v === true ? {} : gehe(v as Daten, kind);
        aus[k] = { ...o, where: mitBedingung(o.where, bedingung) };
      } else aus[k] = typeof v === "object" ? gehe(v as Daten, kind) : v;
    }
    return aus;
  };
  const gehe = (a: Daten, m: string): Daten => ({ ...a, ...(a.include ? { include: ebene(a.include, m) } : {}), ...(a.select ? { select: ebene(a.select, m) } : {}) });
  return gehe(args, modell);
}
