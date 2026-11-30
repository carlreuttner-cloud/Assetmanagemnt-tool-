/**
 * Daten-Umfang (welche Gesellschaften und Häuser ein Benutzer sieht). Reine Funktion.
 *
 * - „Alle Daten“ einer Gruppe: der ganze Mandant.
 * - Freigaben (Gruppe, Benutzer oder bisherige Zuweisungen): Portfolio ⇒ alle seine Gesellschaften,
 *   Gesellschaft ⇒ mit allen, auch künftigen, Häusern, Haus ⇒ nur dieses Haus.
 * - Hausverwaltung ⇒ alle Häuser, die sie am Stichtag betreut (nur die Häuser, nicht die Gesellschaft).
 * - Sperren eines Benutzers werden zuletzt abgezogen und gehen damit jeder Freigabe vor.
 * - Ausschnitt je Bereich (`berechneAusschnitte`): engt die Grundeinstellung für einzelne Bereiche
 *   weiter ein; die engere Regel gewinnt (Schnittmenge).
 */
import { DATEN_BEREICHE, KERN_BEREICHE, QUERSCHNITT_BEREICHE, type Bereich, type Rechte } from "./rechte";

export type Freigabe = {
  freigabe: boolean;
  portfolioId: string | null;
  gesellschaftId: string | null;
  hausId: string | null;
  /** „Alle Häuser dieser Hausverwaltung“: folgt der Zuordnung am Stichtag, also auch einem Wechsel der Hausverwaltung. */
  hausverwaltungId?: string | null;
};

export type Umfang = { gesellschaftIds: string[] | "alle"; hausIds: string[] | "alle" };

export type Bestand = {
  gesellschaften: Array<{ id: string; portfolioId: string | null }>;
  haeuser: Array<{ id: string; gesellschaftId: string }>;
  /** Zuordnungen Haus ↔ Hausverwaltung mit Zeitraum (ISO-Datum, `bis` einschließlich; null = offen) */
  zuordnungen?: Array<{ hausId: string; hausverwaltungId: string; von: string; bis: string | null }>;
  /** Stichtag für die Zuordnung zur Hausverwaltung (ISO-Datum) */
  heute?: string;
};

/**
 * Häuser, die am Stichtag von dieser Hausverwaltung betreut werden. Bei einem Wechsel gehört das
 * Haus ab dem Wechseldatum (`von` der neuen Zuordnung) zur neuen Hausverwaltung.
 */
export function haeuserDerHausverwaltung(bestand: Bestand, hausverwaltungId: string): string[] {
  const heute = bestand.heute ?? new Date().toISOString().slice(0, 10);
  const ids = (bestand.zuordnungen ?? []).filter((z) => z.hausverwaltungId === hausverwaltungId && z.von <= heute && (z.bis === null || z.bis >= heute)).map((z) => z.hausId);
  return [...new Set(ids)];
}

export function berechneUmfang(eingabe: { alleDaten: boolean; freigaben: Freigabe[] }, bestand: Bestand): Umfang {
  const sperren = eingabe.freigaben.filter((f) => !f.freigabe);
  const freigaben = eingabe.freigaben.filter((f) => f.freigabe);
  if (eingabe.alleDaten && sperren.length === 0) return { gesellschaftIds: "alle", hausIds: "alle" };

  const g = new Set<string>();
  const h = new Set<string>();
  const gesellschaftenVon = (portfolioId: string) => bestand.gesellschaften.filter((x) => x.portfolioId === portfolioId).map((x) => x.id);
  const haeuserVon = (gesellschaftId: string) => bestand.haeuser.filter((x) => x.gesellschaftId === gesellschaftId).map((x) => x.id);

  if (eingabe.alleDaten) {
    for (const x of bestand.gesellschaften) g.add(x.id);
    for (const x of bestand.haeuser) h.add(x.id);
  }
  for (const f of freigaben) {
    if (f.portfolioId) for (const id of gesellschaftenVon(f.portfolioId)) g.add(id);
    if (f.gesellschaftId) g.add(f.gesellschaftId);
    if (f.hausId) h.add(f.hausId);
    if (f.hausverwaltungId) for (const id of haeuserDerHausverwaltung(bestand, f.hausverwaltungId)) h.add(id);
  }
  for (const id of g) for (const hid of haeuserVon(id)) h.add(hid);

  for (const f of sperren) {
    const gs = [...(f.portfolioId ? gesellschaftenVon(f.portfolioId) : []), ...(f.gesellschaftId ? [f.gesellschaftId] : [])];
    for (const id of gs) {
      g.delete(id);
      for (const hid of haeuserVon(id)) h.delete(hid);
    }
    if (f.hausId) h.delete(f.hausId);
    if (f.hausverwaltungId) for (const id of haeuserDerHausverwaltung(bestand, f.hausverwaltungId)) h.delete(id);
  }
  const bekannt = new Set(bestand.haeuser.map((x) => x.id));
  return { gesellschaftIds: [...g].sort(), hausIds: [...h].filter((id) => bekannt.has(id)).sort() };
}

