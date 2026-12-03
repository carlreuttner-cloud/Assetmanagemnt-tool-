import { Formular } from "@/components/formular";
import { Auswahl, Feld, Felder, Textfeld } from "@/components/ui";
import type { Texte } from "@/i18n";
import { isoDatum } from "@/lib/datum";
import type { Formatierer } from "@/lib/format";
import { RISIKEN, VERSICHERUNG_ARTEN, VERSICHERUNG_ZAHLWEISEN, type Risiko } from "@/lib/versicherung";
import { versicherungSpeichern } from "./aktionen";

type Zahl = { toFixed(): string } | null;

export type VersicherungStart = {
  id: string | null;
  hausId: string | null;
  gesellschaftId: string | null;
  art: string;
  bezeichnung: string | null;
  versicherer: string | null;
  makler: string | null;
  policennummer: string | null;
  versicherungsnehmer: string | null;
  beginn: Date | null;
  ablauf: Date | null;
  kuendigungsfristMonate: number | null;
  automatischeVerlaengerung: boolean | null;
  verlaengerungMonate: number;
  kuendigenZum: Date | null;
  gekuendigtZum: Date | null;
  versicherungssumme: Zahl;
  wert1914: Zahl;
  anpassungsfaktor: Zahl;
  selbstbehalt: Zahl;
  jahrespraemie: Zahl;
  zahlweise: string | null;
  mietausfallMonate: number | null;
  quelle: string | null;
  stand: Date | null;
  notiz: string | null;
} & Record<Risiko, boolean | null>;

const jaNeinWert = (w: boolean | null) => (w === null ? "" : w ? "ja" : "nein");

