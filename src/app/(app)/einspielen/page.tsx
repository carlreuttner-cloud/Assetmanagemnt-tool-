import { EinspielFenster } from "@/components/einspielen/fenster";
import { Seitenkopf } from "@/components/ui";
import { texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";

/** Daten → Daten einspielen: ein Fenster für alle Dateien (dasselbe öffnet der Knopf oben als Seitenleiste). */
export default async function EinspielenSeite({ searchParams }: PageProps<"/einspielen">) {
  const kontext = await pruefeZugriff("einspielen");
  const t = texte(kontext.mandant.sprache);
  return (
    <div className="max-w-6xl">
      <Seitenkopf titel={t.einspielen.titel} beschreibung={t.einspielen.einleitung} />
      <EinspielFenster kontext={kontext} parameter={await searchParams} pfad="/einspielen" />
    </div>
  );
}
