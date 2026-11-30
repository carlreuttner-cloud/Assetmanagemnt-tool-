/** Kleines Stift-Symbol neben einer Zahl mit Notizen (ohne Server-Aktionen, damit überall einbindbar). */
import Link from "next/link";
import { fuelle, type Texte } from "@/i18n";
import { istNotizZahl, type NotizArt } from "@/lib/notizen";

/** Angaben für das kleine Notiz-Symbol neben einer Zahl. */
export type ZahlNotizen = { art: NotizArt; id: string; anzahl: Record<string, number>; schreiben: boolean };

export function zaehleJeZahl(notizen: Array<{ zahl: string | null }>): Record<string, number> {
  const anzahl: Record<string, number> = {};
  for (const n of notizen) if (n.zahl) anzahl[n.zahl] = (anzahl[n.zahl] ?? 0) + 1;
  return anzahl;
}

/** Kleines Symbol neben einer Zahl: zeigt die Anzahl der Notizen, führt zur Liste bzw. zum Anlegen. */
export function NotizSymbol({ zahl, n, t }: { zahl: string; n: ZahlNotizen | undefined; t: Texte }) {
  if (!n || !istNotizZahl(zahl)) return null;
  const anzahl = n.anzahl[zahl] ?? 0;
  if (anzahl === 0 && !n.schreiben) return null;
  const tn = t.notizen;
  const titel = anzahl > 0 ? fuelle(tn.symbolAnzahl, { anzahl, zahl: tn.zahlen[zahl] }) : fuelle(tn.symbolNeu, { zahl: tn.zahlen[zahl] });
  return (
    <Link
      href={`/notizen?o=${n.art}:${n.id}&z=${zahl}`}
      title={titel}
      aria-label={titel}
      data-notiz-symbol={zahl}
      data-sortierung-ignorieren
      className={`ml-1 inline-block align-middle text-xs font-normal no-underline print:hidden ${anzahl > 0 ? "text-amber-700 hover:text-amber-900" : "text-slate-300 hover:text-slate-700"}`}
    >
      ✎{anzahl > 0 ? anzahl : ""}
    </Link>
  );
}

