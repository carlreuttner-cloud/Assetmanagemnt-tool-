/**
 * Ampelpunkt mit ⓘ: Farbe aus `ampelMitSchwelle` (src/lib/schwellen.ts), in der Herleitung die
 * Schwellen („gelb ab …, rot ab …“) und ihre Quelle (Standard oder Covenant eines Kredits).
 */
import { fuelle, type Texte } from "@/i18n";
import { BEDEUTUNG_FARBE } from "@/lib/farben";
import type { Decimal } from "@/lib/geld";
import type { AmpelErgebnis, AmpelStufe } from "@/lib/schwellen";
import { MitHerleitung } from "./herleitung";

export const AMPEL_PUNKT_FARBE: Record<AmpelStufe, string> = { gruen: BEDEUTUNG_FARBE.gut, gelb: BEDEUTUNG_FARBE.warnung, rot: BEDEUTUNG_FARBE.negativ };

export function Punkt({ ampel, titel }: { ampel: AmpelStufe; titel?: string }) {
  return <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: AMPEL_PUNKT_FARBE[ampel] }} title={titel} data-ampel={ampel} />;
}

export function AmpelPunkt({ e, t, format, kredit }: { e: AmpelErgebnis | null; t: Texte; format: (w: Decimal) => string; kredit?: string | null }) {
  if (!e) return null;
  const ta = t.uebersicht.ampel;
  const schwellen = fuelle(e.richtung === "hoeher" ? ta.hoeher : ta.niedriger, { gelb: format(e.gelb), rot: format(e.rot) });
  return (
    <span className="text-xs font-normal" data-ampel-punkt>
      <MitHerleitung
        wert={
          <span className="inline-flex items-center gap-1">
            <Punkt ampel={e.ampel} />
            <span className="sr-only">
              {ta.titel}: {ta.farbe[e.ampel]}
            </span>
          </span>
        }
        herleitung={{
          berechnung: `${ta.titel} ${ta.farbe[e.ampel]}: ${schwellen}`,
          quelle: e.covenant ? fuelle(ta.covenant, { kredit: kredit ?? "", grenze: format(e.covenant) }) : ta.standard,
        }}
        t={t}
        ausrichtung="ecke"
      />
    </span>
  );
}
