import "server-only";
import { notFound } from "next/navigation";
import type { Kontext } from "./kontext";
import { dbMitVerkauften } from "./verkaufte";
import { sichtbarkeit, type Sichtbarkeit } from "./sichtbarkeit";

/**
 * Prüft für Schreibaktionen und Bearbeiten-Seiten, ob ein Datensatz im Datenumfang des Benutzers
 * liegt (Datenfreigaben, Datensperren, Zuweisungen). Ergänzt `pruefeZugriff`, das nur das Recht
 * auf den Bereich prüft.
 *
 * - Bei vollem Datenumfang (Admin, „Alle Daten“ ohne Sperre) wird nichts nachgeladen.
 * - Sonst wird der Datensatz bis zum Haus bzw. zur Gesellschaft verfolgt; ist einer der Bezüge
 *   nicht sichtbar oder fehlt der Datensatz, bricht die Aktion mit „nicht gefunden“ ab.
 */

/** Felder, über die ein Datensatz an Haus oder Gesellschaft hängt. */
type Bezug = { gesellschaftId?: string | null; hausId?: string | null; kreditId?: string | null; einheitId?: string | null; mietverhaeltnisId?: string | null };

/** Modelle (Prisma-Delegate-Name) und ihre Bezugsfelder. */
const BEZUGSFELDER = {
  gesellschaft: [],
  haus: [],
  einheit: ["hausId"],
  verkehrswert: ["hausId"],
  gutachten: ["hausId"],
  foto: ["hausId"],
  investition: ["hausId"],
  bewirtschaftungskosten: ["hausId"],
  massnahme: ["hausId"],
  bauteil: ["hausId"],
  energieausweis: ["hausId"],
  energieverbrauch: ["hausId"],
  exitrechnung: ["hausId"],
  dcfRechnung: ["hausId"],
  mietverhaeltnis: ["einheitId"],
  kredit: ["gesellschaftId"],
  covenant: ["kreditId"],
  kreditbuchung: ["kreditId"],
  kreditsaldo: ["kreditId"],
  tilgungsplan: ["kreditId"],
  zinssicherung: ["kreditId"],
  bankkontostand: ["gesellschaftId"],
  planposition: ["gesellschaftId"],
  kontobewegung: ["gesellschaftId"],
  gebuehrenregel: ["gesellschaftId"],
  bankangebot: ["gesellschaftId", "kreditId"],
  szenario: ["gesellschaftId"],
  quartalsbericht: ["gesellschaftId"],
  bericht: ["gesellschaftId", "kreditId"],
  berichtsvorlage: ["gesellschaftId"],
  hvKonto: ["hausId"],
  hvBerichtAuslese: ["hausId"],
  leerstandsmeldung: ["einheitId"],
  versicherung: ["gesellschaftId", "hausId"],
  versicherungsauflage: ["kreditId"],
} as const satisfies Record<string, readonly (keyof Bezug)[]>;

export type SichtModell = keyof typeof BEZUGSFELDER | "mieter";

type Delegate = { findFirst(args: unknown): Promise<Record<string, unknown> | null> };
const delegate = (kontext: Kontext, modell: string) => (kontext.db as unknown as Record<string, Delegate>)[modell];

const voll = (s: Sichtbarkeit) => s.gesellschaftIds === "alle" && s.hausIds === "alle";
const enthalten = (ids: string[] | "alle", id: string) => ids === "alle" || ids.includes(id);

/** true, wenn der Datensatz existiert und alle seine Bezüge sichtbar sind. */
async function sichtbar(kontext: Kontext, s: Sichtbarkeit, modell: SichtModell, id: string): Promise<boolean> {
  if (modell === "gesellschaft") return enthalten(s.gesellschaftIds, id) && !!(await delegate(kontext, "gesellschaft").findFirst({ where: { id }, select: { id: true } }));
  // Verkaufte Häuser bleiben änderbar (z. B. Verkaufspreis nach Notarabrechnung berichtigen).
  if (modell === "haus") return enthalten(s.hausIds, id) && !!(await (dbMitVerkauften(kontext) as unknown as Record<string, Delegate>).haus.findFirst({ where: { id }, select: { id: true } }));
  if (modell === "mieter") {
    // Ein Mieter ist sichtbar, wenn mindestens einer seiner Verträge in einem sichtbaren Haus liegt.
    const m = await delegate(kontext, "mieter").findFirst({ where: { id }, select: { mietverhaeltnisse: { select: { einheit: { select: { hausId: true } } } } } });
    const vertraege = (m?.mietverhaeltnisse ?? []) as Array<{ einheit: { hausId: string } }>;
    return !!m && (s.hausIds === "alle" || vertraege.some((v) => enthalten(s.hausIds, v.einheit.hausId)));
  }
  const felder = BEZUGSFELDER[modell];
  const d = (await delegate(kontext, modell).findFirst({ where: { id }, select: Object.fromEntries(felder.map((f) => [f, true])) })) as Bezug | null;
  return !!d && (await bezugSichtbar(kontext, s, d));
}

/** Prüft die Bezüge eines (neuen oder bestehenden) Datensatzes; fehlende Bezüge (null) zählen nicht. */
async function bezugSichtbar(kontext: Kontext, s: Sichtbarkeit, b: Bezug): Promise<boolean> {
  if (b.gesellschaftId && !(await sichtbar(kontext, s, "gesellschaft", b.gesellschaftId))) return false;
  if (b.hausId && !(await sichtbar(kontext, s, "haus", b.hausId))) return false;
  if (b.kreditId && !(await sichtbar(kontext, s, "kredit", b.kreditId))) return false;
  if (b.einheitId && !(await sichtbar(kontext, s, "einheit", b.einheitId))) return false;
  if (b.mietverhaeltnisId && !(await sichtbar(kontext, s, "mietverhaeltnis", b.mietverhaeltnisId))) return false;
  return true;
}

/**
 * Bricht mit „nicht gefunden“ ab, wenn der Datensatz außerhalb des Datenumfangs liegt.
 * `id` leer/null (z. B. neuer Datensatz) wird nicht geprüft.
 */
export async function pruefeSichtbar(kontext: Kontext, modell: SichtModell, id: string | null | undefined): Promise<void> {
  if (!id) return;
  const s = await sichtbarkeit(kontext);
  if (voll(s)) return;
  if (!(await sichtbar(kontext, s, modell, id))) notFound();
}

/** Wie `pruefeSichtbar`, aber für die Bezüge eines neuen Datensatzes (z. B. `{ hausId }` aus dem Formular). */
export async function pruefeBezug(kontext: Kontext, bezug: Bezug): Promise<void> {
  const s = await sichtbarkeit(kontext);
  if (voll(s)) return;
  if (!(await bezugSichtbar(kontext, s, bezug))) notFound();
}
