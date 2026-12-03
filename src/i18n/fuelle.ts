/**
 * Setzt Platzhalter wie "{feld}" in einen Text ein.
 * Eigene Datei ohne Wörterbuch: Client-Komponenten importieren `fuelle` von hier (`@/i18n/fuelle`),
 * damit nicht alle Oberflächentexte im Browser-Paket landen.
 */
export function fuelle(text: string, werte: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (_, schluessel: string) => String(werte[schluessel] ?? `{${schluessel}}`));
}
