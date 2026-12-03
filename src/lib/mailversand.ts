/**
 * Anfragen an Hausverwaltungen per E-Mail (Mieterhöhung prüfen, Mietrückstand klären): Entwürfe aus
 * Vorlagen, je Hausverwaltung eine Sammelanfrage, und Prüfung der Empfänger. Reine Funktionen.
 *
 * Regeln: Die App verschickt nie automatisch. Ein Entwurf wird angezeigt, kann bearbeitet werden und
 * geht erst auf Klick „Senden“ hinaus. Adressen von Investoren (und ihren Ansprechpartnern) sind als
 * Empfänger gesperrt, damit nie etwas an Investoren geht.
 */

export interface AnfragePosten {
  mietverhaeltnisId: string;
  mieter: string;
  einheit: string;
  haus: string;
  /** schon formulierte Einzelheiten, z. B. „Rückstand 2.400 € (3,0 Monatsmieten, Stand 31.10.2026)“ */
  detail: string;
  hausverwaltung: { id: string; name: string; ansprechpartner: string | null; email: string | null } | null;
}

export interface MailEntwurf {
  hausverwaltungId: string | null;
  hausverwaltung: string | null;
  an: string;
  betreff: string;
  text: string;
  mietverhaeltnisIds: string[];
  /** Hausverwaltung ohne E-Mail-Adresse: Empfänger muss von Hand eingetragen werden */
  ohneAdresse: boolean;
}

export interface Vorlage {
  betreff: string;
  /** mit {anrede}, {liste}, {anzahl}, {absender}, {mandant} */
  text: string;
  zeile: string;
  anredeMitName: string;
  anredeOhneName: string;
}

const fuelle = (text: string, werte: Record<string, string>) => text.replace(/\{(\w+)\}/g, (_, k: string) => werte[k] ?? `{${k}}`);

/** Je Hausverwaltung ein Entwurf; Posten ohne Hausverwaltung landen in einem eigenen Entwurf ohne Empfänger. */
export function entwuerfeJeHausverwaltung(posten: AnfragePosten[], vorlage: Vorlage, absender: { name: string; mandant: string }): MailEntwurf[] {
  const gruppen = new Map<string, AnfragePosten[]>();
  for (const p of posten) {
    const k = p.hausverwaltung?.id ?? "";
    gruppen.set(k, [...(gruppen.get(k) ?? []), p]);
  }
  return [...gruppen.entries()]
    .map(([id, liste]) => {
      const hv = liste[0].hausverwaltung;
      const sortiert = [...liste].sort((a, b) => a.haus.localeCompare(b.haus, "de") || a.einheit.localeCompare(b.einheit, "de"));
      const werte = {
        anrede: hv?.ansprechpartner ? fuelle(vorlage.anredeMitName, { name: hv.ansprechpartner }) : vorlage.anredeOhneName,
        liste: sortiert.map((p) => fuelle(vorlage.zeile, { mieter: p.mieter, einheit: p.einheit, haus: p.haus, detail: p.detail })).join("\n"),
        anzahl: String(liste.length),
        absender: absender.name,
        mandant: absender.mandant,
        hausverwaltung: hv?.name ?? "",
      };
      return {
        hausverwaltungId: id || null,
        hausverwaltung: hv?.name ?? null,
        an: hv?.email ?? "",
        betreff: fuelle(vorlage.betreff, werte),
        text: fuelle(vorlage.text, werte),
        mietverhaeltnisIds: sortiert.map((p) => p.mietverhaeltnisId),
        ohneAdresse: !hv?.email,
      };
    })
    // ohne Hausverwaltung zuletzt
    .sort((a, b) => (a.hausverwaltung === null ? 1 : 0) - (b.hausverwaltung === null ? 1 : 0) || (a.hausverwaltung ?? "").localeCompare(b.hausverwaltung ?? "", "de"));
}

const EINFACHE_ADRESSE = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/;

/** Kommagetrennte Adressen in Kleinschreibung; ungültige werden gemeldet. */
export function adressen(text: string | null | undefined): { gueltig: string[]; ungueltig: string[] } {
  const teile = (text ?? "")
    .split(/[,;\s]+/)
    .map((x) => x.trim())
    .filter(Boolean);
  return { gueltig: [...new Set(teile.filter((x) => EINFACHE_ADRESSE.test(x)).map((x) => x.toLowerCase()))], ungueltig: teile.filter((x) => !EINFACHE_ADRESSE.test(x)) };
}

export type EmpfaengerFehler = { art: "keiner" } | { art: "ungueltig"; adressen: string[] } | { art: "investor"; adressen: string[] };

/** Prüft An und CC: mindestens ein gültiger Empfänger, keine Adresse eines Investors. */
export function pruefeEmpfaenger(an: string, cc: string | null, investorAdressen: Set<string>): { an: string[]; cc: string[] } | EmpfaengerFehler {
  const a = adressen(an);
  const c = adressen(cc);
  const ungueltig = [...a.ungueltig, ...c.ungueltig];
  if (ungueltig.length > 0) return { art: "ungueltig", adressen: ungueltig };
  if (a.gueltig.length === 0) return { art: "keiner" };
  const gesperrt = [...a.gueltig, ...c.gueltig].filter((x) => investorAdressen.has(x));
  if (gesperrt.length > 0) return { art: "investor", adressen: gesperrt };
  return { an: a.gueltig, cc: c.gueltig.filter((x) => !a.gueltig.includes(x)) };
}

/**
 * Eine Anfrage ist sichtbar, wenn alle betroffenen Mietverhältnisse sichtbar sind. Anfragen ohne
 * Mietverhältnis lassen sich keinem Haus zuordnen und sind nur ohne Einschränkung sichtbar.
 */
export const mailSichtbar = (mail: { mietverhaeltnisIds: string[] }, sichtbar: Set<string> | "alle") =>
  sichtbar === "alle" || (mail.mietverhaeltnisIds.length > 0 && mail.mietverhaeltnisIds.every((id) => sichtbar.has(id)));
