import { Formular } from "@/components/formular";
import { Feld, Felder } from "@/components/ui";
import type { Texte } from "@/i18n";
import { isoDatum } from "@/lib/datum";
import type { Formatierer } from "@/lib/format";
import { hausVerkaufSpeichern } from "./aktionen";

type Betrag = { toFixed(): string } | null;

/** Verkauf eines Hauses erfassen: nur Ausgangsdaten laut Kaufvertrag und Bankabrechnung. */
export function VerkaufFormular({
  t,
  f,
  haus,
}: {
  t: Texte;
  f: Formatierer;
  haus: {
    id: string;
    verkaufsdatum: Date | null;
    verkaufspreis: Betrag;
    verkaufskosten: Betrag;
    kreditabloese: Betrag;
    vorfaelligkeit: Betrag;
    kaeufer: string | null;
    verkaufQuelle: string | null;
  };
}) {
  const v = t.verkauf;
  return (
    <Formular aktion={hausVerkaufSpeichern.bind(null, haus.id)} absenden={v.speichern}>
      <Felder>
        <Feld name="verkaufsdatum" label={v.felder.verkaufsdatum} typ="date" wert={isoDatum(haus.verkaufsdatum)} hinweis={v.hinweise.verkaufsdatum} />
        <Feld name="verkaufspreis" label={v.felder.verkaufspreis} wert={f.eingabe(haus.verkaufspreis, 2)} inputMode="decimal" />
        <Feld name="verkaufskosten" label={v.felder.verkaufskosten} wert={f.eingabe(haus.verkaufskosten, 2)} inputMode="decimal" hinweis={v.hinweise.verkaufskosten} />
        <Feld name="kreditabloese" label={v.felder.kreditabloese} wert={f.eingabe(haus.kreditabloese, 2)} inputMode="decimal" hinweis={v.hinweise.kreditabloese} />
        <Feld name="vorfaelligkeit" label={v.felder.vorfaelligkeit} wert={f.eingabe(haus.vorfaelligkeit, 2)} inputMode="decimal" hinweis={v.hinweise.vorfaelligkeit} />
        <Feld name="kaeufer" label={v.felder.kaeufer} wert={haus.kaeufer} />
        <Feld name="verkaufQuelle" label={v.felder.verkaufQuelle} wert={haus.verkaufQuelle} breit hinweis={v.hinweise.verkaufQuelle} />
      </Felder>
    </Formular>
  );
}
