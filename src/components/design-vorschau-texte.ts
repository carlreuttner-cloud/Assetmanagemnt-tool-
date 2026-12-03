import type { Texte } from "@/i18n";
import { DESIGNS, type Design } from "@/lib/farben";
import type { DesignVorschauTexte } from "./design-vorschau";

/** Texte der Design-Vorschau je Design (Server-Seite; an Client-Komponenten als Props). */
export function designVorschauTexte(t: Texte): Record<Design, DesignVorschauTexte> {
  const td = t.design;
  return Object.fromEntries(
    DESIGNS.map((d) => [d, { name: td[d], untertitel: td.untertitel[d], zielgruppe: td.zielgruppe[d], kachel: td.vorschau.kachel, tabelle: td.vorschau.tabelle, diagramm: td.vorschau.diagramm, aktiv: td.vorschau.aktiv }]),
  ) as Record<Design, DesignVorschauTexte>;
}
