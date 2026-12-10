"use server";

import { redirect } from "next/navigation";
import { texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { importFilter, rueckgaengigRechte } from "@/lib/daten/importprotokoll";
import { macheImportRueckgaengig } from "@/lib/daten/rueckgaengig";
import { EingabeFehler, fuehreAus, type AktionsErgebnis } from "@/lib/formular";
import type { Entscheidung } from "@/lib/import/rueckgaengig";

/** „Diesen Import rückgängig machen“ mit den Entscheidungen je Konflikt (Feld `entscheidung:<Schlüssel>`). */
export async function importRueckgaengig(vorgangId: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  let neu: string | null = null;
  const ergebnis = await fuehreAus(async () => {
    const kontext = await pruefeZugriff("import", "schreiben");
    const t = texte(kontext.mandant.sprache);
    const v = await kontext.db.importvorgang.findFirst({ where: { AND: [{ id: vorgangId }, importFilter(await sichtbarkeit(kontext))] }, select: { id: true, art: true } });
    if (!v) throw new EingabeFehler(t.importprotokoll.nichtGefunden);
    const tabellen = await kontext.db.aenderungsprotokoll.groupBy({ by: ["tabelle"], where: { importvorgangId: v.id } });
    if (!rueckgaengigRechte(v.art, tabellen.map((x) => x.tabelle)).every((b) => darf(kontext.rechte, b, "schreiben"))) throw new EingabeFehler(t.importprotokoll.keinRecht);
    const entscheidungen: Record<string, Entscheidung> = {};
    for (const [k, w] of fd.entries()) {
      if (k.startsWith("entscheidung:") && (w === "zuruecksetzen" || w === "lassen")) entscheidungen[k.slice("entscheidung:".length)] = w;
    }
    neu = await macheImportRueckgaengig(kontext, v.id, entscheidungen, t);
  });
  if (neu) redirect(`/importe/${neu}`);
  return ergebnis;
}
