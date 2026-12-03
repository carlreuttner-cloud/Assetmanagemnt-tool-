import { describe, expect, it } from "vitest";
import { dezimal } from "@/lib/geld";
import { hvMietentwicklung, monatsTage, vergleichZwoelfMonate, veraenderungProzent, type HausStandMieten } from "@/lib/hv-mietentwicklung";
import { skala, xBeschriftungen } from "@/lib/diagramm-skala";
import { linienStil, DIAGRAMM_FARBEN } from "@/lib/farben";

const stand = (hausId: string, stichtag: string, soll: string | null, o: Partial<HausStandMieten> = {}): HausStandMieten => ({
  id: `${hausId}-${stichtag}`,
  hausId,
  stichtag,
  erstelltAm: `${stichtag}T10:00:00.000Z`,
  quelle: "Excel",
  sollMonat: soll === null ? null : dezimal(soll),
  sollUnvollstaendig: false,
  istMonat: null,
  istUnvollstaendig: false,
  ...o,
});

/** monatliche Stände eines Hauses von Jan bis zum Monat `bis` 2025 mit gleicher Miete */
const monatlich = (hausId: string, soll: string, von = 1, bis = 12) =>
  Array.from({ length: bis - von + 1 }, (_, i) => stand(hausId, `2025-${String(von + i).padStart(2, "0")}-28`, soll));

describe("monatsTage", () => {
  it("liefert Monatsenden und im letzten Monat den Stichtag", () => {
    expect(monatsTage("2025-01-15", "2025-03-10")).toEqual(["2025-01-31", "2025-02-28", "2025-03-10"]);
    expect(monatsTage(null, "2025-03-10")).toEqual([]);
  });
});

