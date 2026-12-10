import { ladeMarke } from "@/lib/daten/branding";
import { getKontext } from "@/lib/auth/kontext";
import { markenAkzente, markenCss } from "@/lib/design-marke";
import { DESIGN_STANDARD, FARBSCHEMA_STANDARD, designAttribut, farbschemaAttribut } from "@/lib/farben";

const RAHMEN = "fenster-rahmen";

/**
 * Schlanker Rahmen ohne Navigation für Inhalte, die in der Seitenleiste der App angezeigt werden (z. B. „Daten
 * einspielen“): gleiches Design, Farbschema und Branding wie die App. Die Rechte prüft jede Seite selbst.
 */
export default async function FensterLayout({ children }: LayoutProps<"/">) {
  const kontext = await getKontext();
  const marke = await ladeMarke(kontext);
  const markenStil = markenCss(markenAkzente(marke.farbe), `#${RAHMEN}`, markenAkzente(marke.farbe, "dunkel"));
  return (
    <div id={RAHMEN} data-design={designAttribut(kontext.design?.art ?? DESIGN_STANDARD)} data-farbschema={farbschemaAttribut(kontext.farbschema?.art ?? FARBSCHEMA_STANDARD)} className="min-h-screen bg-slate-50 p-4">
      {markenStil && <style data-marke>{markenStil}</style>}
      {children}
    </div>
  );
}
