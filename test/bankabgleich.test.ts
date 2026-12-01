import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Kontext } from "@/lib/auth/kontext";
import { gleicheStapelAb } from "@/lib/import/bankabgleich";
import { leseKreditbuchungen } from "@/lib/import/kreditbuchungen";

const csv = (...zeilen: string[]) => ["Datum;Buchungsart;Betrag;Saldo;Verwendungszweck", ...zeilen].join("\n");
const gebuehr = (saldo = "", zweck = "") => `2026-10-31;Gebühr;5;${saldo};${zweck}`;
const oktober = "2026-10-31;Tilgung;120;;";
const november = "2026-11-30;Tilgung;120;;";
const buchungen = (...zeilen: string[]) => leseKreditbuchungen(csv(...zeilen)).buchungen.map((b) => ({ ...b, betrag: b.betrag.toFixed(2), saldoNach: b.saldoNach?.toFixed(2) ?? null }));

describe("Buchungsabgleich", () => {
  it.each([false, true])("erhält Monats- und Quartalsauszug bei Wiederholung (Quartal zuerst: %s)", (umgekehrt) => {
    const dateien = [buchungen(oktober), buchungen(oktober, november)];
    if (umgekehrt) dateien.reverse();
    expect(gleicheStapelAb([], dateien)).toEqual(umgekehrt ? [[true, true], [false]] : [[true], [false, true]]);
    expect(gleicheStapelAb(buchungen(oktober, november), dateien).flat()).toEqual([false, false, false]);
  });

  it("erhält die Anzahl identischer Gebühren und ergänzt nur den fehlenden Teilbestand", () => {
    const doppelt = buchungen(gebuehr(), gebuehr());
    expect(gleicheStapelAb(buchungen(gebuehr()), [doppelt])).toEqual([[false, true]]);
    expect(gleicheStapelAb(doppelt, [doppelt])).toEqual([[false, false]]);
  });

  it("nutzt passende Belege vor Zeilen ohne Zweck oder Saldo", () => {
    const bestand = buchungen(gebuehr("900", "A"));
    const auszug = buchungen(gebuehr(), gebuehr("900", "A"));
    expect(gleicheStapelAb(bestand, [auszug])).toEqual([[true, false]]);
    const belegt = buchungen(gebuehr("800", "B"), gebuehr("900", "A"));
    expect(gleicheStapelAb(belegt, [buchungen(gebuehr("700", "A"), gebuehr("800", "C"))])).toEqual([[true, true]]);
  });

  it("findet beim Wiederholen auch für teilweise ausgefüllte Belege eine vollständige Zuordnung", () => {
    const bestand = buchungen(gebuehr("200"), gebuehr("100", "A"));
    const dateien = [
      buchungen(gebuehr("", "B"), gebuehr()),
      buchungen(gebuehr("100", "A"), gebuehr("", "B"), gebuehr("200")),
      buchungen(gebuehr("100", "B"), gebuehr(), gebuehr("", "B")),
    ];
    const neu = gleicheStapelAb(bestand, dateien);
    const gespeichert = [...bestand, ...dateien.flatMap((d, i) => d.filter((_, j) => neu[i][j]))];
    expect(gleicheStapelAb(gespeichert, dateien).flat().some(Boolean)).toBe(false);
  });
});

let kontext: Kontext;
vi.mock("@/lib/auth/kontext", () => ({ pruefeZugriff: async () => kontext }));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));

