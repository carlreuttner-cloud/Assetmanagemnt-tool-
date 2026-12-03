/**
 * Die beschleunigten Grundfunktionen (Datum, Dezimalzahl, Restschuld, Tilgungsplan-Verzeichnis) müssen
 * exakt dasselbe liefern wie die früheren, einfachen Fassungen. Die alten Fassungen stehen hier als Referenz.
 */
import { describe, expect, it } from "vitest";
import { Prisma } from "@/generated/prisma/client";
import { isoDatum, istIsoDatum, monatsNummer } from "@/lib/datum";
import { Decimal, dezimal } from "@/lib/geld";
import { restschuldNachweis, sortiereBuchungen, type BuchungDaten, type KreditDaten } from "@/lib/kredit";

const zwei = (n: number) => String(n).padStart(2, "0");
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const istIsoAlt = (text: string) => {
  if (!ISO.test(text)) return false;
  const d = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === text;
};
const monatsNummerAlt = (datum: string) => {
  const [jahr, monat] = datum.split("-").map(Number);
  return jahr * 12 + monat - 1;
};

describe("schnelle Wege liefern dasselbe wie die einfachen Fassungen", () => {
  it("istIsoDatum, monatsNummer und isoDatum für alle Tage vieler Jahre (auch ungültige)", () => {
    const abweichungen: string[] = [];
    for (const jahr of [0, 1, 999, 1000, 1899, 1900, 1999, 2000, 2023, 2024, 2025, 2026, 2100, 2400, 9999]) {
      for (let monat = 0; monat <= 13; monat++) {
        for (let tag = 0; tag <= 32; tag++) {
          const text = `${String(jahr).padStart(4, "0")}-${zwei(monat)}-${zwei(tag)}`;
          const gueltig = istIsoAlt(text);
          if (istIsoDatum(text) !== gueltig) abweichungen.push(`istIsoDatum ${text}`);
          if (!gueltig) continue;
          if (monatsNummer(text) !== monatsNummerAlt(text)) abweichungen.push(`monatsNummer ${text}`);
          const d = new Date(`${text}T00:00:00Z`);
          if (isoDatum(d) !== d.toISOString().slice(0, 10)) abweichungen.push(`isoDatum ${text}`);
        }
      }
    }
    expect(abweichungen).toEqual([]);
  });

  it("istIsoDatum lehnt andere Schreibweisen ab", () => {
    for (const text of ["", "2024", "2024-1-1", "2024-01", "2024/01/01", " 2024-01-01", "2024-01-01 ", "2024-01-01T00:00:00Z", "abcd-ef-gh", "2023-02-29", "1900-02-29", "2024-04-31"]) {
      expect(istIsoDatum(text), text).toBe(istIsoAlt(text));
    }
    expect(istIsoDatum("2024-02-29")).toBe(true);
    expect(istIsoDatum("2000-02-29")).toBe(true);
  });

  it("monatsNummer versteht weiterhin Monatsangaben ohne Tag und einstellige Monate", () => {
    for (const text of ["2024-03", "2024-3", "2024-12", "2024-1-05", "0001-01-01"]) expect(monatsNummer(text), text).toBe(monatsNummerAlt(text));
  });

  it("isoDatum: Uhrzeit, Jahresgrenzen und Jahre außerhalb von 1000–9999", () => {
    for (const d of [new Date("2024-12-31T23:59:59.999Z"), new Date("2024-02-29T12:00:00Z"), new Date("0999-12-31T00:00:00Z"), new Date(Date.UTC(-5, 0, 1)), new Date(Date.UTC(12000, 5, 15))]) {
      expect(isoDatum(d)).toBe(d.toISOString().slice(0, 10));
    }
    expect(isoDatum(null)).toBeNull();
  });

  it("dezimal übernimmt Prisma.Decimal exakt", () => {
    for (const text of ["0", "-0", "1", "-1", "0.01", "1234567.89", "99999999999999.99", "0.000001", "123.456000", "-98765.4321", "1e-9", "1e21", "123456789012345678901234567890.123456789"]) {
      const p = new Prisma.Decimal(text);
      const d = dezimal(p);
      expect(d).toBeInstanceOf(Decimal);
      expect(d.toFixed(), text).toBe(p.toFixed());
      expect(d.plus("0.005").toFixed(), text).toBe(new Decimal(p.toFixed()).plus("0.005").toFixed());
      expect(d.times(3).dividedBy(7).toFixed(), text).toBe(new Decimal(p.toFixed()).times(3).dividedBy(7).toFixed());
    }
  });

  it("restschuldNachweis wählt dieselbe Buchung wie die sortierte Liste (auch bei gleichem Tag und gleicher Art)", () => {
    const arten = ["AUSZAHLUNG", "ZINS", "GEBUEHR", "SONSTIGES", "TILGUNG", "SONDERTILGUNG"] as const;
    let zufall = 7;
    const naechste = () => (zufall = (zufall * 1103515245 + 12345) % 2147483648);
    for (let lauf = 0; lauf < 300; lauf++) {
      const buchungen: BuchungDaten[] = Array.from({ length: 1 + (naechste() % 12) }, (_, i) => ({
        datum: `2025-0${1 + (naechste() % 3)}-${zwei(1 + (naechste() % 3))}`,
        art: arten[naechste() % arten.length],
        betrag: dezimal(100),
        saldoNach: naechste() % 4 === 0 ? null : dezimal(1000 * lauf + i),
      }));
      const stichtag = `2025-0${1 + (naechste() % 3)}-${zwei(1 + (naechste() % 4))}`;
      const k = { auszahlungsdatum: null, salden: [], buchungen } as unknown as KreditDaten;
      const mitSaldo = sortiereBuchungen(buchungen.filter((b) => b.saldoNach !== null && b.datum <= stichtag));
      const erwartet = mitSaldo[mitSaldo.length - 1];
      const n = restschuldNachweis(k, stichtag);
      if (!erwartet) expect(n).toBeNull();
      else expect({ betrag: n?.betrag.toFixed(), stichtag: n?.stichtag }).toEqual({ betrag: erwartet.saldoNach!.toFixed(), stichtag: erwartet.datum });
    }
  });
});
