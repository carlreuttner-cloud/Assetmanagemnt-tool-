import { Formular } from "@/components/formular";
import { MitHerleitung } from "@/components/herleitung";
import { Ankreuzfeld, Auswahl, Feld, Felder, Marke } from "@/components/ui";
import { fuelle, type Texte } from "@/i18n";
import { formatMonat } from "@/lib/datum";
import type { Formatierer } from "@/lib/format";
import { mindestabstand, type IndexErgebnis, type IndexRegel } from "@/lib/indexmiete";
import { indexRegelSpeichern } from "@/app/(app)/indexmieten/aktionen";

const STATUS_TON = { faellig: "warnung", wartefrist: "neutral", schwelleNichtErreicht: "neutral", unbekannt: "warnung" } as const;

export function IndexStatus({ e, t }: { e: IndexErgebnis; t: Texte }) {
  const s = e.art === "unbekannt" ? "unbekannt" : e.status;
  return <Marke ton={STATUS_TON[s]}>{t.indexmieten.stati[s]}</Marke>;
}

/** Neue Miete mit aufklappbarer Herleitung (Quelle und Stand des Index, Fristen). */
export function NeueMiete({ e, regel, t, f }: { e: IndexErgebnis; regel: IndexRegel; t: Texte; f: Formatierer }) {
  const ti = t.indexmieten;
  if (e.art === "unbekannt") {
    return (
      <MitHerleitung
        wert={<span className="text-slate-500">{t.allgemein.unbekannt}</span>}
        herleitung={{ fehlt: e.luecken.map((l) => ti.luecken[l]), hinweis: ti.regelHinweis }}
        t={t}
      />
    );
  }
  const abstand = mindestabstand(regel)!;
  const letzte = regel.letzteMieterhoehung && regel.letzteMieterhoehung > regel.beginn ? regel.letzteMieterhoehung : regel.beginn;
  return (
    <MitHerleitung
      ausrichtung="rechts"
      wert={f.betrag(e.neueMiete)}
      herleitung={{
        berechnung: fuelle(ti.herleitungText, {
          aktuell: f.zahl(e.aktuell.wert, 1),
          aktuellMonat: formatMonat(e.aktuell.monat, f.sprache),
          basis: f.zahl(e.basis.wert, 1),
          basisMonat: formatMonat(e.basis.monat, f.sprache),
          prozent: f.prozent(e.aenderungProzent, 2),
          punkte: f.zahl(e.aenderungPunkte, 1),
          miete: f.betrag(regel.miete),
          weitergabe: f.prozent(e.weitergabeProzent, 0),
          neu: f.betrag(e.neueMiete),
        }),
        werte: [
          [t.kennzahlen.sollMieteJahr, `${f.jahresmiete(regel.miete)} → ${f.jahresmiete(e.neueMiete)}`],
          [ti.tabelle.basis, `${f.zahl(e.basis.wert, 1)} (${e.basis.ausVertrag ? ti.basisAusVertrag : ti.basisAusReihe})`],
          [
            ti.tabelle.fruehestens,
            `${fuelle(ti.herleitungFristen, {
              letzte: f.datum(letzte),
              monate: abstand.monate,
              abstandQuelle: ti.abstandQuellen[abstand.quelle],
              fruehestens: f.datum(e.fruehestens),
              wirksamRegel: regel.einheitArt === "WOHNUNG" ? ti.wirksamWohnung : ti.wirksamGewerbe,
            })}`,
          ],
        ],
        quelle: `${e.aktuell.quelle} · ${fuelle(ti.abgerufen, { datum: f.datum(e.aktuell.abgerufenAm) })} · ${ti.basisjahr} ${fuelle(ti.basisjahrText, { jahr: e.aktuell.basisjahr })}`,
        stichtag: `${ti.stand} ${formatMonat(e.aktuell.monat, f.sprache)}`,
        hinweis: ti.ausgangsmieteHinweis,
      }}
      t={t}
    />
  );
}

type RegelFelder = {
  indexmiete: boolean;
  indexBasisMonat: Date | null;
  indexBasisjahr: number | null;
  indexBasisWert: { toFixed(): string } | null;
  indexSchwelle: { toFixed(): string } | null;
  indexSchwelleArt: "PROZENT" | "PUNKTE" | null;
  indexWeitergabeProzent: { toFixed(): string } | null;
  indexMindestabstandMonate: number | null;
};

export function IndexRegelFormular({ id, mv, t, f }: { id: string; mv: RegelFelder; t: Texte; f: Formatierer }) {
  const ti = t.indexmieten;
  return (
    <Formular aktion={indexRegelSpeichern.bind(null, id)} absenden={ti.regelSpeichern}>
      <Ankreuzfeld name="indexmiete" label={ti.istIndexmiete} wert={mv.indexmiete} />
      <Felder>
        <Feld name="indexBasisMonat" label={ti.basisMonat} typ="month" wert={mv.indexBasisMonat ? mv.indexBasisMonat.toISOString().slice(0, 7) : null} hinweis={ti.basisMonatHinweis} />
        <Feld name="indexBasisjahr" label={ti.basisjahr} wert={mv.indexBasisjahr === null ? null : String(mv.indexBasisjahr)} inputMode="numeric" platzhalter="2020" />
        <Feld name="indexBasisWert" label={ti.basisWert} wert={f.eingabe(mv.indexBasisWert)} inputMode="decimal" hinweis={ti.basisWertHinweis} />
        <Feld name="indexWeitergabeProzent" label={ti.weitergabe} wert={f.eingabe(mv.indexWeitergabeProzent)} inputMode="decimal" hinweis={ti.weitergabeHinweis} />
        <Feld name="indexSchwelle" label={ti.schwelle} wert={f.eingabe(mv.indexSchwelle)} inputMode="decimal" hinweis={ti.schwelleHinweis} />
        <Auswahl name="indexSchwelleArt" label={ti.schwelleArt} wert={mv.indexSchwelleArt ?? undefined} leerText="–" optionen={(["PROZENT", "PUNKTE"] as const).map((a) => ({ wert: a, text: ti.schwelleArten[a] }))} />
        <Feld name="indexMindestabstandMonate" label={ti.mindestabstand} wert={mv.indexMindestabstandMonate === null ? null : String(mv.indexMindestabstandMonate)} inputMode="numeric" hinweis={ti.mindestabstandHinweis} />
      </Felder>
    </Formular>
  );
}
