"use server";

import { notFound, redirect } from "next/navigation";
import { texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { rechneRegler, stelleKiFrage, type ReglerErgebnis } from "@/lib/daten/ki-fragen";
import { EingabeFehler, formularLeser, fuehreAus, type AktionsErgebnis } from "@/lib/formular";
import { formatierer } from "@/lib/format";
import { dezimal, type Decimal } from "@/lib/geld";
import { KI_FRAGE_MAX, REGLER_ARTEN, type ReglerArt } from "@/lib/ki-antwort";
import { kiModus } from "@/lib/ki-claude";

/** Stellt eine Frage (nur auf Knopfdruck) und speichert Daten und Antwort, auch im Fehlerfall. */
export async function frageStellen(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  let ziel: string | null = null;
  const ergebnis = await fuehreAus(async () => {
    const kontext = await pruefeZugriff("kiAssistent", "schreiben");
    const t = texte(kontext.mandant.sprache);
    const tf = t.kiFragen;
    const f = formatierer(kontext.mandant);
    const modus = kiModus();
    if (modus === "aus") throw new EingabeFehler(t.ki.nichtKonfiguriert);
    const frage = formularLeser(fd, kontext.mandant.sprache).text("frage")?.slice(0, KI_FRAGE_MAX).trim();
    if (!frage) throw new EingabeFehler(tf.fehlerLeer);

    ziel = await stelleKiFrage(kontext, t, f, frage);
  });
  if (ergebnis.fehler || !ziel) return ergebnis;
  redirect(`/ki-fragen/${ziel}`);
}

export async function frageLoeschen(id: string): Promise<AktionsErgebnis> {
  const ergebnis = await fuehreAus(async () => {
    const kontext = await pruefeZugriff("kiAssistent", "schreiben");
    const frage = await kontext.db.kiFrage.findFirst({ where: { id, benutzerId: kontext.benutzer.id }, select: { id: true } });
    if (!frage) notFound();
    await kontext.db.kiFrage.delete({ where: { id } });
  });
  if (ergebnis.fehler) return ergebnis;
  redirect("/ki-fragen");
}

const GRENZEN: Record<ReglerArt, [number, number]> = { mietsteigerung: [-10, 15], mietausfall: [0, 100], zinsVariabelPP: [-5, 10], anschlusszins: [0, 15] };

/** Was-wäre-wenn: rechnet im Code mit den Werten der Regler (heutige Daten, sichtbare Objekte). */
export async function reglerRechnen(objekt: string, werte: Partial<Record<ReglerArt, string | null>>): Promise<{ ergebnis: ReglerErgebnis | null }> {
  const kontext = await pruefeZugriff("kiAssistent");
  const zahlen: Partial<Record<ReglerArt, Decimal>> = {};
  for (const art of REGLER_ARTEN) {
    const roh = werte[art];
    if (roh == null || roh === "" || !/^-?\d+(\.\d+)?$/.test(roh)) continue;
    const [min, max] = GRENZEN[art];
    const d = dezimal(roh);
    if (d.lessThan(min) || d.greaterThan(max)) continue;
    zahlen[art] = d;
  }
  return { ergebnis: await rechneRegler(kontext, String(objekt).slice(0, 10).toUpperCase(), zahlen) };
}
