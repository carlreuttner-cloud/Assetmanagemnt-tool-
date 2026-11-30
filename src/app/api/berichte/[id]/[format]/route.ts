import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { exportErlaubt, type BerichtInhalt } from "@/lib/bericht";
import { ladeMarke } from "@/lib/daten/branding";
import { berichtFilter } from "@/lib/daten/quartalsbericht";
import { berichtExcel } from "@/lib/excel/bericht";
import { formatierer } from "@/lib/format";
import { berichtPdf } from "@/lib/pdf/bericht";

/**
 * Export eines archivierten Berichts als PDF oder Excel, erzeugt aus dem eingefrorenen Inhalt.
 * Nur sichtbare Berichte und erst nach der Vier-Augen-Freigabe.
 */
export async function GET(_anfrage: Request, { params }: RouteContext<"/api/berichte/[id]/[format]">) {
  const { id, format } = await params;
  if (format !== "pdf" && format !== "excel") return new Response(null, { status: 404 });
  const kontext = await pruefeZugriff("berichte");
  const sicht = await sichtbarkeit(kontext);
  const b = await kontext.db.bericht.findFirst({ where: { id, ...berichtFilter(kontext.rolle, sicht.gesellschaftIds) } });
  if (!b) return new Response(null, { status: 404 });
  const t = texte(kontext.mandant.sprache);
  if (!exportErlaubt(b.status)) return new Response(t.berichtswesen.exportGesperrt, { status: 403 });
  const f = formatierer(kontext.mandant);
  const inhalt = b.inhalt as unknown as BerichtInhalt;
  const status = { status: b.status, freigegebenVon: b.freigegebenVonName, freigegebenAm: b.freigegebenAm };
  const name = fuelle(t.berichtswesen.dateiname, { art: inhalt.titel, umfang: inhalt.umfang, datum: inhalt.stichtag }).replace(/[\\/:*?"<>|]/g, " ");
  const kopf = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  if (format === "pdf") {
    const pdf = await berichtPdf(inhalt, status, t, f, await ladeMarke(kontext, true));
    return new Response(new Uint8Array(pdf), { headers: { ...kopf, "Content-Type": "application/pdf", "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(`${name}.pdf`)}` } });
  }
  const xlsx = await berichtExcel(inhalt, status, t, f);
  return new Response(new Uint8Array(xlsx), {
    headers: { ...kopf, "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`${name}.xlsx`)}` },
  });
}
