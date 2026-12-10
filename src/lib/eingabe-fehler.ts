/**
 * Fehler mit verständlichem Text für den Benutzer. Eigene Datei ohne Abhängigkeit zu Next.js, damit auch der
 * Hintergrunddienst und der Test-Mailserver (ohne Next.js-Laufzeit) Module laden können, die ihn werfen.
 */
export class EingabeFehler extends Error {}
