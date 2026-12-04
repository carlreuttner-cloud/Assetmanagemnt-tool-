/**
 * Kleine Vorschau eines Designs in seinen echten Farben und Formen: Mini-Kachel, Tabellenzeile und
 * Diagrammlinie. Funktioniert, weil `data-design` an der Karte die Variablen des Designs setzt
 * (designCss, globals.css). Ohne i18n-Import, damit sie auch im Design-Schalter (Client) läuft;
 * die Texte kommen als Props. Beispielwerte sind fest und erkennbar Muster (keine Daten des Mandanten).
 */
import { designAttribut, type Design } from "@/lib/farben";

export type DesignVorschauTexte = { name: string; untertitel: string; zielgruppe: string; kachel: string; tabelle: string; diagramm: string; aktiv?: string };

export function DesignVorschau({
  design,
  texte,
  aktiv,
  kompakt,
  farbschema,
}: {
  design: Design;
  texte: DesignVorschauTexte;
  aktiv?: boolean;
  kompakt?: boolean;
  /** Farbschema der Vorschau (Attribut `data-farbschema`: hell, dunkel, automatisch); ohne = hell */
  farbschema?: string;
}) {
  return (
    <div data-design={designAttribut(design)} data-farbschema={farbschema} data-design-vorschau className="overflow-hidden rounded-lg border border-slate-200 text-slate-900" aria-hidden={kompakt ? true : undefined}>
      <div className="flex gap-3 p-3">
        {/* Seitenleiste angedeutet */}
        <div className="w-3 shrink-0 rounded-sm bg-leiste" />
        <div className="min-w-0 flex-1 space-y-2">
          <div data-vorschau-kachel className="border text-left">
            <div className="text-[11px] text-slate-500">{texte.kachel}</div>
            <div data-vorschau-wert className="text-lg leading-tight text-slate-900">12,4 Mio. €</div>
          </div>
          <div className="flex items-center justify-between border-b border-linie py-1 text-[11px]">
            <span className="text-teal-700 underline-offset-2">{texte.tabelle}</span>
            <span className="tabular-nums text-slate-700">
              4,2 % <span className="info-symbol">ⓘ</span>
            </span>
          </div>
          <svg viewBox="0 0 120 32" className="block h-8 w-full" role="img" aria-label={texte.diagramm}>
            <line x1="0" x2="120" y1="8" y2="8" stroke="var(--achse-raster)" />
            <line x1="0" x2="120" y1="20" y2="20" stroke="var(--achse-raster)" />
            <line x1="0" x2="120" y1="31" y2="31" stroke="var(--achse-raster)" />
            <polyline points="0,24 20,20 40,22 60,14 80,15 100,9 120,6" fill="none" stroke="var(--diagramm-1)" strokeWidth="2" />
            <polyline points="0,28 20,26 40,27 60,23 80,24 100,20 120,18" fill="none" stroke="var(--diagramm-2)" strokeWidth="2" />
            <polyline points="0,16 20,17 40,13 60,18 80,21 100,19 120,22" fill="none" stroke="var(--diagramm-3)" strokeWidth="2" />
          </svg>
        </div>
      </div>
      <div className="border-t border-linie bg-white px-3 py-2">
        <div className="flex items-baseline gap-2">
          <span className="font-semibold" data-vorschau-name>
            {texte.name}
          </span>
          <span className="text-xs text-slate-500">{texte.untertitel}</span>
          {aktiv && texte.aktiv && <span className="ml-auto rounded bg-teal-50 px-1.5 text-[11px] font-medium text-teal-700">{texte.aktiv}</span>}
        </div>
        {!kompakt && <p className="mt-1 text-xs text-slate-600">{texte.zielgruppe}</p>}
        {kompakt && <p className="mt-1 text-[11px] leading-snug text-slate-600">{texte.zielgruppe}</p>}
      </div>
    </div>
  );
}
