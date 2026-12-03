import { aktiveEbene, type NavEbene, type NavZiel } from "@/lib/navigation";

/**
 * Logik der Symbolleiste in der Navigation „Reiter“: welches Aufklapp-Menü offen ist, was darin steht
 * und wie die Pfeiltasten wandern. Ohne React, damit sie sich in Vitest prüfen lässt.
 */

/** Offenes Menü: welches Symbol und auf welcher Seite es geöffnet wurde (nach einem Seitenwechsel ist es zu). */
export type FlyoutZustand = { id: string; pfad: string } | null;

export type FlyoutEreignis =
  /** Klick, Enter oder Leertaste auf ein Symbol: öffnet es, schließt ein offenes gleiches, ersetzt ein anderes */
  | { art: "umschalten"; id: string; pfad: string }
  | { art: "esc" }
  | { art: "aussen" }
  | { art: "auswahl" };

export function flyoutSchritt(zustand: FlyoutZustand, ereignis: FlyoutEreignis): FlyoutZustand {
  switch (ereignis.art) {
    case "umschalten":
      return zustand?.id === ereignis.id && zustand.pfad === ereignis.pfad ? null : { id: ereignis.id, pfad: ereignis.pfad };
    case "esc":
    case "aussen":
    case "auswahl":
      return null;
  }
}

/** Offenes Menü auf der aktuellen Seite; ändert sich die Adresse, gilt es als geschlossen. */
export function offenesFlyout(zustand: FlyoutZustand, pfad: string): string | null {
  return zustand && zustand.pfad === pfad ? zustand.id : null;
}

export type FlyoutEintrag = {
  art: "ebene" | "reiter" | "unterseite";
  schluessel: string;
  pfad: string;
  /** Zeigt genau die aktuelle Seite (aria-current="page") */
  aktuell: boolean;
  /** Liegt auf dem Weg zur aktuellen Seite (Ebene oder Reiter mit Unterseiten) */
  aufDemWeg: boolean;
};

type EbeneLike = { schluessel: NavEbene["schluessel"]; reiter: Array<{ schluessel: string; ziele: NavZiel[] }> };

/**
 * Einträge des Menüs einer Ebene, aus denselben Daten wie Reiterzeile und Baum: oben die Ebene (führt zur
 * ersten Seite), darunter je Reiter ein Eintrag (erste Seite) und bei mehreren Seiten eingerückt die Unterseiten.
 */
export function flyoutEintraege(ebenen: EbeneLike[], schluessel: NavEbene["schluessel"], pfad: string): FlyoutEintrag[] {
  const ebene = ebenen.find((e) => e.schluessel === schluessel);
  if (!ebene) return [];
  const treffer = aktiveEbene(ebenen, pfad);
  const inEbene = treffer?.ebene.schluessel === schluessel;
  const zielPfad = inEbene ? treffer.ziel.pfad : null;
  const liste: FlyoutEintrag[] = [{ art: "ebene", schluessel: `e:${schluessel}`, pfad: ebene.reiter[0].ziele[0].pfad, aktuell: false, aufDemWeg: inEbene }];
  for (const r of ebene.reiter) {
    const mehrere = r.ziele.length > 1;
    const aktivReiter = inEbene && treffer.reiter.schluessel === r.schluessel;
    liste.push({ art: "reiter", schluessel: `r:${r.schluessel}`, pfad: r.ziele[0].pfad, aktuell: !mehrere && r.ziele[0].pfad === zielPfad, aufDemWeg: aktivReiter });
    if (mehrere) for (const z of r.ziele) liste.push({ art: "unterseite", schluessel: `z:${z.pfad}`, pfad: z.pfad, aktuell: z.pfad === zielPfad, aufDemWeg: false });
  }
  return liste;
}

/** Nächster Eintrag für Pfeiltasten (rundum), Pos1 und Ende; `null` für andere Tasten. Ohne Fokus im Menü (-1) springt ↓ zum ersten, ↑ zum letzten. */
export function flyoutIndex(aktuell: number, anzahl: number, taste: string): number | null {
  if (anzahl === 0) return null;
  switch (taste) {
    case "ArrowDown":
      return aktuell < 0 ? 0 : (aktuell + 1) % anzahl;
    case "ArrowUp":
      return aktuell < 0 ? anzahl - 1 : (aktuell - 1 + anzahl) % anzahl;
    case "Home":
      return 0;
    case "End":
      return anzahl - 1;
    default:
      return null;
  }
}

/** Monogramm des Mandanten für die Symbolleiste ohne Logo: kurzes Kürzel am Anfang („CR Demo …“ → „CR“), sonst die Anfangsbuchstaben der ersten zwei Wörter. */
export function monogramm(name: string): string {
  const woerter = name.trim().split(/\s+/).filter(Boolean);
  if (woerter.length === 0) return "?";
  const erstes = woerter[0];
  if (erstes.length <= 3 && erstes === erstes.toUpperCase() && /\p{L}/u.test(erstes)) return erstes;
  return woerter
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}
