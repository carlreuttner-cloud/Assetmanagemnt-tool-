/**
 * Ausschnitt je Bereich (Ergänzung zur Rechteverwaltung): reine Regeln und Datenbankbedingungen.
 * Die Prüfung gegen die Datenbank (Suche, Export, Berichte) steht in test/rechte-ausschnitt-db.test.ts.
 */
import { describe, expect, it } from "vitest";
import { berechneAusschnitte, berechneUmfang, haeuserDerHausverwaltung, loeseUmfaenge, schnitt, type Bestand, type Umfang } from "@/lib/auth/umfang";
import { ausschnittInAuswahl, bewertungBedingung, dokumentAusschnitt } from "@/lib/db/mandant";

const bestand: Bestand = {
  gesellschaften: [
    { id: "g1", portfolioId: "p1" },
    { id: "g2", portfolioId: "p1" },
    { id: "g3", portfolioId: "p2" },
  ],
  haeuser: [
    { id: "h1", gesellschaftId: "g1" },
    { id: "h2", gesellschaftId: "g1" },
    { id: "h3", gesellschaftId: "g2" },
    { id: "h4", gesellschaftId: "g3" },
  ],
  // h1 und h3 bei Hausverwaltung X, h2 und h4 bei Y; h2 wechselt am 01.07.2026 von Y zu X.
  zuordnungen: [
    { hausId: "h1", hausverwaltungId: "X", von: "2020-01-01", bis: null },
    { hausId: "h3", hausverwaltungId: "X", von: "2021-01-01", bis: null },
    { hausId: "h2", hausverwaltungId: "Y", von: "2020-01-01", bis: "2026-06-30" },
    { hausId: "h2", hausverwaltungId: "X", von: "2026-07-01", bis: null },
    { hausId: "h4", hausverwaltungId: "Y", von: "2020-01-01", bis: null },
  ],
  heute: "2026-05-01",
};
const ALLE: Umfang = { gesellschaftIds: "alle", hausIds: "alle" };
const ziel = (z: Partial<{ portfolioId: string; gesellschaftId: string; hausId: string; hausverwaltungId: string }>) => ({ portfolioId: null, gesellschaftId: null, hausId: null, hausverwaltungId: null, ...z });

describe("Hausverwaltung als Ebene", () => {
  it("liefert die Häuser, die die Hausverwaltung am Stichtag betreut", () => {
    expect(haeuserDerHausverwaltung(bestand, "X").sort()).toEqual(["h1", "h3"]);
    expect(haeuserDerHausverwaltung(bestand, "Y").sort()).toEqual(["h2", "h4"]);
  });

  it("folgt einem Wechsel der Hausverwaltung ab dem Wechseldatum", () => {
    const vorher = { ...bestand, heute: "2026-06-30" };
    const nachher = { ...bestand, heute: "2026-07-01" };
    expect(haeuserDerHausverwaltung(vorher, "Y")).toContain("h2");
    expect(haeuserDerHausverwaltung(vorher, "X")).not.toContain("h2");
    expect(haeuserDerHausverwaltung(nachher, "X")).toContain("h2");
    expect(haeuserDerHausverwaltung(nachher, "Y")).not.toContain("h2");
  });

  it("gibt als Grundeinstellung nur die Häuser frei, nicht die Gesellschaften", () => {
    const u = berechneUmfang({ alleDaten: false, freigaben: [{ freigabe: true, ...ziel({ hausverwaltungId: "X" }) }] }, bestand);
    expect(u).toEqual({ gesellschaftIds: [], hausIds: ["h1", "h3"] });
  });

  it("lässt sich für einen Benutzer auch sperren", () => {
    const u = berechneUmfang({ alleDaten: true, freigaben: [{ freigabe: false, ...ziel({ hausverwaltungId: "Y" }) }] }, bestand);
    expect(u.hausIds).toEqual(["h1", "h3"]);
  });
});

