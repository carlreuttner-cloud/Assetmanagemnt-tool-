import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { lese } from "@/lib/dateispeicher";
import { sichererName } from "@/lib/datenraum";
import { zipPuffer, type ZipEintrag } from "@/lib/zip";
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
  if (format !== "pdf" && format !== "excel" && format !== "zip") return new Response(null, { status: 404 });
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
  if (format === "zip") {
    // Belege nur mit Leserecht für Dokumente; Dateien werden erneut mandantengebunden geladen.
    if (!inhalt.belege || !darf(kontext.rechte, "dokumente")) return new Response(null, { status: 404 });
    const marke = await ladeMarke(kontext, true);
    const dokumente = await kontext.db.dokument.findMany({ where: { id: { in: inhalt.belege.map((x) => x.id) } }, select: { id: true, speicherPfad: true, dateiname: true, erstelltAm: true } });
    const jeId = new Map(dokumente.map((d) => [d.id, d]));
    const jetzt = new Date();
    const eintraege: ZipEintrag[] = [
      { pfad: `${sichererName(name)}.pdf`, datum: jetzt, komprimieren: false, inhalt: async () => berichtPdf(inhalt, status, t, f, marke) },
      { pfad: `${sichererName(name)}.xlsx`, datum: jetzt, komprimieren: false, inhalt: async () => berichtExcel(inhalt, status, t, f) },
      ...inhalt.belege.flatMap((b) => {
        const d = jeId.get(b.id);
        if (!d) return [];
        const endung = d.dateiname.includes(".") ? d.dateiname.slice(d.dateiname.lastIndexOf(".")) : "";
        return [{ pfad: `${t.berichtswesen.belegOrdner}/${sichererName(`${b.nummer} ${b.titel}`)}${endung}`, datum: d.erstelltAm, komprimieren: false, inhalt: async () => new Uint8Array(await lese(d.speicherPfad)) }];
      }),
    ];
    const zip = await zipPuffer(eintraege);
    return new Response(new Uint8Array(zip), { headers: { ...kopf, "Content-Type": "application/zip", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`${name}.zip`)}` } });
  }
  const xlsx = await berichtExcel(inhalt, status, t, f);
  return new Response(new Uint8Array(xlsx), {
    headers: { ...kopf, "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`${name}.xlsx`)}` },
  });
}
