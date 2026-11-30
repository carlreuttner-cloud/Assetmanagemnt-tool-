import { describe, expect, it } from "vitest";
import { beteiligte, exitWert, type Beteiligung } from "@/lib/beteiligte";
import { dezimal } from "@/lib/geld";
import { kontosummen } from "@/lib/kapitalkonto";
import type { GesellschafterAnteil } from "@/lib/waterfall";

const d = dezimal;
function anteil(
  id: string,
  summe: string | null,
  darlehen = "0",
): GesellschafterAnteil {
  return {
    id,
    name: id,
    einlagen: d(100),
    rueckzahlungenBisher: d(0),
    ausschuettungenBisher: d(0),
    offeneEinlage: d(100),
    offeneVorzugsrendite: d(0),
    darlehen: d(darlehen),
    rueckzahlung: summe === null ? null : d(100),
    vorzugsrendite: summe === null ? null : d(0),
    gewinn: summe === null ? null : d(summe).minus(100),
    summe: summe === null ? null : d(summe),
    multiple: summe === null ? null : d(summe).dividedBy(100),
    gesamt: summe === null ? null : d(summe).plus(darlehen),
  };
}
function bet(
  id: string,
  investor: Beteiligung["investor"],
  exit: GesellschafterAnteil | null,
  ausschuettung = "0",
): Beteiligung {
  return {
    gesellschafterId: id,
    name: `GS ${id}`,
    investor,
    gesellschaft: { id: `g-${id}`, name: `Gesellschaft ${id}` },
    beteiligungProzent: d(50),
    konto: kontosummen([
      { art: "EINLAGE", datum: "2020-01-01", betrag: d(100) },
      { art: "AUSSCHUETTUNG", datum: "2021-01-01", betrag: d(ausschuettung) },
    ]),
    exit,
    luecken: [],
  };
}

describe("Beteiligte", () => {
  const anna = { id: "i1", name: "Anna", art: "PERSON" as const };
  it("fasst Beteiligungen je Investor zusammen und rechnet das Multiple", () => {
    const [p] = beteiligte([
      bet("a", anna, anteil("a", "150"), "10"),
      bet("b", anna, anteil("b", "120", "30")),
    ]);
    expect(p.beteiligungen).toHaveLength(2);
    expect(p.einlagen.toFixed(2)).toBe("200.00");
    expect(p.bisherErhalten.toFixed(2)).toBe("10.00");
    // 150 + (120 + 30 Darlehen)
    expect(p.exitBekannt.toFixed(2)).toBe("300.00");
    expect(p.multiple?.toFixed(3)).toBe("1.550");
  });
  it("unbekannter Exit-Wert wird nicht als 0 gezählt, Multiple bleibt unbekannt", () => {
    const [p] = beteiligte([
      bet("a", anna, anteil("a", "150")),
      bet("b", anna, null),
    ]);
    expect(p.exitUnbekannt).toBe(1);
    expect(p.exitBekannt.toFixed(2)).toBe("150.00");
    expect(p.multiple).toBeNull();
    expect(exitWert(anteil("x", null))).toBeNull();
  });
  it("Gesellschafter ohne Investor bleiben einzeln und gelten als nicht zugeordnet", () => {
    const liste = beteiligte([
      bet("a", null, null),
      bet("b", null, null),
      bet("c", { id: "i2", name: "Bau GmbH", art: "UNTERNEHMEN" }, null),
    ]);
    expect(liste.map((p) => p.art).sort()).toEqual([
      "OHNE_ZUORDNUNG",
      "OHNE_ZUORDNUNG",
      "UNTERNEHMEN",
    ]);
  });
});
