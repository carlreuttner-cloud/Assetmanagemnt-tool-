import { texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { exportErlaubt } from "@/lib/bericht";
import { sichererName } from "@/lib/datenraum";
import { fassungenVon, fassungWord } from "@/lib/daten/gesellschafterbericht";
import { archivFilter } from "@/lib/daten/quartalsbericht";
import { dateiName } from "@/lib/export";
import { zipPuffer } from "@/lib/zip";

const WORD = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/**
 * Gesellschafterbericht als Word je Gesellschafter (`gid` = Kapitalkonto) oder alle Fassungen als ZIP
 * (`gid` = „alle“). Nur Admin und Mitarbeiter (Archivfilter); im Entwurf nur mit Schreibrecht und mit
 * Wasserzeichen wie das Word des ganzen Berichts. Verschickt nichts.
 */
export async function GET(_anfrage: Request, { params }: RouteContext<"/api/berichte/[id]/gesellschafter/[gid]">) {
  const { id, gid } = await params;
  const kontext = await pruefeZugriff("berichte");
  const sicht = await sichtbarkeit(kontext);
  const b = await kontext.db.bericht.findFirst({
    where: { id, art: "GESELLSCHAFTERBERICHT", ...archivFilter(kontext.rolle, sicht.gesellschaftIds) },
    select: { id: true, status: true, inhalt: true, freigegebenVonName: true, freigegebenAm: true, titel: true, stichtag: true },
  });
  if (!b) return new Response(null, { status: 404 });
  const t = texte(kontext.mandant.sprache);
  if (b.status === "VERWORFEN" || (!exportErlaubt(b.status) && !darf(kontext.rechte, "berichte", "schreiben"))) return new Response(t.berichtswesen.exportGesperrt, { status: 403 });
  const fassungen = fassungenVon(b.inhalt);
  const kopf = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  if (gid === "alle") {
    if (fassungen.length === 0) return new Response(null, { status: 404 });
    const jetzt = new Date();
    const zip = await zipPuffer(
      fassungen.map((x, i) => ({
        pfad: `${String(i + 1).padStart(2, "0")} ${sichererName(`${x.name} ${x.gesellschaft}`)}.docx`,
        datum: jetzt,
        komprimieren: true,
        inhalt: async () => (await fassungWord(kontext, b, x)).datei,
      })),
    );
    const name = dateiName(`${b.titel} ${t.analysen.gesellschafterbericht.fassungen.titel}${exportErlaubt(b.status) ? "" : ` ${t.berichtswesen.entwurf}`}`, (b.stichtag as Date).toISOString().slice(0, 10), "zip");
    return new Response(new Uint8Array(zip), { headers: { ...kopf, "Content-Type": "application/zip", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}` } });
  }
  const fassung = fassungen.find((x) => x.id === gid);
  if (!fassung) return new Response(null, { status: 404 });
  const { datei, name } = await fassungWord(kontext, b, fassung);
  return new Response(new Uint8Array(datei), { headers: { ...kopf, "Content-Type": WORD, "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}` } });
}
