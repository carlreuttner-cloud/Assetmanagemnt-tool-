"use client";

import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { knopfKlasse } from "@/components/klassen";
import { useNavigation } from "@/components/navigation-kontext";

/**
 * Fehlerzustand einer Ansicht: erklärt, dass nichts geändert wurde, bietet „Erneut versuchen“ (lädt die
 * Seite neu vom Server) und den Weg zur Übersicht. Texte kommen über den Navigations-Kontext aus dem Layout.
 */
export default function Fehler({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const t = useNavigation()?.texte.fehler;
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div role="alert" className="mx-auto mt-8 max-w-prose rounded-xl border border-red-200 bg-white p-6" data-fehler>
      <div className="flex items-start gap-3">
        <TriangleAlert aria-hidden className="mt-0.5 size-6 shrink-0 text-red-600" />
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-slate-900">{t?.fehlerTitel ?? "Error"}</h1>
          {t && <p className="mt-2 text-slate-600">{t.fehlerText}</p>}
          {error.digest && (
            <p className="mt-2 text-sm text-slate-500">
              {t?.fehlerNummer ?? "Digest"}: <code className="font-mono">{error.digest}</code>
            </p>
          )}
          <div className="mt-6 flex flex-wrap gap-3">
            <button type="button" onClick={() => retry()} className={knopfKlasse()}>
              {t?.erneut ?? "Retry"}
            </button>
            <Link href="/" className={knopfKlasse("sekundaer")}>
              {t?.zurStart ?? "/"}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
