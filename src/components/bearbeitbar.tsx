/**
 * Bausteine für den Bearbeiten-Modus auf dem Server (Grundregel 3). Sie geben ein Feld nur dann als
 * änderbar aus, wenn der Benutzer im Bereich „schreiben“ darf; sonst erscheint nur die Anzeige.
 * Wurde ein Wert in der Ansicht geändert, zeigt das ⓘ die Quelle „Eingabe am … durch …“ und den Verlauf.
 */
import type { ReactNode } from "react";
import { fuelle, type Texte } from "@/i18n";
import { KENNZAHL_EINHEIT, eingabeQuelle, feldDefinition, type BearbeitbareTabelle, type FeldTyp, type UeberschreibBezug, type UeberschreibKennzahl } from "@/lib/bearbeiten";
import type { Ueberschreibungen, WertquelleEintrag, Wertquellen } from "@/lib/daten/bearbeiten";
import { isoDatum } from "@/lib/datum";
import type { Formatierer } from "@/lib/format";
import type { DezimalEingabe } from "@/lib/geld";
import { BearbeitbarFeld, UeberschreibbarWert } from "./bearbeiten";
import { MitHerleitung } from "./herleitung";

type Rohwert = DezimalEingabe | Date | string | null | undefined;

function zeigeRoh(typ: FeldTyp, roh: string | null, f: Formatierer, t: Texte): string {
  if (roh === null || roh === "") return t.allgemein.leer;
  switch (typ) {
    case "betrag":
      return f.betrag(roh);
    case "flaeche":
      return f.flaeche(roh);
    case "prozent":
      return f.prozent(roh, 3);
    case "datum":
      return f.datum(roh);
    case "text":
      return roh;
  }
}

function zeigeWert(typ: FeldTyp, wert: Rohwert, f: Formatierer, t: Texte): string {
  if (wert === null || wert === undefined || wert === "") return t.allgemein.leer;
  if (typ === "datum") return f.datum(wert as Date | string);
  if (typ === "text") return String(wert);
  return zeigeRoh(typ, typeof wert === "object" && "toFixed" in wert ? (wert as { toFixed(): string }).toFixed() : String(wert), f, t);
}

function eingabeWert(typ: FeldTyp, wert: Rohwert, f: Formatierer): string {
  if (wert === null || wert === undefined) return "";
  if (typ === "datum") return wert instanceof Date ? isoDatum(wert) : String(wert);
  if (typ === "text") return String(wert);
  return f.eingabe(wert as DezimalEingabe);
}

/** Herleitung eines in der Ansicht eingegebenen Werts: Quelle und Verlauf mit vorherigen Werten und deren Quellen. */
export function quellenHerleitung(typ: FeldTyp, quellen: WertquelleEintrag[], t: Texte, f: Formatierer) {
  const tb = t.bearbeiten;
  // Aus einem Dokument übernommene Werte nennen zusätzlich das Dokument („laut … , Seite …“).
  const quelle = (q: WertquelleEintrag) => [q.quelleText, eingabeQuelle(t, f.datumZeit(q.zeitpunkt), q.benutzerName)].filter(Boolean).join("; ");
  const [aktuell, ...frueher] = quellen;
  return {
    quelle: quelle(aktuell),
    stichtag: f.datumZeit(aktuell.zeitpunkt),
    werte: [
      [tb.vorher, `${zeigeRoh(typ, aktuell.alterWert, f, t)} (${frueher[0] ? quelle(frueher[0]) : tb.ursprung})`] as [ReactNode, ReactNode],
      ...frueher.map(
        (q) => [tb.verlaufEintrag, `${zeigeRoh(typ, q.alterWert, f, t)} → ${zeigeRoh(typ, q.neuerWert, f, t)} (${quelle(q)})`] as [ReactNode, ReactNode],
      ),
    ],
  };
}

/**
 * Ein Ausgangswert eines Datensatzes: im normalen Modus die Anzeige (mit ⓘ zur Quelle, falls in der Ansicht
 * geändert), im Bearbeiten-Modus ein Eingabefeld, sofern `darf`.
 */
export function Bearbeitbar({
  tabelle,
  id,
  feld,
  wert,
  anzeige,
  darf,
  quellen,
  t,
  f,
  rechts,
}: {
  tabelle: BearbeitbareTabelle;
  id: string;
  feld: string;
  wert: Rohwert;
  /** Anzeige im normalen Modus; ohne Angabe nach Feldtyp formatiert */
  anzeige?: ReactNode;
  darf: boolean;
  quellen?: Wertquellen;
  t: Texte;
  f: Formatierer;
  rechts?: boolean;
}) {
  const def = feldDefinition(tabelle, feld);
  const rohwert = eingabeWert(def.typ, wert, f);
  const eintraege = quellen?.get(`${id}:${feld}`);
  const basis = anzeige ?? zeigeWert(def.typ, wert, f, t);
  const mitQuelle = eintraege?.length ? <MitHerleitung wert={basis} herleitung={quellenHerleitung(def.typ, eintraege, t, f)} t={t} ausrichtung={rechts ? "rechts" : "links"} /> : basis;
  if (!darf) return <>{mitQuelle}</>;
  return <BearbeitbarFeld ziel={{ art: "feld", tabelle, id, feld }} typ={def.typ} rohwert={rohwert} label={def.label(t)} anzeige={mitQuelle} rechts={rechts} />;
}

