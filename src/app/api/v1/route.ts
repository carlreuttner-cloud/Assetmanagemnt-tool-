import { texte } from "@/i18n";
import { erlaubteRessourcen, json, MAX_ANZAHL } from "@/lib/api/v1";
import { kontextAusSchluessel } from "@/lib/auth/api-schluessel";

/** Übersicht der Lese-API: welche Ressourcen der Schlüssel lesen darf. */
export async function GET(anfrage: Request) {
  const kontext = await kontextAusSchluessel(anfrage);
  if (!kontext) return json(401, { fehler: texte("de-DE").api.ungueltig });
  const t = texte(kontext.mandant.sprache).api;
  return json(200, {
    version: 1,
    mandant: kontext.mandant.name,
    nurLesen: true,
    maxAnzahl: MAX_ANZAHL,
    ressourcen: erlaubteRessourcen(kontext).map((name) => ({ name, pfad: `/api/v1/${name}`, beschreibung: t.ressourcen[name as keyof typeof t.ressourcen] ?? null })),
    hinweis: t.hinweis,
  });
}
