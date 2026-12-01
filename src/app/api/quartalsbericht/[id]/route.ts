import { ladeMarke } from "@/lib/daten/branding";
import { fuelle, texte } from "@/i18n";
import { getKontext, pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { portalBerichtFilter } from "@/lib/daten/portal";
import { quartalsberichtFilter } from "@/lib/daten/quartalsbericht";
import { formatierer } from "@/lib/format";
import { quartalsberichtPdf } from "@/lib/pdf/quartalsbericht";
import type { QuartalsberichtInhalt } from "@/lib/quartalsbericht";

/** Quartalsbericht als PDF aus dem eingefrorenen Inhalt (Investoren nur freigegebene Berichte). */
export async function GET(anfrage: Request, { params }: RouteContext<"/api/quartalsbericht/[id]">) {
  const { id } = await params;
  const parameter = new URL(anfrage.url).searchParams;
  const portal = parameter.has("portal") || !darf((await getKontext()).rechte, "berichte");
  const kontext = await pruefeZugriff(portal ? "investorenportal" : "berichte");
  const where = portal ? await portalBerichtFilter(kontext, parameter.get("als") ?? undefined, id) : await quartalsberichtFilter(kontext, id);
  const b = await kontext.db.quartalsbericht.findFirst({ where, select: { inhalt: true, status: true, kommentar: true, freigegebenVonName: true, freigegebenAm: true } });
  if (!b) return new Response(null, { status: 404 });
  const t = texte(kontext.mandant.sprache);
  const f = formatierer(kontext.mandant);
  const inhalt = b.inhalt as unknown as QuartalsberichtInhalt;
  const freigabe = b.freigegebenAm ? fuelle(t.quartalsbericht.freigegebenVon, { name: b.freigegebenVonName ?? "", datum: f.datumZeit(b.freigegebenAm) }) : null;
  const pdf = await quartalsberichtPdf(inhalt, { status: b.status, kommentar: b.kommentar, freigabe }, t, f, await ladeMarke(kontext, true));
  const name = fuelle(t.quartalsbericht.dateiname, { umfang: inhalt.umfang.name, quartal: inhalt.quartal, jahr: inhalt.jahr });
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
