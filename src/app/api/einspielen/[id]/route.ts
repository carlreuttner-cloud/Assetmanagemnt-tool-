import { pruefeZugriff } from "@/lib/auth/kontext";
import { lese } from "@/lib/dateispeicher";

/** Liefert eine im Fenster „Daten einspielen“ abgelegte Datei zur Ansicht aus (nur die eigenen Dateien des Benutzers). */
export async function GET(_anfrage: Request, { params }: RouteContext<"/api/einspielen/[id]">) {
  const { id } = await params;
  const kontext = await pruefeZugriff("einspielen", "schreiben");
  const e = await kontext.db.eingang.findFirst({ where: { id, quelle: "FENSTER", hochgeladenVonId: kontext.benutzer.id }, select: { speicherPfad: true, mimeType: true, dateiname: true } });
  if (!e) return new Response(null, { status: 404 });
  const inhalt = await lese(e.speicherPfad).catch(() => null);
  if (!inhalt) return new Response(null, { status: 404 });
  // Nur PDF und Bilder im Browser anzeigen; Tabellen, Auszüge und Texte werden heruntergeladen.
  const anzeigen = e.mimeType === "application/pdf" || e.mimeType.startsWith("image/");
  return new Response(new Uint8Array(inhalt), {
    headers: {
      "Content-Type": e.mimeType,
      "Content-Disposition": `${anzeigen ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(e.dateiname)}`,
      "Cache-Control": "private, max-age=600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
