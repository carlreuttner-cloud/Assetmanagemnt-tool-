/**
 * Import einer DATEV-Summen- und Saldenliste (CSV-Export) in die GuV- und Bilanzposten eines
 * Geschäftsjahrs. Eigene Umsetzung ohne fremde Bibliotheken.
 *
 * Die Konten werden über Kontenbereiche des Kontenrahmens (SKR 03 oder SKR 04) einem Posten
 * zugeordnet. Das ist eine Standardzuordnung als Vorschlag: In der Vorschau steht jedes Konto mit
 * seinem Posten und lässt sich ändern. Konten ohne eindeutigen Bereich bleiben unzugeordnet
 * und werden als Lücke gezeigt, statt geraten zu werden. Gerechnet wird nur im Code.
 */
import { dezimal, type Decimal } from "../geld";
import { findeTabelle, leseCsv, leseZahl, normalisiere } from "./csv";

export const POSTEN = [
  "umsatzerloese",
  "sonstigeErtraege",
  "materialaufwand",
  "personalaufwand",
  "sonstigeAufwendungen",
  "abschreibungen",
  "zinsertraege",
  "zinsaufwendungen",
  "steuern",
  "anlagevermoegen",
  "umlaufvermoegen",
  "liquideMittel",
  "eigenkapital",
  "rueckstellungen",
  "verbindlichkeitenBanken",
  "sonstigeVerbindlichkeiten",
] as const;
export type Posten = (typeof POSTEN)[number];
/** Zuordnung eines Kontos: Posten, bewusst ignoriert (z. B. Vortrags- und statistische Konten) oder offen. */
export type Ziel = Posten | "ignorieren" | null;

/** Haben-Posten (Ertrag, Passiva) zählen Haben − Soll, alle anderen Soll − Haben. */
const HABEN_POSTEN = new Set<Posten>(["umsatzerloese", "sonstigeErtraege", "zinsertraege", "eigenkapital", "rueckstellungen", "verbindlichkeitenBanken", "sonstigeVerbindlichkeiten"]);
export const ERTRAG: Posten[] = ["umsatzerloese", "sonstigeErtraege", "zinsertraege"];
export const AUFWAND: Posten[] = ["materialaufwand", "personalaufwand", "sonstigeAufwendungen", "abschreibungen", "zinsaufwendungen", "steuern"];

export type Kontenrahmen = "SKR03" | "SKR04";
type Bereich = [von: number, bis: number, ziel: Ziel];

/** Standardbereiche (vierstellige Sachkonten). Lücken in der Liste = unzugeordnet. */
const BEREICHE: Record<Kontenrahmen, Bereich[]> = {
  SKR04: [
    [0, 999, "anlagevermoegen"],
    [1000, 1599, "umlaufvermoegen"],
    [1600, 1899, "liquideMittel"],
    [1900, 1999, "umlaufvermoegen"],
    [2000, 2999, "eigenkapital"],
    [3000, 3099, "rueckstellungen"],
    [3100, 3149, "sonstigeVerbindlichkeiten"],
    [3150, 3249, "verbindlichkeitenBanken"],
    [3250, 3999, "sonstigeVerbindlichkeiten"],
    [4000, 4799, "umsatzerloese"],
    [4800, 4999, "sonstigeErtraege"],
    [5000, 5999, "materialaufwand"],
    [6000, 6199, "personalaufwand"],
    [6200, 6299, "abschreibungen"],
    [6300, 6999, "sonstigeAufwendungen"],
    [7000, 7099, "sonstigeErtraege"],
    [7100, 7199, "zinsertraege"],
    [7300, 7399, "zinsaufwendungen"],
    [7600, 7699, "steuern"],
    [9000, 9999, "ignorieren"],
  ],
  SKR03: [
    [0, 599, "anlagevermoegen"],
    [600, 629, "sonstigeVerbindlichkeiten"],
    [630, 699, "verbindlichkeitenBanken"],
    [700, 799, "sonstigeVerbindlichkeiten"],
    [800, 899, "eigenkapital"],
    [950, 979, "rueckstellungen"],
    [980, 989, "umlaufvermoegen"],
    [990, 999, "sonstigeVerbindlichkeiten"],
    [1000, 1299, "liquideMittel"],
    [1300, 1599, "umlaufvermoegen"],
    [1600, 1799, "sonstigeVerbindlichkeiten"],
    [1800, 1999, "eigenkapital"],
    [2100, 2199, "zinsaufwendungen"],
    [2200, 2299, "steuern"],
    [2300, 2499, "sonstigeAufwendungen"],
    [2500, 2649, "sonstigeErtraege"],
    [2650, 2699, "zinsertraege"],
    [2700, 2799, "sonstigeErtraege"],
    [3000, 4099, "materialaufwand"],
    [4100, 4199, "personalaufwand"],
    [4200, 4819, "sonstigeAufwendungen"],
    [4820, 4899, "abschreibungen"],
    [4900, 4999, "sonstigeAufwendungen"],
    [8000, 8999, "umsatzerloese"],
    [9000, 9999, "ignorieren"],
  ],
};

/** Vorgeschlagener Posten eines Kontos; Personenkonten (fünf- und mehrstellig) als Forderung bzw. Verbindlichkeit. */
export function standardZiel(konto: string, rahmen: Kontenrahmen): Ziel {
  if (!/^\d+$/.test(konto)) return null;
  const n = Number(konto);
  if (konto.length >= 5) {
    // Debitoren 10000–69999, Kreditoren 70000–99999 (bei fünfstelligen Personenkonten)
    const kopf = Number(konto.slice(0, 5));
    if (kopf >= 10000 && kopf <= 69999) return "umlaufvermoegen";
    if (kopf >= 70000) return "sonstigeVerbindlichkeiten";
    return null;
  }
  for (const [von, bis, ziel] of BEREICHE[rahmen]) if (n >= von && n <= bis) return ziel;
  return null;
}

