import "server-only";
import { fuelle, texte } from "@/i18n";
import type { Kontext } from "@/lib/auth/kontext";
import { exportErlaubt, type BerichtInhalt } from "@/lib/bericht";
import { mitFassung, type GesellschafterFassung } from "@/lib/analyse/gesellschafterbericht";
import { lese } from "@/lib/dateispeicher";
import { berichtDocx } from "@/lib/docx/bericht";
import { dateiName } from "@/lib/export";
import { formatierer } from "@/lib/format";
import { entpackeZip } from "@/lib/zip";
import { ladeMitTexten } from "./analyse";
import { ladeMarke } from "./branding";

/** Bericht mit Status, wie ihn die Word-Ausgabe braucht */
export interface FassungBericht {
  id: string;
  status: "ENTWURF" | "FREIGEGEBEN" | "VERWORFEN";
  inhalt: unknown;
  freigegebenVonName: string | null;
  freigegebenAm: Date | null;
}

/**
 * Word-Datei der Fassung eines Gesellschafters: der ganze Bericht aus dem eingefrorenen Inhalt und den
 * Texten in der App, im Abschnitt „Kapitalkonten“ nur das eigene Konto. Nicht aus einer hochgeladenen
 * Endfassung (dort lassen sich die Konten nicht sicher trennen). Rechte prüft der Aufrufer.
 */
export async function fassungWord(kontext: Kontext, b: FassungBericht, fassung: GesellschafterFassung): Promise<{ datei: Uint8Array; name: string }> {
  const t = texte(kontext.mandant.sprache);
  const f = formatierer(kontext.mandant);
  const mitTexten = await ladeMitTexten(kontext, b.id, b.inhalt as BerichtInhalt);
  const inhalt = mitFassung(mitTexten, fassung, fuelle(t.analysen.gesellschafterbericht.fassungen.fuer, { name: fassung.name }));
  const marke = await ladeMarke(kontext, true);
  const vorlageId = inhalt.analyse?.wordVorlageId;
  const vorlage = vorlageId ? await kontext.db.berichtsvorlage.findFirst({ where: { id: vorlageId, format: "DOCX" }, select: { speicherPfad: true } }) : null;
  const status = { status: b.status, freigegebenVon: b.freigegebenVonName, freigegebenAm: b.freigegebenAm };
  const datei = await berichtDocx(inhalt, status, t, f, vorlage ? entpackeZip(new Uint8Array(await lese(vorlage.speicherPfad))) : null, marke);
  const name = dateiName(`${inhalt.titel} ${mitTexten.umfang} ${fassung.name}${exportErlaubt(b.status) ? "" : ` ${t.berichtswesen.entwurf}`}`, inhalt.stichtag, "docx");
  return { datei, name };
}

/** Fassungen eines Berichts (leer, wenn keine eingefroren sind) */
export function fassungenVon(inhalt: unknown): GesellschafterFassung[] {
  return (inhalt as BerichtInhalt | null)?.gesellschafterFassungen ?? [];
}

/**
 * Gesellschafterberichte im Investorenportal: nur freigegebene, nur Fassungen der Kapitalkonten, die
 * heute mit der Mitgliedschaft verknüpft sind (`kontoIds`), und nur Berichte, deren Gesellschaften alle
 * der Mitgliedschaft zugewiesen sind (keine fremden Gesellschaften im Bericht).
 */
export async function portalGesellschafterberichte(kontext: Kontext, zugewiesen: string[], kontoIds: string[]) {
  if (kontoIds.length === 0) return [];
  const erlaubt = new Set(zugewiesen);
  const konten = new Set(kontoIds);
  const berichte = await kontext.db.bericht.findMany({
    where: { art: "GESELLSCHAFTERBERICHT", status: "FREIGEGEBEN" },
    orderBy: [{ stichtag: "desc" }, { erstelltAm: "desc" }],
    take: 100,
    select: { id: true, titel: true, stichtag: true, freigegebenAm: true, freigegebenVonName: true, status: true, inhalt: true },
  });
  return berichte.flatMap((b) => {
    const inhalt = b.inhalt as unknown as BerichtInhalt;
    if (!inhalt.analyse || !inhalt.analyse.gesellschaften.every((g) => erlaubt.has(g.id))) return [];
    return fassungenVon(inhalt)
      .filter((x) => konten.has(x.id))
      .map((x) => ({ bericht: b, fassung: x, untertitel: inhalt.untertitel ?? "" }));
  });
}
