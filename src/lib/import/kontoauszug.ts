/**
 * Elektronische Kontoauszüge der Banken (CAMT.053 als XML, MT940 als Text) lesen. Übernommen
 * wird je Auszug nur der Schlusssaldo als belegter Saldo mit Quelle und Stichtag; Umsätze
 * werden gezählt, aber nicht als Restschuld verwendet.
 *
 * Eigene, bewusst kleine Leser ohne fremde Bibliotheken: CAMT wird über die bekannten
 * ISO-20022-Elemente gelesen (Stmt, Acct, Bal, Ntry), MT940 über die SWIFT-Felder
 * :20:, :25:, :28C:, :60F:, :61:, :62F:.
 */
import { dezimal, type Decimal } from "../geld";
import type { IsoDatum } from "../datum";

export type AuszugFormat = "CAMT053" | "MT940";
export type Richtung = "SOLL" | "HABEN";

export interface Kontoauszug {
  format: AuszugFormat;
  /** laufende Nummer in der Datei, ab 1 */
  nr: number;
  iban: string | null;
  /** Kontonummer bzw. sonstige Kontokennung (MT940 :25: ohne BLZ, CAMT Othr/Id) */
  kontonummer: string | null;
  blz: string | null;
  /** Auszugsnummer laut Bank, z. B. "12/1" oder CAMT ElctrncSeqNb */
  auszugNummer: string | null;
  /** Erstellungsdatum des Auszugs laut Bank */
  erstelltAm: IsoDatum | null;
  waehrung: string | null;
  anfangssaldo: { datum: IsoDatum; betrag: Decimal; richtung: Richtung } | null;
  /** Schlusssaldo (CAMT CLBD, MT940 :62F:/:62M:) */
  schlusssaldo: { datum: IsoDatum; betrag: Decimal; richtung: Richtung } | null;
  umsaetze: number;
}

export type AuszugFehler = "unbekanntesFormat" | "camt052" | "keinAuszug";

export interface GeleseneAuszuege {
  format: AuszugFormat | null;
  auszuege: Kontoauszug[];
  fehler: AuszugFehler | null;
}

// ---------------------------------------------------------------------------
// CAMT.053

/** Inhalt aller Elemente mit diesem Namen (ohne Namensraum-Präfix), nicht verschachtelt gleichnamig. */
function elemente(xml: string, name: string): string[] {
  const re = new RegExp(`<(?:[A-Za-z0-9_]+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[A-Za-z0-9_]+:)?${name}>`, "g");
  return [...xml.matchAll(re)].map((m) => m[1]);
}

function erstes(xml: string | undefined, name: string): string | null {
  if (xml === undefined) return null;
  const e = elemente(xml, name)[0];
  return e === undefined ? null : entschluessele(e.trim());
}

function entschluessele(text: string): string {
  return text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
}

const nurDatum = (text: string | null): IsoDatum | null => {
  const m = text?.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
};

function camtBetrag(text: string | null): Decimal | null {
  if (!text || !/^\d+(\.\d{1,5})?$/.test(text.trim())) return null;
  return dezimal(text.trim());
}

function camtSaldo(bal: string) {
  const betrag = camtBetrag(erstes(bal, "Amt"));
  // <Dt><Dt>2026-12-31</Dt></Dt> oder <Dt><DtTm>…</DtTm></Dt>
  const datum = bal.match(/<(?:\w+:)?(?:Dt|DtTm)>\s*(\d{4}-\d{2}-\d{2})/)?.[1] ?? null;
  const ind = erstes(bal, "CdtDbtInd");
  if (!betrag || !datum || (ind !== "CRDT" && ind !== "DBIT")) return null;
  return { datum, betrag, richtung: (ind === "DBIT" ? "SOLL" : "HABEN") as Richtung };
}

