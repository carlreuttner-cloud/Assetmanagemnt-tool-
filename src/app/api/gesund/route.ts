import { basisDb } from "@/lib/db/client";

export const dynamic = "force-dynamic";

/** Betriebsprüfung für Reverse Proxy und Überwachung: App läuft und erreicht die Datenbank. Gibt keine Daten preis. */
export async function GET() {
  try {
    await basisDb.$queryRaw`SELECT 1`;
    return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ status: "fehler" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
