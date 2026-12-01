import { describe, expect, it } from "vitest";
import { sammleFristen, type FristEingabe } from "@/lib/fristen";
import { texte } from "@/i18n";
import { NOTIZ_BEREICH, aufgabenTitel, istIntern, istNotizZahl, notizBedingung, notizBezug, notizSichtbar, notizUmfang } from "@/lib/notizen";

describe("Notizen: Sichtbarkeit", () => {
  const intern = { intern: true, gruppenIds: [] };
  const investor = { intern: false, gruppenIds: ["g-inv"] };

  it("interne Benutzer sind nur Admin und Mitarbeiter", () => {
    expect(["ADMIN", "MITARBEITER", "INVESTOR", "HAUSVERWALTUNG", "BANK", "EXTERN"].filter(istIntern)).toEqual(["ADMIN", "MITARBEITER"]);
  });

  it("interne Notizen sieht kein Investor und keine Hausverwaltung, auch nicht mit Gruppen", () => {
    expect(notizSichtbar({ sichtbarkeit: "INTERN", gruppenIds: [] }, intern)).toBe(true);
    expect(notizSichtbar({ sichtbarkeit: "INTERN", gruppenIds: [] }, investor)).toBe(false);
    // widersprüchliche Daten (intern, aber Gruppe eingetragen) bleiben intern
    expect(notizSichtbar({ sichtbarkeit: "INTERN", gruppenIds: ["g-inv"] }, investor)).toBe(false);
  });

  it("für Gruppen freigegebene Notizen sehen nur Mitglieder dieser Gruppen", () => {
    const n = { sichtbarkeit: "GRUPPEN" as const, gruppenIds: ["g-inv"] };
    expect(notizSichtbar(n, investor)).toBe(true);
    expect(notizSichtbar(n, { intern: false, gruppenIds: ["g-hv"] })).toBe(false);
    expect(notizSichtbar(n, { intern: false, gruppenIds: [] })).toBe(false);
    expect(notizSichtbar(n, intern)).toBe(true);
  });

  it("die Datenbank-Bedingung schränkt nur nicht interne Leser ein", () => {
    expect(notizBedingung(undefined)).toBeUndefined();
    expect(notizBedingung(intern)).toBeUndefined();
    expect(notizBedingung(investor)).toEqual({ sichtbarkeit: "GRUPPEN", gruppen: { some: { gruppeId: { in: ["g-inv"] } } } });
    // ohne Gruppe trifft die Bedingung nichts
    expect(notizBedingung({ intern: false, gruppenIds: [] })).toEqual({ sichtbarkeit: "GRUPPEN", gruppen: { some: { gruppeId: { in: [] } } } });
  });
});

describe("Notizen: Bezug und Umfang", () => {
  const leer = { gesellschaftId: null, hausId: null, kreditId: null, mieterId: null, dokumentId: null };

  it("das engste Objekt bestimmt Art und Link", () => {
    expect(notizBezug({ ...leer, gesellschaftId: "g" })).toEqual({ art: "gesellschaft", id: "g", href: "/gesellschaften/g" });
    expect(notizBezug({ ...leer, gesellschaftId: "g", hausId: "h" })?.art).toBe("haus");
    expect(notizBezug({ ...leer, gesellschaftId: "g", kreditId: "k" })?.href).toBe("/gesellschaften/kredite/k");
    expect(notizBezug({ ...leer, gesellschaftId: "g", hausId: "h", mieterId: "m" })?.art).toBe("mieter");
    expect(notizBezug({ ...leer, gesellschaftId: "g", hausId: "h", dokumentId: "d" })?.art).toBe("dokument");
    expect(notizBezug({ ...leer, gesellschaftId: "g", hausId: "h", einheitId: "e" })?.art).toBe("einheit");
    expect(notizBezug(leer)).toBeNull();
  });

  it("jede Art hat einen Bereich, dessen Recht nötig ist", () => {
    expect(NOTIZ_BEREICH).toEqual({ gesellschaft: "gesellschaften", haus: "haeuser", kredit: "gesellschaften", mieter: "mieter", dokument: "dokumente", einheit: "haeuser" });
  });

  it("voller Umfang braucht keine Bedingung, sonst gilt Haus vor Gesellschaft", () => {
    expect(notizUmfang({ gesellschaftIds: "alle", hausIds: "alle" })).toBeUndefined();
    expect(notizUmfang({ gesellschaftIds: ["g1"], hausIds: ["h1"] })).toEqual({
      OR: [{ hausId: { in: ["h1"] } }, { hausId: null, gesellschaftId: { in: ["g1"] } }, { hausId: null, gesellschaftId: null }],
    });
  });

  it("Zahlen und Aufgabentitel", () => {
    expect(istNotizZahl("ltv")).toBe(true);
    expect(istNotizZahl("sollJahr")).toBe(false);
    expect(aufgabenTitel("  Bank anrufen\nwegen Verlängerung ")).toBe("Bank anrufen");
    expect(aufgabenTitel("x".repeat(200))).toHaveLength(120);
  });
});

describe("Notizen mit Fälligkeit im Fristen-Kalender", () => {
  const t = texte("de").fristen;
  const e: FristEingabe = {
    kredite: [],
    mietverhaeltnisse: [],
    notizen: [
      { id: "n1", text: "Nachbewertung anfragen\nDetails folgen", objekt: "Lindenhof 1", href: "/notizen?n=n1", gesellschaftId: "g1", gesellschaft: "Lindenhof KG", faelligAm: "2026-12-18", autor: "Carl" },
      { id: "n2", text: "Später", objekt: "Lindenhof 2", href: "/notizen?n=n2", gesellschaftId: "g1", gesellschaft: "Lindenhof KG", faelligAm: "2028-01-01", autor: "Carl" },
    ],
  };

  it("erscheint als eigene Art mit Verfasser und erster Zeile; außerhalb des Zeitraums nicht", () => {
    const { fristen } = sammleFristen(e, "2026-11-30", "2027-05-30", t, (d) => d);
    expect(fristen).toHaveLength(1);
    expect(fristen[0]).toMatchObject({ art: "notiz", datum: "2026-12-18", titel: "Lindenhof 1", unter: "Lindenhof KG", href: "/notizen?n=n1" });
    expect(fristen[0].grundlage).toBe("Notiz von Carl: Nachbewertung anfragen");
  });
});