/** Ziel einer Bereichs-Einschränkung (ein Portfolio, eine Gesellschaft, ein Haus oder eine Hausverwaltung). */
export type Ziel = Omit<Freigabe, "freigabe">;

/** Einschränkungen einer Gruppe: für welche Bereiche sie Rechte gibt und worauf sie sie begrenzt. */
export type GruppenAusschnitt = { bereiche: string[]; regeln: Array<Ziel & { bereich: string }> };

export type AusschnittEingabe = { gruppen: GruppenAusschnitt[]; benutzer: Array<Ziel & { bereich: string }> };

const schnittIds = (a: string[] | "alle", b: string[] | "alle"): string[] | "alle" => {
  if (a === "alle") return b;
  if (b === "alle") return a;
  const menge = new Set(b);
  return a.filter((id) => menge.has(id));
};

/** Schnittmenge zweier Umfänge: sichtbar ist nur, was beide erlauben. */
export function schnitt(a: Umfang, b: Umfang): Umfang {
  return { gesellschaftIds: schnittIds(a.gesellschaftIds, b.gesellschaftIds), hausIds: schnittIds(a.hausIds, b.hausIds) };
}

export const istVoll = (u: Umfang) => u.gesellschaftIds === "alle" && u.hausIds === "alle";

/**
 * Ausschnitt je Bereich: Grundeinstellung (`basis`) geschnitten mit den Einschränkungen.
 *
 * - Mehrere Gruppen: Geben mehrere Gruppen Rechte im Bereich, gilt die Vereinigung ihrer
 *   Einschränkungen; eine Gruppe ohne Einschränkung lässt den Bereich offen (wie bei den Stufen
 *   gilt unter Gruppen das weitestgehende Recht).
 * - Einschränkungen am Benutzer engen danach weiter ein.
 * - Die Grundeinstellung bleibt die Obergrenze: Ein Bereich zeigt nie mehr als sie.
 * - Ist auf Häuser oder Hausverwaltungen eingeschränkt, bleiben die Gesellschaften dieser Häuser
 *   sichtbar (mit ihren Angaben auf Gesellschaftsebene), die übrigen Häuser der Gesellschaft nicht.
 *
 * Ergebnis: nur die tatsächlich eingeschränkten Bereiche.
 */