describe("Ausschnitt je Bereich", () => {
  const gruppe = (bereiche: string[], regeln: Array<ReturnType<typeof ziel> & { bereich: string }>) => ({ bereiche, regeln });

  it("ohne Einschränkung gibt es keinen eigenen Ausschnitt", () => {
    expect(berechneAusschnitte(ALLE, { gruppen: [gruppe(["bewertung"], [])], benutzer: [] }, bestand)).toEqual({});
  });

  it("„Bewertungen nur Hausverwaltung X“: nur deren Häuser, ihre Gesellschaften bleiben als Rahmen", () => {
    const a = berechneAusschnitte(ALLE, { gruppen: [gruppe(["haeuser", "bewertung"], [{ bereich: "bewertung", ...ziel({ hausverwaltungId: "X" }) }])], benutzer: [] }, bestand);
    expect(a).toEqual({ bewertung: { gesellschaftIds: ["g1", "g2"], hausIds: ["h1", "h3"] } });
  });

  it("die engere Regel gewinnt: Der Ausschnitt erweitert die Grundeinstellung nie", () => {
    const basis: Umfang = { gesellschaftIds: ["g1"], hausIds: ["h1", "h2"] };
    const a = berechneAusschnitte(basis, { gruppen: [gruppe(["bewertung"], [{ bereich: "bewertung", ...ziel({ portfolioId: "p1" }) }, { bereich: "bewertung", ...ziel({ hausId: "h4" }) }])], benutzer: [] }, bestand);
    expect(a.bewertung).toEqual({ gesellschaftIds: ["g1"], hausIds: ["h1", "h2"] });
    const enger = berechneAusschnitte(basis, { gruppen: [gruppe(["bewertung"], [{ bereich: "bewertung", ...ziel({ hausId: "h2" }) }])], benutzer: [] }, bestand);
    expect(enger.bewertung).toEqual({ gesellschaftIds: ["g1"], hausIds: ["h2"] });
  });

  it("mehrere Gruppen: Ausschnitte gelten zusammen, eine Gruppe ohne Ausschnitt lässt den Bereich offen", () => {
    const x = gruppe(["bewertung"], [{ bereich: "bewertung", ...ziel({ hausverwaltungId: "X" }) }]);
    const p2 = gruppe(["bewertung"], [{ bereich: "bewertung", ...ziel({ portfolioId: "p2" }) }]);
    const offen = gruppe(["bewertung"], []);
    const nurDokumente = gruppe(["dokumente"], []);
    expect(berechneAusschnitte(ALLE, { gruppen: [x, p2], benutzer: [] }, bestand).bewertung?.hausIds).toEqual(["h1", "h3", "h4"]);
    expect(berechneAusschnitte(ALLE, { gruppen: [x, offen], benutzer: [] }, bestand)).toEqual({});
    // Eine Gruppe ohne Recht im Bereich öffnet ihn nicht.
    expect(berechneAusschnitte(ALLE, { gruppen: [x, nurDokumente], benutzer: [] }, bestand).bewertung?.hausIds).toEqual(["h1", "h3"]);
  });

  it("ein Ausschnitt am Benutzer engt zusätzlich zu den Gruppen ein", () => {
    const x = gruppe(["bewertung"], [{ bereich: "bewertung", ...ziel({ hausverwaltungId: "X" }) }]);
    const a = berechneAusschnitte(ALLE, { gruppen: [x], benutzer: [{ bereich: "bewertung", ...ziel({ gesellschaftId: "g1" }) }] }, bestand);
    expect(a.bewertung).toEqual({ gesellschaftIds: ["g1"], hausIds: ["h1"] });
  });

  it("nach dem Wechsel der Hausverwaltung gehört das Haus zum Ausschnitt der neuen", () => {
    const eingabe = { gruppen: [gruppe(["bewertung"], [{ bereich: "bewertung", ...ziel({ hausverwaltungId: "X" }) }])], benutzer: [] };
    expect(berechneAusschnitte(ALLE, eingabe, bestand).bewertung?.hausIds).not.toContain("h2");
    expect(berechneAusschnitte(ALLE, eingabe, { ...bestand, heute: "2026-07-01" }).bewertung?.hausIds).toContain("h2");
  });
});