/** Verkehrswert eines Hauses: eine Änderung legt einen neuen Verkehrswert mit Stichtag heute an (der bisherige bleibt im Verlauf). */
export function VerkehrswertEingabe({ hausId, wert, anzeige, darf, t, f }: { hausId: string; wert: DezimalEingabe | null; anzeige: ReactNode; darf: boolean; t: Texte; f: Formatierer }) {
  if (!darf) return <>{anzeige}</>;
  return <BearbeitbarFeld ziel={{ art: "verkehrswert", hausId }} typ="betrag" rohwert={wert == null ? "" : f.eingabe(wert, 2)} label={t.bearbeiten.verkehrswertNeu} anzeige={anzeige} />;
}

/**
 * Berechnete Kennzahl, die bewusst manuell überschrieben werden kann. Der berechnete Wert bleibt immer sichtbar;
 * eine Überschreibung gilt nur hier in der Anzeige.
 */
export function Ueberschreibbar({
  bezug,
  bezugId,
  kennzahl,
  berechnet,
  ueberschreibungen,
  darf,
  angaben,
  label,
  t,
  f,
}: {
  bezug: UeberschreibBezug;
  bezugId: string;
  kennzahl: UeberschreibKennzahl;
  berechnet: ReactNode;
  ueberschreibungen: Ueberschreibungen;
  darf: boolean;
  /** Angaben, aus denen der Wert entsteht (im Bearbeiten-Modus änderbar oder verlinkt) */
  angaben?: ReactNode;
  label: string;
  t: Texte;
  f: Formatierer;
}) {
  const tb = t.bearbeiten;
  const u = ueberschreibungen.get(`${bezugId}:${kennzahl}`) ?? null;
  const einheit = KENNZAHL_EINHEIT[kennzahl];
  const ueberschrieben = u
    ? {
        anzeige: einheit === "prozent" ? f.prozent(u.wert, 1) : f.faktor(u.wert),
        rohwert: f.eingabe(u.wert.toDecimalPlaces(einheit === "prozent" ? 3 : 4)),
        quelle: fuelle(tb.quelleUeberschrieben, { zeit: f.datumZeit(u.erstelltAm), name: u.benutzerName }),
      }
    : null;
  if (darf) return <UeberschreibbarWert bezug={bezug} bezugId={bezugId} kennzahl={kennzahl} einheit={einheit} label={label} berechnet={berechnet} ueberschrieben={ueberschrieben} angaben={angaben} />;
  if (!ueberschrieben) return <>{berechnet}</>;
  return (
    <span className="inline-flex flex-col" data-ueberschrieben>
      <span className="inline-flex items-baseline" title={ueberschrieben.quelle}>
        {ueberschrieben.anzeige}
        <span className="ml-1 rounded bg-violet-50 px-1 py-0.5 align-middle text-[10px] font-medium tracking-wide text-violet-800 uppercase ring-1 ring-violet-200 ring-inset" data-sortierung-ignorieren>
          {tb.ueberschrieben}
        </span>
      </span>
      <span className="text-xs font-normal text-slate-500">
        {tb.berechnet}: {berechnet}
      </span>
    </span>
  );
}

/** Texte für den Bearbeiten-Modus im Browser. */
export function bearbeitenTexte(t: Texte) {
  const tb = t.bearbeiten;
  return {
    schalter: tb.schalter,
    an: tb.an,
    aus: tb.aus,
    hinweis: tb.hinweis,
    modus: tb.modus,
    anzahl: tb.anzahl,
    keine: tb.keine,
    speichern: t.allgemein.speichern,
    speichert: tb.speichert,
    verwerfen: tb.verwerfen,
    verwerfenFrage: tb.verwerfenFrage,
    rueckgaengig: tb.rueckgaengig,
    verlassenFrage: tb.verwerfenFrage,
    ueberschreiben: tb.ueberschreiben,
    ueberschrieben: tb.ueberschrieben,
    berechnet: tb.berechnet,
    zurueckZurBerechnung: tb.zurueckZurBerechnung,
    wirdZurueckgesetzt: tb.wirdZurueckgesetzt,
    angaben: tb.angaben,
    neuerWert: tb.verkehrswertNeu,
    geaendert: tb.geaendert,
  };
}
