/**
 * Browser-Teil zu „Herleitungen erst beim Aufklappen laden“ (src/lib/herleitung-modus.ts): holt die
 * Seite einmal mit allen Herleitungen und ordnet jede ihrem Platzhalter zu.
 *
 * Zuordnung ohne Nummern (Tabellen werden im Browser umsortiert): Schlüssel ist der sichtbare Text der
 * Tabellenzeile bzw. des umgebenden Elements (ohne Herleitungs-Inhalte) plus die Position der
 * Herleitung darin. Zeilen mit gleichem Text und unterschiedlichen Herleitungen werden zusätzlich nach
 * ihrer Reihenfolge unterschieden; passt etwas nicht, gilt die Herleitung als nicht zuordenbar
 * (der Aufrufer lädt die Seite dann vollständig).
 */
import { setzeTeilstueckeEin } from "./dom-teilstuecke";
import { HERLEITUNG_KOPFZEILE } from "./herleitung-modus";

const HERLEITUNG = "details[data-herleitung]";
const INHALT = "[data-herleitung-inhalt]";

const rahmen = (d: Element): Element => d.closest("tr") ?? d.parentElement ?? d;

/** Herleitungen, die nicht selbst im Inhalt einer anderen Herleitung stehen. */
const aeussere = (wurzel: ParentNode): Element[] => Array.from(wurzel.querySelectorAll(HERLEITUNG)).filter((d) => !d.parentElement?.closest(INHALT));

/** Schlüssel einer Herleitung: sichtbarer Text ihres Rahmens ohne Herleitungs-Inhalte + Position im Rahmen. */
export function herleitungSchluessel(d: Element): string {
  const r = rahmen(d);
  const nr = aeussere(r).indexOf(d);
  const kopie = r.cloneNode(true) as Element;
  for (const x of Array.from(kopie.querySelectorAll(INHALT))) x.remove();
  return `${nr}|${(kopie.textContent ?? "").replace(/\s+/g, " ").trim()}`;
}

/** Inhalte je Schlüssel in Dokumentreihenfolge; `stellen` merkt je Schlüssel die gleich aussehenden Stellen der angezeigten Seite. */
export type HerleitungsInhalte = Map<string, string[]> & { stellen?: Map<string, Element[]> };

/** Inhalte aller Herleitungen eines vollständig geladenen Dokuments, je Schlüssel in Dokumentreihenfolge. */
export function leseHerleitungen(dokument: ParentNode): HerleitungsInhalte {
  const karte: HerleitungsInhalte = new Map();
  for (const d of aeussere(dokument)) {
    const inhalt = d.querySelector(`:scope > ${INHALT}`);
    if (!inhalt) continue;
    const k = herleitungSchluessel(d);
    const liste = karte.get(k);
    if (liste) liste.push(inhalt.innerHTML);
    else karte.set(k, [inhalt.innerHTML]);
  }
  return karte;
}

/** Inhalt für einen Platzhalter der angezeigten Seite; null, wenn er sich nicht eindeutig zuordnen lässt. */
export function findeHerleitung(d: Element, seite: ParentNode, inhalte: HerleitungsInhalte): string | null {
  const k = herleitungSchluessel(d);
  const liste = inhalte.get(k);
  if (!liste) return null;
  if (liste.every((x) => x === liste[0])) return liste[0];
  // gleicher sichtbarer Text, verschiedene Herleitungen: nach Reihenfolge der gleich aussehenden Stellen
  // (einmal je geladenem Stand für die ganze Seite bestimmt, nicht je Aufklappen)
  let stellen = inhalte.stellen;
  if (!stellen || !stellen.get(k)?.includes(d)) {
    stellen = new Map();
    for (const x of aeussere(seite)) {
      const kx = herleitungSchluessel(x);
      const bisher = stellen.get(kx);
      if (bisher) bisher.push(x);
      else stellen.set(kx, [x]);
    }
    inhalte.stellen = stellen;
  }
  const gleiche = stellen.get(k) ?? [];
  const nr = gleiche.indexOf(d);
  return gleiche.length === liste.length && nr >= 0 ? liste[nr] : null;
}

/** Holt die Adresse mit allen Herleitungen (gleiche Filter, Rechte und „Stand zum“ wie die angezeigte Seite). */
export async function ladeHerleitungen(adresse: string): Promise<HerleitungsInhalte> {
  const antwort = await fetch(adresse, { headers: { [HERLEITUNG_KOPFZEILE]: "1" }, credentials: "same-origin", cache: "no-store" });
  if (!antwort.ok) throw new Error(`Herleitungen: ${antwort.status}`);
  const dokument = new DOMParser().parseFromString(await antwort.text(), "text/html");
  setzeTeilstueckeEin(dokument);
  return leseHerleitungen(dokument);
}
