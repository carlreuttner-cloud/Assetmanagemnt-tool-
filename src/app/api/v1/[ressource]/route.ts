import { texte } from "@/i18n";
import { erlaubteRessourcen, json, MAX_ANZAHL, RESSOURCEN } from "@/lib/api/v1";
import { kontextAusSchluessel } from "@/lib/auth/api-schluessel";

/** Liest eine Ressource seitenweise (?seite=1&anzahl=100), nur im Datenumfang des Schlüssel-Inhabers. */
export async function GET(anfrage: Request, { params }: RouteContext<"/api/v1/[ressource]">) {
  const { ressource } = await params;
  const kontext = await kontextAusSchluessel(anfrage);
  if (!kontext) return json(401, { fehler: texte("de-DE").api.ungueltig });
  const t = texte(kontext.mandant.sprache).api;
  const r = Object.hasOwn(RESSOURCEN, ressource) ? RESSOURCEN[ressource] : undefined;
  if (!r) return json(404, { fehler: t.unbekannt });
  if (!erlaubteRessourcen(kontext).includes(ressource)) return json(403, { fehler: t.keinRecht });
  const sp = new URL(anfrage.url).searchParams;
  const seite = Math.max(1, Math.floor(Number(sp.get("seite") ?? 1)) || 1);
  const anzahl = Math.min(MAX_ANZAHL, Math.max(1, Math.floor(Number(sp.get("anzahl") ?? 100)) || 100));
  const { daten, gesamt } = await r.abruf(kontext, { skip: (seite - 1) * anzahl, take: anzahl });
  return json(200, { ressource, seite, anzahl, gesamt, abgerufenAm: new Date().toISOString(), daten });
}
