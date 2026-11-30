import { pruefeZugriff } from "@/lib/auth/kontext";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { lese } from "@/lib/dateispeicher";
import { vorlagenFilter } from "@/lib/daten/vorlagen";

const TYP = { PDF: "application/pdf", DOCX: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", XLSX: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" } as const;

/** Originaldatei einer Berichtsvorlage; nur mit Schreibrecht für Berichte und nur sichtbare Vorlagen. */
export async function GET(_anfrage: Request, { params }: RouteContext<"/api/berichtsvorlagen/[id]">) {
  const { id } = await params;
  const kontext = await pruefeZugriff("berichte", "schreiben");
  const sicht = await sichtbarkeit(kontext);
  const v = await kontext.db.berichtsvorlage.findFirst({ where: { id, ...vorlagenFilter(sicht) }, select: { speicherPfad: true, dateiname: true, format: true } });
  if (!v) return new Response(null, { status: 404 });
  const daten = await lese(v.speicherPfad);
  return new Response(new Uint8Array(daten), {
    headers: { "Content-Type": TYP[v.format], "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(v.dateiname)}`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}
