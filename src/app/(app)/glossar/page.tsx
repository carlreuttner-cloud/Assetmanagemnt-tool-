import { Karte, Seitenkopf, Tabelle } from "@/components/ui";
import { texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import type { GlossarBegriff } from "@/components/herleitung";

/** Zentrales Glossar: alle Fachbegriffe und Abkürzungen aus `t.glossar`, dieselben Texte wie beim ⓘ in den Ansichten. */
export default async function GlossarSeite() {
  const kontext = await pruefeZugriff("uebersicht");
  const t = texte(kontext.mandant.sprache);
  const begriffe = (Object.keys(t.glossar).filter((k) => k !== "titel") as GlossarBegriff[])
    .map((k) => ({ k, ...t.glossar[k] }))
    .sort((a, b) => a.kurz.localeCompare(b.kurz, "de-DE"));
  return (
    <div className="space-y-6">
      <Seitenkopf titel={t.navigation.glossar} beschreibung={t.seiten.glossar} />
      <Karte>
        <Tabelle>
          <thead>
            <tr>
              <th>{t.glossarSeite.begriff}</th>
              <th>{t.glossarSeite.erklaerung}</th>
            </tr>
          </thead>
          <tbody>
            {begriffe.map((b) => (
              <tr key={b.k} id={b.k} data-glossar={b.k}>
                <td className="align-top font-medium whitespace-nowrap">{b.kurz}</td>
                <td className="whitespace-normal text-slate-700">{b.lang}</td>
              </tr>
            ))}
          </tbody>
        </Tabelle>
      </Karte>
    </div>
  );
}