function leseCamt(xml: string): GeleseneAuszuege {
  if (/camt\.052/.test(xml) || /<(?:\w+:)?BkToCstmrAcctRpt[\s>]/.test(xml)) return { format: null, auszuege: [], fehler: "camt052" };
  const auszuege: Kontoauszug[] = [];
  for (const stmt of elemente(xml, "Stmt")) {
    const acct = elemente(stmt, "Acct")[0];
    const iban = erstes(acct, "IBAN");
    const othr = acct?.match(/<(?:\w+:)?Othr>\s*<(?:\w+:)?Id>([^<]+)</)?.[1]?.trim() ?? null;
    const salden = elemente(stmt, "Bal").map((b) => ({ code: erstes(elemente(b, "Tp")[0], "Cd"), saldo: camtSaldo(b) }));
    const finde = (code: string) => salden.find((s) => s.code === code)?.saldo ?? null;
    // Umsätze stehen nach den Salden; Bal-Elemente enthalten keine Ntry.
    auszuege.push({
      format: "CAMT053",
      nr: auszuege.length + 1,
      iban: iban ? normalisiereIban(iban) : null,
      kontonummer: othr,
      blz: null,
      auszugNummer: erstes(stmt, "ElctrncSeqNb") ?? erstes(stmt, "LglSeqNb") ?? (erstes(stmt, "Id")?.includes("<") ? null : erstes(stmt, "Id")),
      erstelltAm: nurDatum(erstes(stmt, "CreDtTm")),
      waehrung: erstes(acct, "Ccy") ?? (stmt.match(/<(?:\w+:)?Amt[^>]*Ccy="([A-Z]{3})"/)?.[1] ?? null),
      anfangssaldo: finde("OPBD") ?? finde("PRCD"),
      schlusssaldo: finde("CLBD"),
      umsaetze: elemente(stmt, "Ntry").length,
    });
  }
  return { format: "CAMT053", auszuege, fehler: auszuege.length === 0 ? "keinAuszug" : null };
}

// ---------------------------------------------------------------------------
// MT940

const MT_SALDO = /^([CD])(\d{2})(\d{2})(\d{2})([A-Z]{3})(\d+(?:,\d*)?)$/;

function mtSaldo(feld: string | undefined): { saldo: Kontoauszug["schlusssaldo"]; waehrung: string | null } {
  const m = feld?.replace(/\s/g, "").match(MT_SALDO);
  if (!m) return { saldo: null, waehrung: null };
  const jahr = Number(m[2]) + 2000;
  const betrag = dezimal(m[6].replace(",", ".").replace(/\.$/, "") || "0");
  return { saldo: { datum: `${jahr}-${m[3]}-${m[4]}`, betrag, richtung: m[1] === "D" ? "SOLL" : "HABEN" }, waehrung: m[5] };
}

/** Zerlegt einen MT940-Block in Felder; Folgezeilen gehören zum vorherigen Feld. */
function mtFelder(block: string): Array<{ tag: string; wert: string }> {
  const felder: Array<{ tag: string; wert: string }> = [];
  for (const zeile of block.split("\n")) {
    const m = zeile.match(/^:(\d{2}[A-Z]?):(.*)$/);
    if (m) felder.push({ tag: m[1], wert: m[2].trim() });
    else if (felder.length > 0 && zeile.trim() && zeile.trim() !== "-") felder[felder.length - 1].wert += `\n${zeile.trim()}`;
  }
  return felder;
}