export function berechneAusschnitte(basis: Umfang, eingabe: AusschnittEingabe, bestand: Bestand): Record<string, Umfang> {
  const gesellschaftVon = new Map(bestand.haeuser.map((h) => [h.id, h.gesellschaftId]));
  // Die Gesellschaft eines erlaubten Hauses bleibt sichtbar (als Rahmen des Hauses), soweit die
  // Grundeinstellung sie zeigt; sonst fänden Ansichten, die je Gesellschaft gliedern, das Haus nicht.
  const aus = (ziele: Ziel[]): Umfang => {
    const u = berechneUmfang({ alleDaten: false, freigaben: ziele.map((z) => ({ ...z, freigabe: true })) }, bestand);
    const g = new Set(u.gesellschaftIds as string[]);
    for (const id of u.hausIds as string[]) if (gesellschaftVon.has(id)) g.add(gesellschaftVon.get(id)!);
    return { gesellschaftIds: [...g].sort(), hausIds: u.hausIds };
  };
  const bereiche = new Set([...eingabe.gruppen.flatMap((g) => g.regeln.map((r) => r.bereich)), ...eingabe.benutzer.map((r) => r.bereich)]);
  const ergebnis: Record<string, Umfang> = {};
  for (const bereich of bereiche) {
    let u = basis;
    const gebend = eingabe.gruppen.filter((g) => g.bereiche.includes(bereich));
    const regelnJeGruppe = gebend.map((g) => g.regeln.filter((r) => r.bereich === bereich));
    const offen = gebend.length === 0 || regelnJeGruppe.some((r) => r.length === 0);
    let eingeschraenkt = false;
    if (!offen) {
      u = schnitt(u, aus(regelnJeGruppe.flat()));
      eingeschraenkt = true;
    }
    const eigene = eingabe.benutzer.filter((r) => r.bereich === bereich);
    if (eigene.length > 0) {
      u = schnitt(u, aus(eigene));
      eingeschraenkt = true;
    }
    if (eingeschraenkt) ergebnis[bereich] = u;
  }
  return ergebnis;
}

const VOLL: Umfang = { gesellschaftIds: "alle", hausIds: "alle" };

/** Wirksamer Daten-Umfang eines Benutzers: Grundeinstellung und Ausschnitt je Bereich. */
export type Umfaenge = {
  /** Grundeinstellung (Freigaben, Sperren, Zuweisungen) */
  basis: Umfang;
  /** Je Bereich der wirksame Umfang, nur für Bereiche, die enger als die Grundeinstellung sind */
  bereiche: Partial<Record<Bereich, Umfang>>;
  /** Engster Umfang über alle eingeschränkten Bereiche (für Zugriffe ohne Bereich, z. B. API-Schlüssel) */
  engster: Umfang;
  /** Für den Hinweis „Ausschnitt: …“: je eingeschränktem Bereich, worauf er begrenzt ist */
  hinweise: Array<{ bereich: Bereich; ziele: string[] }>;
};

export const UMFANG_VOLL: Umfaenge = { basis: VOLL, bereiche: {}, engster: VOLL, hinweise: [] };


/**
 * Löst Grundeinstellung und Bereichs-Einschränkungen zu Umfängen auf (reine Rechnung auf dem Bestand).
 * Querschnitts-Bereiche (Übersicht, Suche, Berichte, KI …) werden zusätzlich mit den Ausschnitten
 * der Kernbereiche (Gesellschaften/Kredite, Häuser, Mieter) geschnitten.
 */
export function loeseUmfaenge(rechte: Pick<Rechte, "admin" | "alleDaten">, freigaben: Freigabe[], ausschnitt: AusschnittEingabe, bestand: Bestand): Omit<Umfaenge, "hinweise"> {
  if (rechte.admin) return UMFANG_VOLL;
  const basis = berechneUmfang({ alleDaten: rechte.alleDaten, freigaben }, bestand);
  const roh = berechneAusschnitte(basis, ausschnitt, bestand) as Partial<Record<Bereich, Umfang>>;
  const kern = KERN_BEREICHE.flatMap((b) => (roh[b] ? [roh[b]] : []));
  const bereiche: Partial<Record<Bereich, Umfang>> = { ...roh };
  if (kern.length > 0) for (const b of QUERSCHNITT_BEREICHE) bereiche[b] = kern.reduce(schnitt, roh[b] ?? basis);
  const engster = Object.entries(bereiche)
    .filter(([b]) => !(DATEN_BEREICHE as readonly string[]).includes(b))
    .reduce((u, [, x]) => schnitt(u, x), basis);
  return { basis, bereiche, engster };
}

