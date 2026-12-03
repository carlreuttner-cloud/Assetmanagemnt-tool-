import { texte } from "@/i18n";

/**
 * Ladeanzeige (loading.tsx): graue Platzhalter in der Form der Seite, damit beim Seitenwechsel sofort
 * etwas erscheint. Pulsiert nur ohne „Bewegung reduzieren“. Zeigt keine Zahlen.
 */
const BLOCK = "rounded-md bg-slate-200/70 motion-safe:animate-pulse";

function Kopf() {
  return (
    <div className="mb-8 space-y-3">
      <div className={`${BLOCK} h-8 w-64 max-w-full`} />
      <div className={`${BLOCK} h-4 w-[32rem] max-w-full`} />
    </div>
  );
}

function KachelPlatz() {
  return (
    <div className="kacheln">
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="rounded-xl border border-slate-200 bg-white p-5">
          <div className={`${BLOCK} h-4 w-28`} />
          <div className={`${BLOCK} mt-3 h-8 w-36`} />
          <div className={`${BLOCK} mt-3 h-3 w-24`} />
        </div>
      ))}
    </div>
  );
}

function KartePlatz({ zeilen = 6, diagramm = false }: { zeilen?: number; diagramm?: boolean }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <div className={`${BLOCK} mb-4 h-5 w-48`} />
      {diagramm ? (
        <div className={`${BLOCK} h-56 w-full`} />
      ) : (
        <div className="space-y-3">
          {Array.from({ length: zeilen }, (_, i) => (
            <div key={i} className={`${BLOCK} h-4`} style={{ width: `${100 - ((i * 13) % 35)}%` }} />
          ))}
        </div>
      )}
    </div>
  );
}

export function Skelett({ art = "standard" }: { art?: "standard" | "auswertung" | "tabelle" }) {
  return (
    <div role="status" aria-live="polite" aria-busy="true" data-skelett>
      <span className="sr-only">{texte().zustand.laedt}</span>
      <Kopf />
      <div className="space-y-8">
        {art !== "tabelle" && <KachelPlatz />}
        {art === "auswertung" ? (
          <div className="grid gap-8 xl:grid-cols-2">
            <KartePlatz diagramm />
            <KartePlatz diagramm />
          </div>
        ) : (
          <KartePlatz zeilen={art === "tabelle" ? 10 : 6} />
        )}
      </div>
    </div>
  );
}
