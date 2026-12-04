import type { Texte } from "@/i18n";
import type { Rechte } from "@/lib/auth/rechte";
import { seiteSichtbar, seiteZuPfad, type NavReiter } from "@/lib/navigation";

/**
 * Objekt-Drehscheiben der Navigation „Arbeitsbereiche“: Haus, Gesellschaft und Kredit bekommen unter dem
 * Titel eine eigene Reiterzeile, über die man alles erreicht, was zu diesem Objekt gehört.
 *
 * Nur vorhandene Ziele: Anker auf der Detailseite, eigene Unterseiten oder Listen mit einem Filter, den die
 * Seite heute schon auswertet (`?h=` bei Auswertungen und Exit). `{id}` steht für die Kennung des Objekts.
 * `recht` ist der Pfad der Navigationsseite, deren Rechte gelten (gleiche Prüfung wie in der Navigation).
 */
export const OBJEKT_ARTEN = ["haus", "gesellschaft", "kredit"] as const;
export type ObjektArt = (typeof OBJEKT_ARTEN)[number];
export type ObjektReiterSchluessel = Exclude<keyof Texte["objektReiter"], "label">;

type ObjektReiterDef = { schluessel: ObjektReiterSchluessel; ziel: string; recht: string };

export const DREHSCHEIBEN: Record<ObjektArt, ObjektReiterDef[]> = {
  haus: [
    { schluessel: "steckbrief", ziel: "/haeuser/{id}", recht: "/haeuser" },
    { schluessel: "einheitenMieter", ziel: "/haeuser/{id}#einheiten", recht: "/haeuser" },
    { schluessel: "ertrag", ziel: "/haeuser/{id}#ertrag", recht: "/haeuser" },
    { schluessel: "wert", ziel: "/haeuser/{id}#wertentwicklung", recht: "/haeuser" },
    { schluessel: "gutachten", ziel: "/haeuser/{id}/gutachten", recht: "/bewertung" },
    { schluessel: "finanzierung", ziel: "/haeuser/{id}#kredite", recht: "/kredite" },
    { schluessel: "instandhaltung", ziel: "/instandhaltung/{id}", recht: "/instandhaltung" },
    { schluessel: "energie", ziel: "/energie/{id}", recht: "/energie" },
    { schluessel: "dokumente", ziel: "/dokumente/haus/{id}", recht: "/dokumente" },
    { schluessel: "auswertung", ziel: "/auswertungen?h={id}", recht: "/auswertungen" },
    { schluessel: "exit", ziel: "/exit?h={id}", recht: "/exit" },
  ],
  gesellschaft: [
    { schluessel: "uebersicht", ziel: "/gesellschaften/{id}", recht: "/gesellschaften" },
    { schluessel: "haeuser", ziel: "/gesellschaften/{id}#haeuser", recht: "/gesellschaften" },
    { schluessel: "kredite", ziel: "/gesellschaften/{id}#kredite", recht: "/kredite" },
    { schluessel: "finanzen", ziel: "/gesellschaften/{id}/finanzen", recht: "/gesellschaften" },
    { schluessel: "gesellschafter", ziel: "/gesellschaften/{id}/gesellschafter", recht: "/gesellschaften" },
    { schluessel: "gebuehren", ziel: "/gesellschaften/{id}/gebuehren", recht: "/gesellschaften" },
    { schluessel: "waterfall", ziel: "/gesellschaften/{id}/waterfall", recht: "/gesellschaften" },
    { schluessel: "dokumente", ziel: "/dokumente/gesellschaft/{id}", recht: "/dokumente" },
  ],
  kredit: [
    { schluessel: "vertrag", ziel: "/gesellschaften/kredite/{id}", recht: "/kredite" },
    { schluessel: "salden", ziel: "/gesellschaften/kredite/{id}#salden", recht: "/kredite" },
    { schluessel: "tilgungsplan", ziel: "/gesellschaften/kredite/{id}#tilgungsplaene", recht: "/kredite" },
    { schluessel: "sicherheiten", ziel: "/gesellschaften/kredite/{id}#sicherheiten", recht: "/kredite" },
    { schluessel: "dokumente", ziel: "/dokumente/kredit/{id}", recht: "/dokumente" },
  ],
};

