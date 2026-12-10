import { texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { stammdatenVorlage } from "@/lib/excel/stammdaten";

/** Leere Excel-Vorlage für die Stammdaten-Ersteinrichtung (enthält keine Daten des Mandanten). */
export async function GET() {
  const kontext = await pruefeZugriff("einspielen", "schreiben");
  const t = texte(kontext.mandant.sprache);
  const daten = await stammdatenVorlage(t);
  const datei = `${t.stammdaten.vorlage.dateiname}.xlsx`;
  return new Response(Buffer.from(daten), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${datei}"; filename*=UTF-8''${encodeURIComponent(datei)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
