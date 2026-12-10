/**
 * Lieferungen, reine Regeln: Monatsraster, Zelle je Hausverwaltung/Haus/Monat, Pflichtdokumente im Monatsraster
 * (nichts schätzen: früher nicht feststellbar = „unbekannt“) und der Text der Erinnerungsmail.
 */
import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import { STATUS_RANG, erinnerungsMail, fehlendeAus, hvZelle, letzteMonate, monatsEnde, plusMonat, vorgabeZelle, zugeordnetIm, type LieferZelle } from "@/lib/lieferungen";

const basis = { monat: "2026-10", aktuellerMonat: "2026-12", zugeordnet: true, noetig: true, geliefert: [], wartet: [] };

describe("Monatsraster", () => {
  it("zeigt die letzten sechs Monate bis zum laufenden, ältester zuerst, auch über den Jahreswechsel", () => {
    expect(letzteMonate("2026-12-10")).toEqual(["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
    expect(letzteMonate("2027-02-01")).toEqual(["2026-09", "2026-10", "2026-11", "2026-12", "2027-01", "2027-02"]);
    expect(plusMonat("2026-01", -1)).toBe("2025-12");
    expect(monatsEnde("2028-02")).toBe("2028-02-29");
  });
});

describe("Zelle je Hausverwaltung, Haus und Monat", () => {
  it("geliefert: jüngste Lieferung des Monats mit Datum und Link", () => {
    const c = hvZelle({ ...basis, geliefert: [{ datum: "2026-10-01", href: "/importe/a" }, { datum: "2026-10-31", href: "/importe/b" }] });
    expect(c).toEqual({ monat: "2026-10", status: "geliefert", datum: "2026-10-31", href: "/importe/b", grund: null });
  });
  it("fehlt in vergangenen Monaten, noch offen im laufenden", () => {
    expect(hvZelle(basis).status).toBe("fehlt");
    expect(hvZelle({ ...basis, monat: "2026-12" }).status).toBe("offen");
  });
  it("wartet auf Prüfung, solange ein Vorschlag offen ist, mit Link zum Vorschlag", () => {
    const c = hvZelle({ ...basis, wartet: [{ datum: "2026-10-31", href: "/einspielen?sitzung=s" }] });
    expect([c.status, c.href]).toEqual(["wartet", "/einspielen?sitzung=s"]);
  });
  it("nicht nötig: abgewählt, nicht zugeordnet oder kein HV-Konto, jeweils mit Grund", () => {
    expect(hvZelle({ ...basis, noetig: false })).toMatchObject({ status: "nichtNoetig", grund: "abgewaehlt" });
    expect(hvZelle({ ...basis, zugeordnet: false })).toMatchObject({ status: "nichtNoetig", grund: "nichtZugeordnet" });
    expect(hvZelle({ ...basis, kontoFehlt: true })).toMatchObject({ status: "nichtNoetig", grund: "keinKonto" });
  });
  it("Geliefertes bleibt sichtbar, auch wenn es nicht erwartet wird", () => {
    expect(hvZelle({ ...basis, noetig: false, geliefert: [{ datum: "2026-10-31", href: null }] }).status).toBe("geliefert");
  });
  it("Zuordnung von–bis: der Monat zählt, sobald er sich mit dem Zeitraum überschneidet", () => {
    const z = [{ von: "2026-09-15", bis: "2026-10-31" }];
    expect(["2026-08", "2026-09", "2026-10", "2026-11"].map((m) => zugeordnetIm(m, z))).toEqual([false, true, true, false]);
    expect(zugeordnetIm("2027-05", [{ von: "2026-01-01", bis: null }])).toBe(true);
  });
  it("sortiert Dringendes zuerst", () => {
    expect(STATUS_RANG.fehlt).toBeLessThan(STATUS_RANG.wartet);
    expect(STATUS_RANG.wartet).toBeLessThan(STATUS_RANG.geliefert);
  });
});

describe("Pflichtdokument im Monatsraster", () => {
  const monate = letzteMonate("2026-12-10");
  const reihe = (e: Partial<Parameters<typeof vorgabeZelle>[0]>) => monate.map((monat) => vorgabeZelle({ monat, heute: "2026-12-10", status: "vorhanden", datum: null, gueltigBis: null, href: "/x", ...e }).status);
  it("vor dem Dokumentdatum unbekannt, im Monat des Datums geliefert, danach liegt vor", () => {
    expect(reihe({ datum: "2026-09-30", gueltigBis: "2027-09-30" })).toEqual(["unbekannt", "unbekannt", "geliefert", "liegtVor", "liegtVor", "liegtVor"]);
  });
  it("nach Ablauf der Gültigkeit fehlt es", () => {
    expect(reihe({ status: "veraltet", datum: "2026-08-15", gueltigBis: "2026-10-15" })).toEqual(["unbekannt", "geliefert", "liegtVor", "fehlt", "fehlt", "fehlt"]);
  });
  it("ganz ohne Dokument fehlt es in allen Monaten; nicht erforderlich ist nicht nötig", () => {
    expect(new Set(reihe({ status: "fehlt" }))).toEqual(new Set(["fehlt"]));
    expect(new Set(reihe({ status: "nichtErforderlich" }))).toEqual(new Set(["nichtNoetig"]));
  });
  it("Dokument ohne Datum: nur der heutige Stand ist bekannt, frühere Monate bleiben unbekannt", () => {
    expect(reihe({ status: "datumFehlt" })).toEqual(["unbekannt", "unbekannt", "unbekannt", "unbekannt", "unbekannt", "liegtVor"]);
  });
});

describe("Erinnerungsmail", () => {
  const tl = texte("de").lieferungen;
  const zelle = (monat: string, status: LieferZelle["status"]): LieferZelle => ({ monat, status, datum: null, href: null, grund: null });
  const fehlend = fehlendeAus([
    { haus: "Lindenstraße 1", art: "MIETERLISTE", zellen: [zelle("2026-10", "fehlt"), zelle("2026-11", "fehlt"), zelle("2026-12", "offen")] },
    { haus: "Lindenstraße 1", art: "HV_BERICHT", zellen: [zelle("2026-10", "geliefert"), zelle("2026-11", "wartet")] },
  ]);
  const e = { hausverwaltung: "HV Nord", ansprechpartner: "Frau Beck", fehlend, uploadUrl: "https://app.example/hochladen/abc", gueltigBis: "09.01.2027", absender: "Carl", mandant: "Demo GmbH", monatText: (m: string) => m };
  it("nennt nur, was fehlt (nicht „noch offen“ oder „wartet“), je Haus und Art mit Monaten", () => {
    expect(fehlend).toEqual([{ haus: "Lindenstraße 1", art: "MIETERLISTE", monate: ["2026-10", "2026-11"] }]);
    const mail = erinnerungsMail(e, { ...tl.mail, arten: tl.arten });
    expect(mail.betreff).toBe("Fehlende Unterlagen für Demo GmbH");
    expect(mail.text).toContain("Guten Tag Frau Beck,");
    expect(mail.text).toContain("- Lindenstraße 1: Mieterliste für 2026-10, 2026-11");
    expect(mail.text).not.toContain("HV-Bericht");
    expect(mail.text).toContain("https://app.example/hochladen/abc");
    expect(mail.text).toContain("gültig bis 09.01.2027");
    expect(mail.text).not.toMatch(/\{\w+\}/);
  });
  it("ohne Upload-Link bittet sie um Antwort per E-Mail; ohne Ansprechpartner neutrale Anrede", () => {
    const mail = erinnerungsMail({ ...e, ansprechpartner: null, uploadUrl: null }, { ...tl.mail, arten: tl.arten });
    expect(mail.text.startsWith("Guten Tag,")).toBe(true);
    expect(mail.text).toContain("als Antwort auf diese E-Mail");
    expect(mail.text).not.toContain("hochladen");
  });
});