/** Erlaubte Objektreiter je Art (Rechte hängen nicht vom einzelnen Objekt ab; die Seite prüft es selbst nochmal). */
export type ErlaubteObjektReiter = Record<ObjektArt, ObjektReiterSchluessel[]>;

export function erlaubteObjektReiter(darf: (bereich: NavReiter["bereich"], aktion?: "schreiben") => boolean, rechte?: Rechte): ErlaubteObjektReiter {
  const erlaubt = (pfad: string) => {
    const seite = seiteZuPfad(pfad);
    return !!seite && seiteSichtbar(darf, rechte, seite, seite.aktion);
  };
  return Object.fromEntries(OBJEKT_ARTEN.map((art) => [art, DREHSCHEIBEN[art].filter((r) => erlaubt(r.recht)).map((r) => r.schluessel)])) as ErlaubteObjektReiter;
}

/** Wörter, die an der Stelle einer Kennung stehen können, aber keine sind (z. B. /haeuser/einheiten, /gesellschaften/kredite). */
const KEINE_ID = new Set(["neu", "einheiten", "kredite", "referenzzinsen", "vorgaben"]);
const ID = "[A-Za-z0-9-]+";

const ohneSonderzeichen = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function zerlege(ziel: string): { pfad: string; such?: string; anker?: string } {
  const [vorAnker, anker] = ziel.split("#");
  const [pfad, such] = vorAnker.split("?");
  return { pfad, such, anker };
}

export type ObjektReiter = { schluessel: ObjektReiterSchluessel; href: string };

/** Objektreiter eines Objekts mit fertigen Adressen, nur erlaubte. */
export function objektReiter(art: ObjektArt, id: string, erlaubt: ObjektReiterSchluessel[]): ObjektReiter[] {
  return DREHSCHEIBEN[art].filter((r) => erlaubt.includes(r.schluessel)).map((r) => ({ schluessel: r.schluessel, href: r.ziel.replace("{id}", encodeURIComponent(id)) }));
}

/**
 * Zu welchem Objekt eine Adresse gehört und welcher Objektreiter dort aktiv ist. Pfade gelten mit ihren
 * Unterseiten (z. B. /gesellschaften/g1/finanzen/2024); Listen nur mit ihrem Filter (`?h=`); der Anker
 * entscheidet zwischen Reitern derselben Seite. Formulare (…/neu, …/bearbeiten) zeigen keine Objektreiter.
 */
export function objektZuOrt(pfad: string, such: { get(name: string): string | null } | null, anker = ""): { art: ObjektArt; id: string; aktiv: ObjektReiterSchluessel } | null {
  if (/\/(neu|bearbeiten)(\/|$)/.test(pfad)) return null;
  let best: { art: ObjektArt; id: string; aktiv: ObjektReiterSchluessel; rang: number } | null = null;
  for (const art of OBJEKT_ARTEN) {
    for (const r of DREHSCHEIBEN[art]) {
      const z = zerlege(r.ziel);
      let id: string | null = null;
      let laenge = z.pfad.length;
      if (z.such) {
        // Liste mit Filter: Pfad genau, Kennung aus dem Parameter
        const name = z.such.split("=")[0];
        if (pfad === z.pfad) id = such?.get(name) ?? null;
      } else {
        const muster = new RegExp(`^${z.pfad.split("{id}").map(ohneSonderzeichen).join(`(${ID})`)}(/.*)?$`);
        const m = pfad.match(muster);
        if (m) {
          id = m[1];
          // Unterseiten zählen weniger als der genaue Pfad
          laenge = m[2] ? z.pfad.length : z.pfad.length + 0.5;
        }
      }
      if (!id || KEINE_ID.has(id)) continue;
      // Gleicher Pfad: der Reiter mit passendem Anker gewinnt, ohne Anker der Reiter ohne Anker
      const rang = laenge * 10 + (z.anker ? (z.anker === anker ? 2 : -1) : 1);
      if (!best || rang > best.rang) best = { art, id, aktiv: r.schluessel, rang };
    }
  }
  return best && { art: best.art, id: best.id, aktiv: best.aktiv };
}
