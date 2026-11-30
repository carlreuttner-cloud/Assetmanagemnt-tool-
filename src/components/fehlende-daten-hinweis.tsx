/**
 * Kurzer Hinweis „Fehlende Daten“ auf Haus- und Gesellschaftsseiten mit Link zur Übersicht
 * (Server-Komponente; lädt die Lücken des Objekts selbst).
 */
import Link from "next/link";
import { fuelle, type Texte } from "@/i18n";
import type { Kontext } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { ladeFehlendeDaten } from "@/lib/daten/fehlende-daten";
import { heute } from "@/lib/datum";
import { stufe } from "@/lib/fehlende-daten";

export async function FehlendeDatenHinweis({ kontext, t, filter }: { kontext: Kontext; t: Texte; filter: { gesellschaftId: string } | { hausId: string } }) {
  if (!darf(kontext.rechte, "uebersicht")) return null;
  const { liste } = await ladeFehlendeDaten(kontext, heute(), filter);
  if (liste.length === 0) return null;
  const tf = t.fehlendeDaten;
  const hoch = liste.filter((w) => stufe(w.feld) === "hoch").length;
  const q = "gesellschaftId" in filter ? `g=${encodeURIComponent(filter.gesellschaftId)}` : `h=${encodeURIComponent(filter.hausId)}`;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900" data-fehlende-daten data-nicht-drucken>
      <strong>{tf.karte}:</strong>
      <span>{fuelle(tf.karteHinweis, { anzahl: liste.length, hoch })}</span>
      <Link href={`/fehlende-daten?${q}`} className="font-medium underline">
        {tf.alleAnzeigen}
      </Link>
    </div>
  );
}
