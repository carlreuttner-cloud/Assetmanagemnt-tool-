import { getKontext } from "@/lib/auth/kontext";
import { lese } from "@/lib/dateispeicher";

/** Logo des aktiven Mandanten für angemeldete Benutzer (Portal, Einstellungen). Keine fachlichen Daten. */
export async function GET() {
  const kontext = await getKontext();
  const m = await kontext.db.mandantmarke.findFirst({ select: { logoPfad: true, logoMime: true } });
  if (!m?.logoPfad || !m.logoMime) return new Response(null, { status: 404 });
  const inhalt = await lese(m.logoPfad).catch(() => null);
  if (!inhalt) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(inhalt), {
    headers: { "Content-Type": m.logoMime, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" },
  });
}