describe("hvMietentwicklung", () => {
  const zuordnungen = [
    { hausId: "A", hausverwaltungId: "hv1", von: "2020-01-01", bis: null },
    // Haus B wechselt am 01.07.2025 von hv1 zu hv2
    { hausId: "B", hausverwaltungId: "hv1", von: "2020-01-01", bis: "2025-06-30" },
    { hausId: "B", hausverwaltungId: "hv2", von: "2025-07-01", bis: null },
  ];
  const staende = [...monatlich("A", "1000"), ...monatlich("B", "500")];

  it("summiert die Soll-JNKM der am Monatsende betreuten Häuser und beachtet Wechsel", () => {
    const hv1 = hvMietentwicklung(staende, { zuordnungen, hausverwaltungId: "hv1", stichtag: "2025-12-31" });
    const hv2 = hvMietentwicklung(staende, { zuordnungen, hausverwaltungId: "hv2", stichtag: "2025-12-31" });
    expect(hv1[0].jnkm?.toString()).toBe("18000"); // (1000 + 500) × 12
    expect(hv1[5].jnkm?.toString()).toBe("18000"); // Juni
    expect(hv1[6].jnkm?.toString()).toBe("12000"); // Juli: nur noch Haus A
    expect(hv2[5].jnkm).toBeNull(); // vor dem Wechsel betreut hv2 nichts: Lücke, nicht 0
    expect(hv2[5].haeuser).toBe(0);
    expect(hv2[6].jnkm?.toString()).toBe("6000");
    expect(hv1[6].haeuser).toBe(1);
  });

  it("lässt Monate ohne gültige Mieterliste als Lücke und markiert Teilsummen als unvollständig", () => {
    // Haus A hat ab Juli keine Listen mehr, Haus B durchgehend
    const z = [
      { hausId: "A", hausverwaltungId: "hv1", von: "2020-01-01", bis: null },
      { hausId: "B", hausverwaltungId: "hv1", von: "2020-01-01", bis: null },
    ];
    const p = hvMietentwicklung([...monatlich("A", "1000", 1, 6), ...monatlich("B", "500")], { zuordnungen: z, hausverwaltungId: "hv1", stichtag: "2025-12-31" });
    expect(p[5].jnkm?.toString()).toBe("18000");
    expect(p[5].unvollstaendig).toBe(false);
    // Juli: Liste von A (28.06.) noch gültig (Grenze 45 Tage), ab August nicht mehr
    expect(p[6].jnkm?.toString()).toBe("18000");
    expect(p[7].jnkm?.toString()).toBe("6000");
    expect(p[7].unvollstaendig).toBe(true);
    expect(p[7].haeuserMitWert).toBe(1);
    expect(p[7].haeuser).toBe(2);
    // ohne jede Liste: Lücke
    const leer = hvMietentwicklung([stand("A", "2025-01-28", null, { sollUnvollstaendig: true })], { zuordnungen: z, hausverwaltungId: "hv1", stichtag: "2025-02-28" });
    expect(leer[0].jnkm).toBeNull();
  });

  it("rechnet Veränderung zum Start des Zeitraums und zum Vorjahresmonat", () => {
    const z = [{ hausId: "A", hausverwaltungId: "hv1", von: "2020-01-01", bis: null }];
    const s = [...Array.from({ length: 24 }, (_, i) => stand("A", `${2024 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}-28`, i < 12 ? "1000" : "1100"))];
    const p = hvMietentwicklung(s, { zuordnungen: z, hausverwaltungId: "hv1", stichtag: "2025-12-31" });
    expect(p[0].zumStart.alle?.toString()).toBe("0");
    expect(p.at(-1)!.zumStart.alle?.toString()).toBe("10");
    expect(p.at(-1)!.zumStart["12m"]?.toString()).toBe("10"); // Basis Dez. 2024
    expect(p.at(-1)!.zumVorjahr?.toString()).toBe("10");
    expect(p[11].zumVorjahr).toBeNull(); // kein Vorjahresmonat vorhanden
    const v = vergleichZwoelfMonate(p, "2025-12-31");
    expect(v.aktuell?.jnkm?.toString()).toBe("13200");
    expect(v.vorher?.jnkm?.toString()).toBe("12000");
    expect(v.differenz?.toString()).toBe("1200");
    expect(v.prozent?.toString()).toBe("10");
  });

  it("zählt Häuser erst ab Ankauf", () => {
    const z = [{ hausId: "A", hausverwaltungId: "hv1", von: "2020-01-01", bis: null }];
    const p = hvMietentwicklung(monatlich("A", "1000"), { zuordnungen: z, hausverwaltungId: "hv1", stichtag: "2025-12-31", kaufdatum: new Map([["A", "2025-06-01"]]) });
    expect(p[0].tag).toBe("2025-06-30");
  });

  it("Veränderung ohne Basis bleibt unbekannt", () => {
    expect(veraenderungProzent(dezimal(5), null)).toBeNull();
    expect(veraenderungProzent(dezimal(5), dezimal(0))).toBeNull();
    expect(veraenderungProzent(dezimal(110), dezimal(100))?.toString()).toBe("10");
  });
});

describe("Liniendiagramm-Bausteine", () => {
  it("Skala wie bisher: 5 % Luft, ab 0 auf Wunsch", () => {
    const s = skala([dezimal(10), dezimal(20)], { ab0: true })!;
    expect(s.min.toString()).toBe("0");
    expect(skala([dezimal(10), dezimal(20)], {})!.min.toString()).toBe("9.5");
    expect(s.ticks).toHaveLength(5);
    expect(skala([], {})).toBeNull();
  });

  it("beschriftet höchstens etwa 6 x-Werte und immer den letzten", () => {
    const xs = Array.from({ length: 24 }, (_, i) => `2025-${String((i % 12) + 1).padStart(2, "0")}-0${1 + Math.floor(i / 12)}`);
    const t = xBeschriftungen(xs);
    expect(t.length).toBeLessThanOrEqual(7);
    expect(t.at(-1)).toBe([...xs].sort().at(-1));
  });

  it("unterscheidet Linien durch Farbe und Symbol, ohne Strichart", () => {
    const n = DIAGRAMM_FARBEN.length;
    const stile = Array.from({ length: 2 * n }, (_, i) => linienStil(i));
    expect(stile[n].farbe).toBe(DIAGRAMM_FARBEN[0]);
    // gleiche Farbe bekommt ein anderes Symbol
    expect(stile[n].symbol).not.toBe(stile[0].symbol);
    expect(new Set(stile.map((s) => `${s.farbe}|${s.symbol}`)).size).toBe(2 * n);
  });
});