function leseMt940(text: string): GeleseneAuszuege {
  const sauber = text.replace(/\r\n?/g, "\n").replace(/\{[^{}]*:/g, "\n").replace(/[{}]/g, "\n");
  // Auszüge beginnen mit :20:; ein Block endet vor dem nächsten :20:
  const bloecke = sauber.split(/\n(?=:20:)/).filter((b) => /:20:/.test(b) && /:62[FM]:/.test(b));
  const auszuege: Kontoauszug[] = [];
  for (const block of bloecke) {
    const felder = mtFelder(block.slice(block.indexOf(":20:")));
    const wert = (tag: string) => felder.find((f) => f.tag === tag)?.wert;
    const konto = (wert("25") ?? "").split("\n")[0].replace(/\s/g, "");
    let iban: string | null = null;
    let blz: string | null = null;
    let kontonummer: string | null = null;
    if (/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(konto)) iban = normalisiereIban(konto);
    else {
      const teile = konto.split("/");
      if (teile.length === 2) {
        blz = teile[0] || null;
        kontonummer = teile[1].replace(/[A-Z]{3}$/, "") || null;
      } else kontonummer = konto || null;
    }
    const anfang = mtSaldo(wert("60F") ?? wert("60M"));
    const schluss = mtSaldo(wert("62F") ?? wert("62M"));
    auszuege.push({
      format: "MT940",
      nr: auszuege.length + 1,
      iban,
      kontonummer,
      blz,
      auszugNummer: wert("28C")?.split("\n")[0] ?? wert("28")?.split("\n")[0] ?? null,
      erstelltAm: null,
      waehrung: schluss.waehrung ?? anfang.waehrung,
      anfangssaldo: anfang.saldo,
      schlusssaldo: schluss.saldo,
      umsaetze: felder.filter((f) => f.tag === "61").length,
    });
  }
  return { format: "MT940", auszuege, fehler: auszuege.length === 0 ? "keinAuszug" : null };
}

// ---------------------------------------------------------------------------

export function normalisiereIban(iban: string): string {
  return iban.replace(/\s/g, "").toUpperCase();
}

export function leseKontoauszuege(text: string): GeleseneAuszuege {
  const anfang = text.trimStart().slice(0, 4000);
  if (anfang.startsWith("<") || /<\?xml/.test(anfang)) {
    if (/BkToCstmrStmt|camt\.053|camt\.052|BkToCstmrAcctRpt/.test(text)) return leseCamt(text);
    return { format: null, auszuege: [], fehler: "unbekanntesFormat" };
  }
  if (/(^|\n|\{4:\s*\n?):20:/.test(text) && /:25:/.test(text)) return leseMt940(text);
  return { format: null, auszuege: [], fehler: "unbekanntesFormat" };
}

/** Deutsche IBAN: BLZ und Kontonummer (ohne führende Nullen), sonst null. */
export function ibanTeile(iban: string | null): { blz: string; kontonummer: string } | null {
  const i = iban ? normalisiereIban(iban) : "";
  if (!/^DE\d{20}$/.test(i)) return null;
  return { blz: i.slice(4, 12), kontonummer: i.slice(12).replace(/^0+/, "") };
}

export type KreditKennung = { id: string; iban: string | null; kreditnummer: string | null };
export type Zuordnung = { kreditId: string; ueber: "iban" | "kontonummer" | "kreditnummer" } | null;

const ohneNullen = (s: string) => s.replace(/\s/g, "").replace(/^0+/, "").toLowerCase();

/** Ordnet einen Auszug einem Kredit zu: zuerst über die IBAN, dann über BLZ und Kontonummer, dann über die Kreditnummer. */
export function ordneZu(a: Kontoauszug, kredite: KreditKennung[]): Zuordnung {
  if (a.iban) {
    const k = kredite.find((x) => x.iban && normalisiereIban(x.iban) === a.iban);
    if (k) return { kreditId: k.id, ueber: "iban" };
  }
  const nummer = a.kontonummer ?? ibanTeile(a.iban)?.kontonummer ?? null;
  const blz = a.blz ?? ibanTeile(a.iban)?.blz ?? null;
  if (nummer) {
    const k = kredite.find((x) => {
      const t = ibanTeile(x.iban);
      return t !== null && ohneNullen(t.kontonummer) === ohneNullen(nummer) && (blz === null || t.blz === blz);
    });
    if (k) return { kreditId: k.id, ueber: "kontonummer" };
    const n = kredite.find((x) => x.kreditnummer && ohneNullen(x.kreditnummer) === ohneNullen(nummer));
    if (n) return { kreditId: n.id, ueber: "kreditnummer" };
  }
  return null;
}

/** Soll-Saldo auf einem Darlehenskonto = Restschuld; Haben-Saldo = Guthaben (nie mit der Restschuld verrechnet). */
export function saldoArt(r: Richtung): "DARLEHEN" | "GUTHABEN" {
  return r === "SOLL" ? "DARLEHEN" : "GUTHABEN";
}
