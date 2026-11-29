import { describe, expect, it } from "vitest";
import { latenterPromote, navJeAnteil, perioden, rechneGebuehren, rechneNav, summeGebuehren, type GebuehrRegel } from "@/lib/gebuehren";
import { dezimal } from "@/lib/geld";

const d = dezimal;

describe("NAV", () => {
  it("rechnet Verkehrswerte + Guthaben + Konten − Restschulden mit Stichtagen", () => {
    const n = rechneNav({
      stichtag: "2026-10-31",
      haeuser: [
        { id: "h1", name: "A", verkehrswert: { wert: d(10_000_000), stichtag: "2025-12-31", quelle: "Gutachten" } },
        { id: "h2", name: "B", verkehrswert: { wert: d(5_000_000), stichtag: "2025-12-31", quelle: null } },
      ],
      kredite: [{ id: "k1", name: "K1", restschuld: { betrag: d(8_000_000), stichtag: "2026-10-31", quelle: "Kontoauszug" } }],
      guthaben: [{ id: "k1", name: "K1", betrag: d(50_000), stichtag: "2026-06-30", quelle: null }],
      konten: [{ id: "b1", name: "Geschäftskonto", betrag: d(250_000), stichtag: "2026-09-30", quelle: null }],
    });
    expect(n.nav?.toFixed(2)).toBe("7300000.00");
    expect(n.vollstaendig).toBe(true);
    expect(n.stichtagVon).toBe("2025-12-31");
    expect(n.stichtagBis).toBe("2026-10-31");
  });

  it("kennzeichnet fehlende Teile, statt sie als 0 zu verstecken", () => {
    const n = rechneNav({
      stichtag: "2026-10-31",
      haeuser: [{ id: "h1", name: "A", verkehrswert: null }],
      kredite: [{ id: "k1", name: "K1", restschuld: null }],
      guthaben: [],
      konten: [],
    });
    expect(n.vollstaendig).toBe(false);
    expect(n.luecken.map((l) => l.art).sort()).toEqual(["liquideMittel", "restschuld", "verkehrswert"]);
    expect(n.positionen.find((p) => p.art === "haus")?.wert).toBeNull();
    expect(n.nav).toBeNull();
    const nurKonto = rechneNav({ stichtag: "2026-10-31", haeuser: [{ id: "h1", name: "A", verkehrswert: { wert: d(100), stichtag: "2025-12-31", quelle: null } }], kredite: [], guthaben: [], konten: [] });
    expect(nurKonto.nav?.toFixed(0)).toBe("100");
    expect(nurKonto.vollstaendig).toBe(false);
  });

  it("verteilt den NAV nach Beteiligung und meldet Unstimmigkeiten", () => {
    const a = navJeAnteil(d(1_000_000), [
      { id: "a", name: "A", beteiligungProzent: d(60) },
      { id: "b", name: "B", beteiligungProzent: d(40) },
    ]);
    expect(a.zeilen.map((z) => z.nav?.toFixed(2))).toEqual(["600000.00", "400000.00"]);
    expect(a.unstimmig).toBe(false);
    const b = navJeAnteil(d(1_000_000), [{ id: "a", name: "A", beteiligungProzent: null }]);
    expect(b.zeilen[0].nav).toBeNull();
    expect(b.unstimmig).toBe(true);
  });
});

const regel = (x: Partial<GebuehrRegel> = {}): GebuehrRegel => ({
  id: "r",
  bezeichnung: "AM-Fee",
  art: "VERWALTUNG",
  bemessung: "VERKEHRSWERT",
  satzProzent: d("0.5"),
  festbetragJahr: null,
  gueltigAb: "2020-01-01",
  gueltigBis: null,
  abrechnung: "QUARTALSWEISE",
  ...x,
});

describe("Gebühren", () => {
  it("teilt die Jahresgebühr auf Quartale, bei Beginn im Quartal tagesgenau", () => {
    expect(perioden(regel(), 2026)).toHaveLength(4);
    const p = perioden(regel({ gueltigAb: "2026-02-15" }), 2026);
    expect(p).toHaveLength(4);
    expect(p[0].von).toBe("2026-02-15");
    // 45 von 90 Tagen des ersten Quartals
    expect(p[0].anteil.toFixed(6)).toBe(d("0.25").times(45).dividedBy(90).toFixed(6));
  });

  it("rechnet Satz × Bemessungsgrundlage zum Periodenbeginn", () => {
    const basis = (_b: string, stichtag: string) => ({ wert: stichtag < "2026-07-01" ? d(10_000_000) : d(12_000_000), stichtag, unvollstaendig: false });
    const p = rechneGebuehren(regel(), 2026, basis);
    expect(p.map((x) => x.gebuehr?.toFixed(2))).toEqual(["12500.00", "12500.00", "15000.00", "15000.00"]);
    expect(summeGebuehren(p)).toMatchObject({ vollstaendig: true });
    expect(summeGebuehren(p).summe.toFixed(2)).toBe("55000.00");
  });

  it("meldet fehlenden Satz, Festbetrag oder Bemessungsgrundlage als Lücke", () => {
    const unbekannt = () => ({ wert: null, stichtag: null, unvollstaendig: false });
    expect(rechneGebuehren(regel({ satzProzent: null }), 2026, unbekannt)[0].luecke).toBe("satz");
    expect(rechneGebuehren(regel({ bemessung: "FESTBETRAG" }), 2026, unbekannt)[0].luecke).toBe("festbetrag");
    const p = rechneGebuehren(regel(), 2026, unbekannt);
    expect(p[0].luecke).toBe("basis");
    expect(summeGebuehren(p).vollstaendig).toBe(false);
    const fest = rechneGebuehren(regel({ bemessung: "FESTBETRAG", festbetragJahr: d(24_000), abrechnung: "MONATLICH" }), 2026, unbekannt);
    expect(fest).toHaveLength(12);
    expect(fest[0].gebuehr?.toFixed(2)).toBe("2000.00");
  });

  it("Promote: Satz × Gewinnstufe, nie negativ", () => {
    expect(latenterPromote(d(20), d(1_000_000))?.toFixed(2)).toBe("200000.00");
    expect(latenterPromote(d(20), d(-5))?.toFixed(2)).toBe("0.00");
    expect(latenterPromote(null, d(5))).toBeNull();
    expect(latenterPromote(d(20), null)).toBeNull();
  });
});
