import { EinspielFenster } from "@/components/einspielen/fenster";
import { texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";

/** Dasselbe Fenster wie Daten → Daten einspielen, ohne Navigation: Inhalt der Seitenleiste hinter dem Knopf oben. */
export default async function EinspielenFensterSeite({ searchParams }: PageProps<"/einspielen-fenster">) {
  const kontext = await pruefeZugriff("einspielen");
  const t = texte(kontext.mandant.sprache);
  return (
    <main>
      <h1 className="sr-only">{t.einspielen.titel}</h1>
      <p className="mb-4 text-sm text-slate-600">{t.einspielen.einleitung}</p>
      <EinspielFenster kontext={kontext} parameter={await searchParams} pfad="/einspielen-fenster" />
    </main>
  );
}