export function VersicherungFormular({
  start,
  t,
  f,
  haeuser,
  gesellschaften,
}: {
  start: VersicherungStart;
  t: Texte;
  f: Formatierer;
  haeuser: Array<{ id: string; name: string }>;
  gesellschaften: Array<{ id: string; name: string }>;
}) {
  const tv = t.versicherungen;
  const tf = tv.felder;
  const d = (x: Date | null) => (x ? isoDatum(x) : null);
  const z = (x: Zahl, stellen = 2) => (x == null ? null : f.eingabe(x.toFixed(), stellen));
  const jaNein = [
    { wert: "ja", text: t.allgemein.ja },
    { wert: "nein", text: t.allgemein.nein },
  ];
  return (
    <Formular aktion={versicherungSpeichern.bind(null, start.id)} absenden={tv.speichern}>
      <h3 className="text-sm font-semibold text-slate-700">{tv.abschnitte.police}</h3>
      <Felder>
        <Auswahl name="hausId" label={tf.haus} wert={start.hausId} leerText={tv.keinHaus} optionen={haeuser.map((h) => ({ wert: h.id, text: h.name }))} hinweis={tv.hausHinweis} />
        <Auswahl name="gesellschaftId" label={tf.gesellschaft} wert={start.gesellschaftId} leerText={tv.keineAuswahl} optionen={gesellschaften.map((g) => ({ wert: g.id, text: g.name }))} hinweis={tv.gesellschaftHinweis} />
        <Auswahl name="art" label={tf.art} wert={start.art} pflicht optionen={VERSICHERUNG_ARTEN.map((a) => ({ wert: a, text: tv.arten[a] }))} />
        <Feld name="bezeichnung" label={tf.bezeichnung} wert={start.bezeichnung} hinweis={tv.bezeichnungHinweis} />
        <Feld name="versicherer" label={tf.versicherer} wert={start.versicherer} pflicht />
        <Feld name="makler" label={tf.makler} wert={start.makler} />
        <Feld name="policennummer" label={tf.policennummer} wert={start.policennummer} />
        <Feld name="versicherungsnehmer" label={tf.versicherungsnehmer} wert={start.versicherungsnehmer} />
      </Felder>
      <h3 className="pt-2 text-sm font-semibold text-slate-700">{tv.abschnitte.laufzeit}</h3>
      <Felder>
        <Feld name="beginn" label={tf.beginn} typ="date" wert={d(start.beginn)} />
        <Feld name="ablauf" label={tf.ablauf} typ="date" wert={d(start.ablauf)} hinweis={tv.ablaufHinweis} />
        <Feld name="kuendigungsfristMonate" label={tf.kuendigungsfristMonate} wert={start.kuendigungsfristMonate?.toString()} inputMode="numeric" />
        <Auswahl name="automatischeVerlaengerung" label={tf.automatischeVerlaengerung} wert={jaNeinWert(start.automatischeVerlaengerung)} leerText={t.allgemein.unbekannt} optionen={jaNein} />
        <Feld name="verlaengerungMonate" label={tf.verlaengerungMonate} wert={String(start.verlaengerungMonate)} inputMode="numeric" />
        <Feld name="kuendigenZum" label={tf.kuendigenZum} typ="date" wert={d(start.kuendigenZum)} hinweis={tv.kuendigenZumHinweis} />
        <Feld name="gekuendigtZum" label={tf.gekuendigtZum} typ="date" wert={d(start.gekuendigtZum)} hinweis={tv.gekuendigtZumHinweis} />
      </Felder>
      <h3 className="pt-2 text-sm font-semibold text-slate-700">{tv.abschnitte.summe}</h3>
      <Felder>
        <Feld name="versicherungssumme" label={tf.versicherungssumme} wert={z(start.versicherungssumme)} inputMode="decimal" />
        <Feld name="wert1914" label={tf.wert1914} wert={z(start.wert1914)} inputMode="decimal" hinweis={tv.wert1914Hinweis} />
        <Feld name="anpassungsfaktor" label={tf.anpassungsfaktor} wert={z(start.anpassungsfaktor, 4)} inputMode="decimal" />
        <Feld name="selbstbehalt" label={tf.selbstbehalt} wert={z(start.selbstbehalt)} inputMode="decimal" />
        <Feld name="jahrespraemie" label={tf.jahrespraemie} wert={z(start.jahrespraemie)} inputMode="decimal" hinweis={tv.praemieHinweis} />
        <Auswahl name="zahlweise" label={tf.zahlweise} wert={start.zahlweise} leerText={t.allgemein.unbekannt} optionen={VERSICHERUNG_ZAHLWEISEN.map((w) => ({ wert: w, text: tv.zahlweisen[w] }))} />
      </Felder>
      <h3 className="pt-2 text-sm font-semibold text-slate-700">{tv.abschnitte.risiken}</h3>
      <Felder>
        {RISIKEN.map((r) => (
          <Auswahl key={r} name={r} label={tv.risiken[r]} wert={jaNeinWert(start[r])} leerText={t.allgemein.unbekannt} optionen={jaNein} />
        ))}
        <Feld name="mietausfallMonate" label={tf.mietausfallMonate} wert={start.mietausfallMonate?.toString()} inputMode="numeric" />
      </Felder>
      <h3 className="pt-2 text-sm font-semibold text-slate-700">{tv.abschnitte.quelle}</h3>
      <Felder>
        <Feld name="quelle" label={tf.quelle} wert={start.quelle} hinweis={tv.quelleHinweis} />
        <Feld name="stand" label={tf.stand} typ="date" wert={d(start.stand)} />
        <Textfeld name="notiz" label={tf.notiz} wert={start.notiz} />
      </Felder>
    </Formular>
  );
}

export const LEERE_POLICE: Omit<VersicherungStart, "hausId" | "gesellschaftId"> = {
  id: null,
  art: "WOHNGEBAEUDE",
  bezeichnung: null,
  versicherer: null,
  makler: null,
  policennummer: null,
  versicherungsnehmer: null,
  beginn: null,
  ablauf: null,
  kuendigungsfristMonate: null,
  automatischeVerlaengerung: null,
  verlaengerungMonate: 12,
  kuendigenZum: null,
  gekuendigtZum: null,
  versicherungssumme: null,
  wert1914: null,
  anpassungsfaktor: null,
  selbstbehalt: null,
  jahrespraemie: null,
  zahlweise: null,
  mietausfallMonate: null,
  quelle: null,
  stand: null,
  notiz: null,
  feuer: null,
  leitungswasser: null,
  sturmHagel: null,
  elementar: null,
  mietausfall: null,
};
