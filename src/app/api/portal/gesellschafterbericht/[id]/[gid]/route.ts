import { pruefeZugriff } from "@/lib/auth/kontext";
import { fassungWord } from "@/lib/daten/gesellschafterbericht";
import { portalGesellschafterbericht } from "@/lib/daten/portal";

/**
 * Eigene Fassung eines freigegebenen Gesellschafterberichts im Investorenportal (Word). Ein Investor
 * bekommt nur das eigene, verknüpfte Kapitalkonto; bei Vorschau durch Mitarbeiter: ?als=<Mitgliedschaft>.
 */
export async function GET(anfrage: Request, { params }: RouteContext<"/api/portal/gesellschafterbericht/[id]/[gid]">) {
  const { id, gid } = await params;
  const kontext = await pruefeZugriff("investorenportal");
  const x = await portalGesellschafterbericht(kontext, id, gid, new URL(anfrage.url).searchParams.get("als") ?? undefined);
  if (!x) return new Response(null, { status: 404 });
  const { datei, name } = await fassungWord(kontext, x.bericht, x.fassung);
  return new Response(new Uint8Array(datei), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
