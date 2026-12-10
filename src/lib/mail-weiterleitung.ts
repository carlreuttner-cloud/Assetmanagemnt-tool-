/**
 * Weitergeleitete Mails: Leitet ein vertrauenswürdiger Weiterleiter (Benutzer des Mandanten oder ein Eintrag der
 * Liste) eine Mail an die Import-Adresse weiter, zählt der ursprüngliche Absender. Er steht im Weiterleitungskopf
 * des Mailtexts („Von: …“ gefolgt von „Gesendet/Datum/An/Betreff“) oder in einer angehängten .eml/.msg.
 * Reine Funktionen; der Mailtext ist dabei nur Daten, nie eine Anweisung.
 */

export type Ursprung = { adresse: string; name: string | null };

const ADRESSE = /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/i;
const VON = /^[\s>*]*(?:von|from|de|absender)\s*:\*?\s*(.+)$/i;
const FOLGE = /^[\s>*]*(?:gesendet|sent|datum|date|an|to|betreff|subject|cc|envoy[ée])\s*:/i;

/** Adresse und Name aus „Name <a@b.de>“, „a@b.de“ oder „Name [mailto:a@b.de]“. */
export function leseAdresse(text: string): Ursprung | null {
  const adresse = ADRESSE.exec(text)?.[0]?.toLowerCase();
  if (!adresse) return null;
  const name = text
    .slice(0, text.toLowerCase().indexOf(adresse))
    .replace(/mailto:/gi, "")
    .replace(/[<>"'\[\]()*]/g, "")
    .trim();
  return { adresse, name: name || null };
}

/**
 * Erster Weiterleitungskopf im Text: eine Zeile „Von: …“ mit Adresse, der innerhalb der nächsten Zeilen eine
 * Kopfzeile wie „Gesendet:“, „Datum:“, „An:“ oder „Betreff:“ folgt. Ein bloßes „Von: …“ im Fließtext zählt nicht.
 */
export function findeUrsprungsabsender(text: string | null | undefined): Ursprung | null {
  if (!text) return null;
  const zeilen = text.replace(/\r/g, "").split("\n").slice(0, 400);
  for (let i = 0; i < zeilen.length; i++) {
    const m = VON.exec(zeilen[i]);
    if (!m) continue;
    // Outlook bricht lange Absenderzeilen um: Adresse darf in der Folgezeile stehen
    const kandidat = leseAdresse(m[1]) ?? (zeilen[i + 1] && !FOLGE.test(zeilen[i + 1]) ? leseAdresse(`${m[1]} ${zeilen[i + 1]}`) : null);
    if (!kandidat) continue;
    if (zeilen.slice(i + 1, i + 7).some((z) => FOLGE.test(z))) return kandidat;
  }
  return null;
}

export type AbsenderLage = {
  /** Absender, der für Regeln und Protokoll zählt (ursprünglicher Absender bei Weiterleitung) */
  von: string;
  vonName: string | null;
  /** gesetzt, wenn ein vertrauenswürdiger Weiterleiter weitergeleitet hat */
  weitergeleitetVon: string | null;
};

/**
 * Bestimmt den maßgeblichen Absender: Nur bei einem vertrauenswürdigen Weiterleiter wird der ursprüngliche Absender
 * aus angehängter Mail oder Weiterleitungskopf gelesen. Bei allen anderen bleibt es beim Absender der Mail selbst,
 * damit niemand durch einen erfundenen Weiterleitungskopf als „bekannt“ gilt.
 */
export function bestimmeAbsender(e: { von: string; vonName: string | null; vertrauterWeiterleiter: boolean; angehaengt: Ursprung | null; mailtext: string | null }): AbsenderLage {
  if (!e.vertrauterWeiterleiter) return { von: e.von, vonName: e.vonName, weitergeleitetVon: null };
  const ursprung = e.angehaengt ?? findeUrsprungsabsender(e.mailtext);
  if (!ursprung || ursprung.adresse === e.von) return { von: e.von, vonName: e.vonName, weitergeleitetVon: null };
  return { von: ursprung.adresse, vonName: ursprung.name, weitergeleitetVon: e.von };
}
