import { texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { erlaubt } from "@/lib/daten/portfolio";
import { versicherungVorlage } from "@/lib/excel/versicherungen";

/** Leere Excel-Vorlage für den Import vieler Policen (mit Liste der sichtbaren Häuser). */
export async function GET() {
  const kontext = await pruefeZugriff("haeuser", "schreiben");
  const t = texte(kontext.mandant.sprache);
  const sicht = await sichtbarkeit(kontext);
  const [haeuser, gesellschaften] = await Promise.all([
    kontext.db.haus.findMany({ where: { id: erlaubt(sicht.hausIds), gesellschaftId: erlaubt(sicht.gesellschaftIds) }, orderBy: { bezeichnung: "asc" }, select: { id: true, bezeichnung: true, gesellschaftId: true } }),
    kontext.db.gesellschaft.findMany({ where: { id: erlaubt(sicht.gesellschaftIds) }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const daten = await versicherungVorlage(t, { haeuser, gesellschaften });
  const datei = `${t.versicherungen.import.dateiname}.xlsx`;
  return new Response(Buffer.from(daten), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${datei}"; filename*=UTF-8''${encodeURIComponent(datei)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
