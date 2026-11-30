import { texte } from "@/i18n";
import { lese } from "@/lib/dateispeicher";
import { findeRaum, protokolliere } from "@/lib/daten/transaktionsraum";

/**
 * Liefert ein im Transaktionsraum freigegebenes Dokument an die Gegenpartei aus (ohne Anmeldung, nur
 * mit gültigem Schlüssel). Jeder Abruf steht im Protokoll.
 */
export async function GET(_anfrage: Request, { params }: RouteContext<"/api/transaktion/[schluessel]/[dokumentId]">) {
  const { schluessel, dokumentId } = await params;
  const raum = await findeRaum(schluessel);
  if (!raum || raum.status !== "aktiv") return new Response(null, { status: 404 });
  const freigabe = await raum.db.transaktionsraumDokument.findFirst({
    where: { raumId: raum.id, dokumentId },
    select: { dokument: { select: { id: true, titel: true, dateiname: true, mimeType: true, speicherPfad: true } } },
  });
  if (!freigabe) return new Response(null, { status: 404 });
  const d = freigabe.dokument;
  const inhalt = await lese(d.speicherPfad).catch(() => null);
  if (!inhalt) return new Response(null, { status: 404 });
  await protokolliere(raum.db, raum.id, "DOKUMENT_GELADEN", texte(raum.mandant.sprache).transaktionen.gegenparteiWer, { dokumentId: d.id });
  await raum.db.transaktionsraum.update({ where: { id: raum.id }, data: { zuletztGenutzt: new Date() } });
  return new Response(new Uint8Array(inhalt), {
    headers: {
      "Content-Type": d.mimeType,
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(d.dateiname)}`,
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
    },
  });
}
