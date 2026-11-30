/**
 * Wiederverwendete Intl-Formatierer. Einen Intl.NumberFormat/DateTimeFormat anzulegen ist teuer
 * (laut Profil rund ein Viertel der Rechenzeit großer Seiten, wenn es je Zahl geschieht);
 * das Ergebnis der Formatierung ist mit und ohne Wiederverwendung identisch.
 */
const zahlen = new Map<string, Intl.NumberFormat>();
const daten = new Map<string, Intl.DateTimeFormat>();

export function zahlFormat(sprache: string, optionen: Intl.NumberFormatOptions = {}): Intl.NumberFormat {
  const schluessel = `${sprache}|${JSON.stringify(optionen)}`;
  let f = zahlen.get(schluessel);
  if (!f) zahlen.set(schluessel, (f = new Intl.NumberFormat(sprache, optionen)));
  return f;
}

export function datumFormat(sprache: string, optionen: Intl.DateTimeFormatOptions = {}): Intl.DateTimeFormat {
  const schluessel = `${sprache}|${JSON.stringify(optionen)}`;
  let f = daten.get(schluessel);
  if (!f) daten.set(schluessel, (f = new Intl.DateTimeFormat(sprache, optionen)));
  return f;
}