export interface SusaKonto {
  zeile: number;
  konto: string;
  bezeichnung: string;
  /** Saldo Soll − Haben */
  saldo: Decimal;
}

export interface GeleseneSusa {
  konten: SusaKonto[];
  fehler: "keineTabelle" | null;
  unlesbar: number[];
  /** Kopf der DATEV-Datei, z. B. Mandant, Wirtschaftsjahr, falls vorhanden */
  kopf: string | null;
}

export const DATEV_SPALTEN = {
  konto: ["konto", "kontonummer", "kontonr", "sachkonto", "kto"],
  bezeichnung: ["beschriftung", "kontobeschriftung", "kontobezeichnung", "bezeichnung", "kontenbezeichnung"],
  saldoSoll: ["saldosoll", "endsaldosoll", "sollsaldo"],
  saldoHaben: ["saldohaben", "endsaldohaben", "habensaldo"],
  saldo: ["saldo", "endsaldo", "saldoaktuell"],
  sh: ["sh", "sollhaben", "kz"],
} as const;

/** Liest eine Summen- und Saldenliste: Konto, Beschriftung und Saldo (als Soll/Haben-Spalten oder Saldo mit S/H). */
export function leseSusa(text: string): GeleseneSusa {
  const zeilen = leseCsv(text);
  const tabelle = findeTabelle(zeilen, DATEV_SPALTEN, (s) => s.konto !== undefined && (s.saldo !== undefined || (s.saldoSoll !== undefined && s.saldoHaben !== undefined)));
  if (!tabelle) return { konten: [], fehler: "keineTabelle", unlesbar: [], kopf: null };
  const sp = tabelle.spalten;
  const kopf = zeilen.slice(0, tabelle.index).map((z) => z.filter(Boolean).join(" ")).filter(Boolean).join(" · ").slice(0, 300) || null;
  const konten: SusaKonto[] = [];
  const unlesbar: number[] = [];
  for (let i = tabelle.index + 1; i < zeilen.length; i++) {
    const z = zeilen[i];
    const konto = (z[sp.konto!] ?? "").trim();
    if (!/^\d{1,9}$/.test(konto)) continue; // Summenzeilen, Leerzeilen, Klassenüberschriften
    let saldo: Decimal | null = null;
    if (sp.saldoSoll !== undefined && sp.saldoHaben !== undefined) {
      const s = (z[sp.saldoSoll] ?? "").trim();
      const h = (z[sp.saldoHaben] ?? "").trim();
      const sw = s ? leseZahl(s) : dezimal(0);
      const hw = h ? leseZahl(h) : dezimal(0);
      saldo = sw === null || hw === null ? null : sw.minus(hw);
    } else {
      const roh = (z[sp.saldo!] ?? "").trim();
      const w = roh ? leseZahl(roh) : dezimal(0);
      const kz = sp.sh !== undefined ? normalisiere(z[sp.sh] ?? "") : "";
      saldo = w === null ? null : kz === "h" ? w.abs().negated() : kz === "s" ? w.abs() : w;
    }
    if (saldo === null) {
      unlesbar.push(i + 1);
      continue;
    }
    konten.push({ zeile: i + 1, konto, bezeichnung: sp.bezeichnung !== undefined ? (z[sp.bezeichnung] ?? "").trim() : "", saldo });
  }
  return { konten, fehler: null, unlesbar, kopf };
}

export interface PostenErgebnis {
  werte: Partial<Record<Posten, Decimal>>;
  /** Konten ohne Zuordnung (mit Saldo ≠ 0) */
  offen: SusaKonto[];
  /** Erträge − Aufwendungen der zugeordneten GuV-Konten; null, wenn GuV-Konten offen sind */
  jahresergebnis: Decimal | null;
  /** Bilanzsumme Aktiva bzw. Passiva (einschließlich Jahresergebnis) */
  aktiva: Decimal;
  passiva: Decimal;
}

/** Summiert die Konten je Posten; Vorzeichen so, dass Erträge, Aufwand, Aktiva und Passiva positiv sind. */
export function summiere(konten: SusaKonto[], zuordnung: (k: SusaKonto) => Ziel): PostenErgebnis {
  const werte: Partial<Record<Posten, Decimal>> = {};
  const offen: SusaKonto[] = [];
  for (const k of konten) {
    const ziel = zuordnung(k);
    if (ziel === "ignorieren") continue;
    if (ziel === null) {
      if (!k.saldo.isZero()) offen.push(k);
      continue;
    }
    const wert = HABEN_POSTEN.has(ziel) ? k.saldo.negated() : k.saldo;
    werte[ziel] = (werte[ziel] ?? dezimal(0)).plus(wert);
  }
  const summe = (liste: Posten[]) => liste.reduce((s, p) => s.plus(werte[p] ?? 0), dezimal(0));
  const jahresergebnis = offen.length === 0 ? summe(ERTRAG).minus(summe(AUFWAND)) : null;
  return {
    werte,
    offen,
    jahresergebnis,
    aktiva: summe(["anlagevermoegen", "umlaufvermoegen", "liquideMittel"]),
    passiva: summe(["eigenkapital", "rueckstellungen", "verbindlichkeitenBanken", "sonstigeVerbindlichkeiten"]).plus(jahresergebnis ?? 0),
  };
}
