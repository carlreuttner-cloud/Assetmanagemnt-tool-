/**
 * Bausteine für den Bearbeiten-Modus auf dem Server (Grundregel 3). Sie geben ein Feld nur dann als
 * änderbar aus, wenn der Benutzer im Bereich „schreiben“ darf; sonst erscheint nur die Anzeige.
 * Wurde ein Wert in der Ansicht geändert, zeigt das ⓘ die Quelle „Eingabe am … durch …“ und den Verlauf.
 */
import Link from "next/link";
import type { ReactNode } from "react";
import { fuelle, type Texte } from "@/i18n";
import { BEARBEITBAR, KENNZAHL_EINHEIT, eingabeQuelle, feldDefinition, type BearbeitbareTabelle, type FeldTyp, type UeberschreibBezug, type UeberschreibKennzahl } from "@/lib/bearbeiten";
import type { FassungKurz, Ueberschreibungen, WertquelleEintrag, Wertquellen } from "@/lib/daten/bearbeiten";
import { isoDatum } from "@/lib/datum";
import type { Formatierer } from "@/lib/format";
import type { DezimalEingabe } from "@/lib/geld";
import { BearbeitbarFeld, GesperrtFeld, UeberschreibbarWert } from "./bearbeiten";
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

/** Herkunft aus einem Import: Datei (Link zum Original, bei PDFs zur Seite), Stelle in der Datei und Link zum Importvorgang. */
function ImportQuelle({ q, t, f }: { q: WertquelleEintrag; t: Texte; f: Formatierer }) {
  const tp = t.importprotokoll;
  const i = q.import!;
  const seite = i.fundstelle ? /^Seite (\d+)/.exec(i.fundstelle) : null;
  return (
    <span data-import-herkunft={i.id}>
      {tp.herkunftImport}{" "}
      {i.dokumentId ? (
        <a href={`/api/dokumente/${i.dokumentId}${seite ? `#page=${seite[1]}` : ""}`} className="text-sky-700 underline" target="_blank" rel="noreferrer">
          {i.dateiname}
        </a>
      ) : (
        i.dateiname
      )}
      {i.fundstelle ? `, ${i.fundstelle}` : ""}; {fuelle(tp.herkunftWann, { datum: f.datumZeit(q.zeitpunkt), name: q.benutzerName })} (
      <Link href={`/importe/${i.id}`} className="text-sky-700 underline">
        {tp.doppeltLink}
      </Link>
      )
    </span>
  );
}

/** Herleitung eines in der Ansicht eingegebenen oder importierten Werts: Quelle und Verlauf mit vorherigen Werten und deren Quellen. */
export function quellenHerleitung(typ: FeldTyp, quellen: WertquelleEintrag[], t: Texte, f: Formatierer) {
  const tb = t.bearbeiten;
  // Aus einem Dokument übernommene Werte nennen zusätzlich das Dokument („laut … , Seite …“).
  const quelle = (q: WertquelleEintrag): ReactNode =>
    q.import ? <ImportQuelle q={q} t={t} f={f} /> : [q.quelleText, eingabeQuelle(t, f.datumZeit(q.zeitpunkt), q.benutzerName)].filter(Boolean).join("; ");
  const [aktuell, ...frueher] = quellen;
  // Fassungen aus „Daten einspielen“: Stichtag und Zitat der geltenden Quelle, darunter „Frühere Stände“ (abgelöst, nur abgelegt).
  const tf = t.einspielen.fassungen;
  const fassung = (x: FassungKurz, i: number): ReactNode => (
    <span key={i} className="block" data-fassung={x.status}>
      {zeigeRoh(typ, x.wert, f, t)} · {x.stichtag ? fuelle(tf.stichtag, { datum: f.datum(x.stichtag as never) }) : tf.ohneStichtag}
      {x.status === "ABGELOEST" ? ` · ${fuelle(tf.abgeloest, { datum: f.datum((x.abgeloestAm ?? x.erfasstAm).toISOString().slice(0, 10) as never) })}` : x.status === "VERWORFEN" ? ` · ${tf.verworfen}` : ""}
      {x.dokumentId ? (
        <>
          {" · "}
          <a href={`/api/dokumente/${x.dokumentId}${/^Seite (\d+)/.test(x.fundstelle ?? "") ? `#page=${/^Seite (\d+)/.exec(x.fundstelle!)![1]}` : ""}`} className="text-sky-700 underline" target="_blank" rel="noreferrer">
            {x.dokumentTitel ?? tf.titel}
          </a>
        </>
      ) : null}
      {x.fundstelle ? `, ${x.fundstelle}` : ""}
      {x.zitat ? ` · ${fuelle(tf.zitat, { zitat: x.zitat })}` : ""}
    </span>
  );
  const alle = aktuell.fassungen ?? [];
  const geltend = alle.find((x) => x.status === "AKTUELL");
  const fruehere = alle.filter((x) => x.status !== "AKTUELL");
  const fassungZeilen: Array<[ReactNode, ReactNode]> = [
    ...(geltend ? [[tf.geltend, fassung(geltend, 0)] as [ReactNode, ReactNode]] : []),
    ...(fruehere.length ? [[tf.titel, <span key="f">{fruehere.map(fassung)}</span>] as [ReactNode, ReactNode]] : []),
  ];
  if (aktuell.nurFassungen) return { quelle: tb.ursprung, stichtag: geltend?.stichtag ? f.datum(geltend.stichtag as never) : "–", werte: fassungZeilen };
  return {
    quelle: quelle(aktuell),
    stichtag: f.datumZeit(aktuell.zeitpunkt),
    werte: [
      [
        tb.vorher,
        <>
          {zeigeRoh(typ, aktuell.alterWert, f, t)} ({frueher[0] ? quelle(frueher[0]) : tb.ursprung})
        </>,
      ] as [ReactNode, ReactNode],
      ...frueher.map(
        (q, i) =>
          [
            tb.verlaufEintrag,
            <span key={i}>
              {zeigeRoh(typ, q.alterWert, f, t)} → {zeigeRoh(typ, q.neuerWert, f, t)} ({quelle(q)})
            </span>,
          ] as [ReactNode, ReactNode],
      ),
      ...fassungZeilen,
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
  gesperrtGrund,
  href,
  linkKlasse,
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
  /** Grund, warum das Feld gesperrt ist (Standard: Bereich nur lesen) */
  gesperrtGrund?: string;
  /** Wert ist ein Link (z. B. Name in einer Liste): im Bearbeiten-Modus änderbar, daneben ↗ zum Öffnen */
  href?: string;
  linkKlasse?: string;
}) {
  const def = feldDefinition(tabelle, feld);
  const rohwert = eingabeWert(def.typ, wert, f);
  const eintraege = quellen?.get(`${id}:${feld}`);
  const basis = anzeige ?? zeigeWert(def.typ, wert, f, t);
  const verlinkt = href ? (
    <Link href={href} className={linkKlasse}>
      {basis}
    </Link>
  ) : (
    basis
  );
  const herleitung = eintraege?.length ? quellenHerleitung(def.typ, eintraege, t, f) : null;
  const mitQuelle = herleitung ? <MitHerleitung wert={verlinkt} herleitung={herleitung} t={t} ausrichtung={rechts ? "rechts" : "links"} /> : verlinkt;
  if (!darf) return <GesperrtFeld anzeige={mitQuelle} grund={gesperrtGrund ?? gesperrtText(t, tabelle)} />;
  // Im Bearbeiten-Modus öffnet ein Klick auf den Wert das Feld; der Link bleibt über ↗ erreichbar.
  const imModus = href ? (
    <>
      {herleitung ? <MitHerleitung wert={basis} herleitung={herleitung} t={t} ausrichtung={rechts ? "rechts" : "links"} /> : basis}
    </>
  ) : (
    mitQuelle
  );
  const oeffnen = href ? (
    <Link href={href} className="ml-1 text-xs text-teal-700 hover:underline" title={t.bearbeiten.oeffnen} data-bearbeiten-oeffnen>
      ↗
    </Link>
  ) : undefined;
  return <BearbeitbarFeld ziel={{ art: "feld", tabelle, id, feld }} typ={def.typ} rohwert={rohwert} label={def.label(t)} anzeige={mitQuelle} anzeigeImModus={imModus} nebenan={oeffnen} rechts={rechts} />;
}

/** Teile mit Trennzeichen (z. B. „Person · Straße, PLZ Ort · E-Mail“); leere Teile entfallen wie bei `filter(Boolean).join()`. */
export function Aufzaehlung({ teile, trenner }: { teile: Array<ReactNode | null | false | undefined | "">; trenner: string }) {
  const da = teile.filter((x) => x !== null && x !== undefined && x !== false && x !== "");
  return (
    <>
      {da.map((x, i) => (
        <span key={i}>
          {i > 0 && trenner}
          {x}
        </span>
      ))}
    </>
  );
}

/** Grund für ein gesperrtes Feld: Bereich nur lesen oder Datensatz außerhalb des Ausschnitts. */
export function gesperrtText(t: Texte, tabelle: BearbeitbareTabelle): string {
  return fuelle(t.bearbeiten.gesperrtHinweis, { bereich: t.rechte.bereiche[BEARBEITBAR[tabelle].bereich] });
}

/** Verkehrswert eines Hauses: eine Änderung legt einen neuen Verkehrswert mit Stichtag heute an (der bisherige bleibt im Verlauf). */
export function VerkehrswertEingabe({ hausId, wert, anzeige, darf, t, f }: { hausId: string; wert: DezimalEingabe | null; anzeige: ReactNode; darf: boolean; t: Texte; f: Formatierer }) {
  if (!darf) return <GesperrtFeld anzeige={anzeige} grund={gesperrtText(t, "Haus")} />;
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
    balken: tb.balken,
    balkenHinweis: tb.balkenHinweis,
    ausschalten: tb.ausschalten,
    anklicken: tb.anklicken,
    feldGespeichert: tb.feldGespeichert,
    rueckgaengigGemacht: tb.rueckgaengigGemacht,
    speichert: tb.speichert,
    rueckgaengig: tb.rueckgaengig,
    gesperrt: tb.gesperrt,
    gesperrtStand: tb.gesperrtStand,
    ueberschreiben: tb.ueberschreiben,
    ueberschrieben: tb.ueberschrieben,
    berechnet: tb.berechnet,
    zurueckZurBerechnung: tb.zurueckZurBerechnung,
    angaben: tb.angaben,
  };
}