describe.skipIf(!process.env.DATABASE_URL)("Bankimport über die Serveraktionen", async () => {
  const { basisDb } = await import("@/lib/db/client");
  const { mandantDb } = await import("@/lib/db/mandant");
  const { UMFANG_VOLL } = await import("@/lib/auth/umfang");
  const { loeseRechte } = await import("@/lib/auth/rechte");
  const { kreditbuchungenVorschau, kreditbuchungenUebernehmen } = await import("@/app/(app)/import/aktionen");
  const { kontoauszugVorschau, kontoauszugUebernehmen } = await import("@/app/(app)/import/kontoauszug-aktionen");
  const slug = `bankabgleich-${Date.now()}`;
  const iban = "DE12500500000012345678";
  let kreditA: string, kreditB: string;

  beforeAll(async () => {
    const mandant = await basisDb.mandant.create({ data: { name: "Bankimport", slug } });
    const benutzer = await basisDb.benutzer.create({ data: { email: `${slug}@test.local`, name: "Test", passwortHash: "x" } });
    const db = mandantDb({ mandantId: mandant.id, benutzerId: benutzer.id });
    const g = await db.gesellschaft.create({ data: { name: "GmbH" } as never });
    const kredit = (kennung: string, iban: string | null) => db.kredit.create({ data: { gesellschaftId: g.id, kreditnummer: kennung, iban, bezeichnung: kennung, ursprungsbetrag: 1000, zinsArt: "FEST" } as never });
    kreditA = (await kredit("A", iban)).id;
    kreditB = (await kredit("B", null)).id;
    kontext = { mandant, benutzer, db, rolle: "ADMIN", bereich: "import", rechte: loeseRechte({ rolle: "ADMIN", gruppen: [], einzel: null }), umfang: { ...UMFANG_VOLL, freigaben: [] } } as unknown as Kontext;
  });

  afterAll(async () => {
    await basisDb.mandant.deleteMany({ where: { slug } });
    await basisDb.benutzer.deleteMany({ where: { email: `${slug}@test.local` } });
  });

  function formular(dateien: object[]) {
    const fd = new FormData();
    fd.set("dateienJson", JSON.stringify(dateien));
    return fd;
  }

  it("trennt Kredite und unzugeordnete Dateien und gleicht beim Bestätigen erneut ab", async () => {
    const monat = { dateiname: "Monat.csv", text: csv(oktober), kreditId: kreditA };
    const quartal = { dateiname: "Quartal.csv", text: csv(oktober, november), kreditId: kreditA, neu: 0, buchungen: [] };
    const dateien = [monat, quartal, { ...monat, kreditId: kreditB }];
    const v = await kreditbuchungenVorschau({}, formular([{ ...monat, kreditId: null }, ...dateien]));
    expect(v.dateien?.map((d) => [d.neu, d.doppelt])).toEqual([[1, 0], [1, 0], [1, 1], [1, 0]]);
    for (const ergebnis of await Promise.all([1, 2].map(() => kreditbuchungenUebernehmen({}, formular(dateien))))) expect(ergebnis.ok).toBeTruthy();
    expect(await kontext.db.kreditbuchung.count({ where: { kreditId: kreditA } })).toBe(2);
    expect(await kontext.db.kreditbuchung.count({ where: { kreditId: kreditB } })).toBe(1);
    expect(await kontext.db.importvorgang.count({ where: { art: "KREDITBUCHUNGEN" } })).toBe(3);
  });

  it("gleicht belegte Salden über CAMT und MT940 ab, trennt Guthaben und ignoriert Entwürfe", async () => {
    const mt = (saldo: string) => `:20:START\n:25:${iban}\n:28C:00001/001\n:62F:${saldo}\n-`;
    const xml = `<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08"><BkToCstmrStmt><Stmt><Id>1</Id><Acct><Id><IBAN>${iban}</IBAN></Id><Ccy>EUR</Ccy></Acct><Bal><Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">900.00</Amt><CdtDbtInd>DBIT</CdtDbtInd><Dt><Dt>2026-10-31</Dt></Dt></Bal></Stmt></BkToCstmrStmt></Document>`;
    const fd = formular([xml, mt("D261031EUR900,00"), mt("D261031EUR901,00"), mt("C261031EUR900,00")].map((text, i) => ({ text, dateiname: String(i) })));
    await kontext.db.kreditsaldo.create({ data: { kreditId: kreditA, stichtag: new Date("2026-10-31"), betrag: 900, quelle: "SONSTIGE", status: "ENTWURF" } as never });
    const pruefe = async () => (await kontoauszugVorschau({}, fd)).dateien?.flatMap((d) => d.auszuege.map((a) => a.status));
    expect(await pruefe()).toEqual(["neu", "vorhanden", "abweichend", "neu"]);
    expect((await kontoauszugUebernehmen({}, fd)).ok).toBeTruthy();
    expect(await pruefe()).toEqual(Array(4).fill("vorhanden"));
    expect((await kontoauszugUebernehmen({}, fd)).ok).toBeTruthy();
    expect(await kontext.db.kreditsaldo.count({ where: { status: "BELEGT" } })).toBe(3);
    expect(await kontext.db.importvorgang.count({ where: { art: "KONTOAUSZUG" } })).toBe(3);
  });
});