describe("Umfänge je Benutzer", () => {
  const rechte = { admin: false, alleDaten: true };

  it("Admins sind nie eingeschränkt", () => {
    const u = loeseUmfaenge({ admin: true, alleDaten: true }, [], { gruppen: [{ bereiche: ["bewertung"], regeln: [{ bereich: "bewertung", ...ziel({ hausId: "h1" }) }] }], benutzer: [] }, bestand);
    expect(u.basis).toEqual(ALLE);
    expect(u.bereiche).toEqual({});
  });

  it("Bewertungen und Dokumente engen Übersicht, Suche und Berichte nicht ein (sie gelten in der Datenbank)", () => {
    const u = loeseUmfaenge(rechte, [], { gruppen: [{ bereiche: ["bewertung", "suche"], regeln: [{ bereich: "bewertung", ...ziel({ hausverwaltungId: "X" }) }] }], benutzer: [] }, bestand);
    expect(Object.keys(u.bereiche)).toEqual(["bewertung"]);
    expect(u.engster).toEqual(ALLE);
  });

  it("ein Ausschnitt für Mieter gilt auch für Übersicht, Suche, Berichte und KI (die engere Regel gewinnt)", () => {
    const u = loeseUmfaenge(rechte, [], { gruppen: [{ bereiche: ["mieter", "haeuser", "suche"], regeln: [{ bereich: "mieter", ...ziel({ hausverwaltungId: "X" }) }] }], benutzer: [] }, bestand);
    expect(u.bereiche.mieter?.hausIds).toEqual(["h1", "h3"]);
    for (const b of ["uebersicht", "suche", "berichte", "kiAssistent", "szenarien"] as const) expect(u.bereiche[b]?.hausIds).toEqual(["h1", "h3"]);
    // Häuser selbst bleiben offen, der engste Umfang (ohne Bereich, z. B. API-Schlüssel) ist der der Mieter.
    expect(u.bereiche.haeuser).toBeUndefined();
    expect(u.engster.hausIds).toEqual(["h1", "h3"]);
  });

  it("Schnittmenge zweier Umfänge", () => {
    expect(schnitt(ALLE, { gesellschaftIds: ["g1"], hausIds: ["h1"] })).toEqual({ gesellschaftIds: ["g1"], hausIds: ["h1"] });
    expect(schnitt({ gesellschaftIds: ["g1", "g2"], hausIds: ["h1", "h3"] }, { gesellschaftIds: ["g2", "g3"], hausIds: ["h3", "h4"] })).toEqual({ gesellschaftIds: ["g2"], hausIds: ["h3"] });
  });
});

describe("Bedingungen in der Datenbankschicht", () => {
  const u: Umfang = { gesellschaftIds: ["g1"], hausIds: ["h1"] };

  it("Bewertungen werden auf die Häuser des Ausschnitts begrenzt", () => {
    expect(bewertungBedingung(u)).toEqual({ hausId: { in: ["h1"] } });
    expect(bewertungBedingung(undefined)).toBeUndefined();
    expect(bewertungBedingung(ALLE)).toBeUndefined();
  });

  it("Dokumente richten sich nach ihrem engsten Bezug; ohne Bezug sind sie nicht sichtbar", () => {
    const b = dokumentAusschnitt(u) as { OR: Array<Record<string, unknown>> };
    expect(b.OR[0]).toEqual({ hausId: { in: ["h1"] } });
    expect(b.OR.at(-1)).toEqual({ hausId: null, einheitId: null, mietverhaeltnisId: null, kreditId: null, gesellschaftId: { in: ["g1"] } });
    expect(JSON.stringify(b)).not.toContain('"OR":[]');
    expect(dokumentAusschnitt(ALLE)).toBeUndefined();
  });

  it("verschachtelte Listen (include, select, _count) bekommen die Bedingung ebenfalls", () => {
    const bew = bewertungBedingung(u)!;
    const args = ausschnittInAuswahl(
      { where: { id: "x" }, include: { verkehrswerte: true, gutachten: { where: { stichtag: 1 }, select: { id: true } }, einheiten: { include: { dokumente: true } }, _count: { select: { verkehrswerte: true, einheiten: true } } } },
      { bewertung: bew },
      "Haus",
    ) as { include: Record<string, unknown> };
    expect(args.include.verkehrswerte).toEqual({ where: bew });
    expect(args.include.gutachten).toEqual({ where: { AND: [{ stichtag: 1 }, bew] }, select: { id: true } });
    // Dokumente sind hier nicht eingeschränkt und bleiben unverändert.
    expect(args.include.einheiten).toEqual({ include: { dokumente: true } });
    expect(args.include._count).toEqual({ select: { verkehrswerte: { where: bew }, einheiten: true } });
  });

  it("ein einzelnes Gutachten (am Verkehrswert) bekommt keine Listenbedingung, unter „haus“ aber schon", () => {
    const bew = bewertungBedingung(u)!;
    expect(ausschnittInAuswahl({ include: { gutachten: true } }, { bewertung: bew }, "Verkehrswert")).toEqual({ include: { gutachten: true } });
    expect(ausschnittInAuswahl({ include: { haus: { include: { gutachten: true } } } }, { bewertung: bew }, "Einheit")).toEqual({ include: { haus: { include: { gutachten: { where: bew } } } } });
  });

  it("ohne Ausschnitt bleibt die Abfrage unverändert", () => {
    const args = { include: { verkehrswerte: true } };
    expect(ausschnittInAuswahl(args, {})).toBe(args);
  });
});
