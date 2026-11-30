import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { pruefeZugriff } from "@/lib/auth/kontext";

/** Liefert die Funktionsübersicht (docs/Funktionsuebersicht.pdf) für angemeldete Benutzer mit Zugriff auf die Übersicht. */
export async function GET() {
  await pruefeZugriff("uebersicht");
  const pdf = await readFile(join(process.cwd(), "docs", "Funktionsuebersicht.pdf")).catch(() => null);
  if (!pdf) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": "inline; filename=\"Funktionsuebersicht.pdf\"",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
