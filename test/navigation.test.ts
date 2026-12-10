import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import { darf } from "@/lib/auth/rechte";
import { filterHref } from "@/lib/filter";
import {
  EBENEN,
  NAVIGATIONSARTEN,
  SEITEN,
  aktiveEbene,
  ebenenNavigation,
  erlaubteEbenen,
  reiterErlaubt,
  reiterSichtbar,
  seiteZuPfad,
  seitenJeEbene,
  wirksameNavigation,
 ebenenName,
} from "@/lib/navigation";
import { seitenTreffer } from "@/lib/suche";
import { brotkrumen } from "@/components/navigation-kontext";
import type { Rechte } from "@/lib/auth/rechte";

const t = texte();

describe("Navigation aus einer Liste (Reiter und Seitenleiste)", () => {
  const ebenen = ebenenNavigation();
  const pfadeNeu = (e: ReturnType<typeof ebenenNavigation>) => e.flatMap((x) => x.reiter.flatMap((r) => r.ziele.map((z) => z.pfad)));

  it("kennt die Darstellungen Reiter (NEU), Seitenleiste und Arbeitsbereiche", () => {
    expect([...NAVIGATIONSARTEN]).toEqual(["NEU", "SEITENLEISTE", "ARBEITSBEREICHE"]);
    expect(t.navigationsart.NEU).toBe("Reiter");
    expect(t.navigationsart.SEITENLEISTE).toBe("Seitenleiste");
    expect(t.navigationsart.ARBEITSBEREICHE).toBe("Arbeitsbereiche");
    expect(JSON.stringify(t.navigationsart).toLowerCase()).not.toContain("klassisch");
  });

  it("hat eindeutige Pfade mit Text", () => {
    const pfade = SEITEN.map((s) => s.pfad);
    expect(new Set(pfade).size).toBe(pfade.length);
    for (const s of SEITEN) expect(t.navigation[s.textSchluessel]).toBeTruthy();
  });

  it("zeigt jede Seite der Liste genau einmal", () => {
    const neu = pfadeNeu(ebenen);
    expect(new Set(neu).size).toBe(neu.length);
    for (const s of SEITEN) {
      expect(neu).toContain(s.pfad);
      for (const u of s.unterseiten ?? []) expect(neu).toContain(u.pfad);
    }
    expect(ebenen.map((e) => e.schluessel)).toEqual(EBENEN);
  });

  it("hat je Ebene höchstens 7 Reiter und je Reiter höchstens 7 Unterseiten, alle mit Text", () => {
    for (const e of ebenen) {
      expect(ebenenName(t, e.schluessel)).toBeTruthy();
      expect(e.reiter.length).toBeLessThanOrEqual(7);
      for (const r of e.reiter) {
        expect(r.ziele.length).toBeLessThanOrEqual(7);
        if (r.sammel) expect(t.navigationSammel[r.sammel]).toBeTruthy();
        // ein Sammelreiter lohnt sich erst ab zwei Seiten
        if (r.sammel) expect(r.ziele.length).toBeGreaterThan(1);
        for (const z of r.ziele) expect(t.navigation[z.textSchluessel]).toBeTruthy();
      }
    }
  });

  it("findet Ebene, Reiter und Unterseite über den längsten passenden Pfad", () => {
    const finde = (p: string) => {
      const x = aktiveEbene(ebenen, p);
      return x && [x.ebene.schluessel, x.reiter.schluessel, x.ziel.pfad];
    };
    expect(finde("/")).toEqual(["ueberblick", "/", "/"]);
    expect(finde("/gesellschaften/abc/finanzen")).toEqual(["gesellschaften", "/gesellschaften", "/gesellschaften"]);
    expect(finde("/gesellschaften/kredite/abc")).toEqual(["finanzierung", "/kredite", "/kredite"]);
    expect(finde("/gesellschaften/referenzzinsen")).toEqual(["finanzierung", "zinsrisiko", "/gesellschaften/referenzzinsen"]);
    expect(finde("/zinsanpassungen")).toEqual(["finanzierung", "zinsrisiko", "/zinsanpassungen"]);
    expect(finde("/kredite/angebote/neu")).toEqual(["finanzierung", "refinanzierung", "/kredite/angebote"]);
    expect(finde("/haeuser/x/gutachten")).toEqual(["haeuser", "/haeuser", "/haeuser"]);
    expect(finde("/haeuser/einheiten/x")).toEqual(["mieter", "/einheiten", "/einheiten"]);
    expect(finde("/instandhaltung/x")).toEqual(["haeuser", "investitionen", "/instandhaltung"]);
    expect(finde("/berichte/vorlagen/x")).toEqual(["dokumente", "/berichte", "/berichte/vorlagen"]);
    expect(finde("/berichte/archiv/x")).toEqual(["dokumente", "/berichte", "/berichte"]);
    expect(finde("/rechte/branding")).toEqual(["verwaltung", "/einstellungen", "/rechte/branding"]);
    expect(finde("/rechte/benutzer/x")).toEqual(["verwaltung", "/rechte", "/rechte"]);
    expect(finde("/datenhilfe/feld/x")).toEqual(["dokumente", "/fehlende-daten", "/fehlende-daten"]);
    expect(finde("/suche")).toBeNull();
    // kein Präfix-Treffer über Wortgrenzen hinweg
    expect(finde("/haeuserx")).toBeNull();
  });

  it("ordnet jeden Pfad der Seite zu, deren Rechte gelten", () => {
    expect(seiteZuPfad("/")?.pfad).toBe("/");
    expect(seiteZuPfad("/gesellschaften/abc")?.pfad).toBe("/gesellschaften");
    expect(seiteZuPfad("/gesellschaften/kredite/abc")?.pfad).toBe("/kredite");
    expect(seiteZuPfad("/haeuser/einheiten/x")?.pfad).toBe("/einheiten");
    expect(seiteZuPfad("/rechte/branding")?.pfad).toBe("/einstellungen");
    expect(seiteZuPfad("/berichte/vorlagen/x")?.pfad).toBe("/berichte");
    expect(seiteZuPfad("/suche")).toBeNull();
  });

  it("filtert nach Rolle und ausgeblendeten Reitern und lässt leere Ebenen weg", () => {
    const basis: Rechte = { admin: false, reiterAus: ["/kredite", "/berichte"], hausverwaltungsdetails: false } as unknown as Rechte;
    for (const rolle of ["ADMIN", "MITARBEITER", "HAUSVERWALTUNG", "INVESTOR", "EXTERN"] as const) {
      for (const rechte of [undefined, basis]) {
        const pruefe = (b: Parameters<typeof darf>[1], aktion?: "schreiben") => darf(rolle, b, aktion);
        const neu = erlaubteEbenen(pruefe, rechte);
        const erwartet = SEITEN.filter((s) => pruefe(s.bereich, s.aktion) && (!rechte || reiterSichtbar(rechte, s.pfad))).map((s) => s.pfad);
        const seiten = new Set(SEITEN.map((s) => s.pfad));
        expect(pfadeNeu(neu).filter((p) => seiten.has(p)).sort()).toEqual([...erwartet].sort());
        for (const e of neu) expect(e.reiter.length).toBeGreaterThan(0);
      }
    }
    const hv = erlaubteEbenen((b) => darf("HAUSVERWALTUNG", b));
    // Hausverwaltung: Import und das Importprotokoll (dort nur die eigenen Mieterlisten)
    expect(pfadeNeu(hv)).toEqual(["/import", "/importe"]);
    const investor = pfadeNeu(erlaubteEbenen((b) => darf("INVESTOR", b)));
    expect(investor).toEqual(expect.arrayContaining(["/portal", "/portfolios", "/kredite", "/einheiten", "/investitionen"]));
    expect(investor).not.toContain("/import");
    // Unterseite nur mit Schreibrecht (Berichtsvorlagen); ausgeblendeter Reiter nimmt seine Unterseiten mit
    expect(pfadeNeu(erlaubteEbenen((b, aktion) => darf("INVESTOR", b, aktion)))).not.toContain("/berichte/vorlagen");
    expect(pfadeNeu(erlaubteEbenen((b, aktion) => darf("ADMIN", b, aktion)))).toContain("/berichte/vorlagen");
    expect(pfadeNeu(erlaubteEbenen(() => true, basis))).not.toContain("/berichte/vorlagen");
    expect(reiterErlaubt(basis, "/berichte/vorlagen/x")).toBe(false);
    expect(reiterErlaubt(basis, "/gesellschaften/kredite/x")).toBe(false);
    expect(reiterErlaubt(basis, "/gesellschaften/x")).toBe(true);
    // Verwaltung lässt sich nicht abschalten
    expect(reiterErlaubt({ ...basis, reiterAus: ["/rechte", "/einstellungen"] }, "/rechte/branding")).toBe(true);
  });

  it("gruppiert die Reiter der Rechteverwaltung nach Ebenen", () => {
    const je = seitenJeEbene();
    expect(je.map((e) => e.schluessel)).toEqual(EBENEN);
    expect(je.flatMap((e) => e.seiten.map((s) => s.pfad)).sort()).toEqual(SEITEN.map((s) => s.pfad).sort());
  });

  it("nimmt die eigene Wahl vor der Voreinstellung des Mandanten, sonst Reiter", () => {
    expect(wirksameNavigation(null, null)).toBe("NEU");
    expect(wirksameNavigation(null, "SEITENLEISTE")).toBe("SEITENLEISTE");
    expect(wirksameNavigation("NEU", "SEITENLEISTE")).toBe("NEU");
    expect(wirksameNavigation("SEITENLEISTE", "NEU")).toBe("SEITENLEISTE");
    // alte Werte gelten nicht mehr (die Migration setzt sie auf NEU)
    expect(wirksameNavigation("KLASSISCH", null)).toBe("NEU");
    expect(wirksameNavigation("quatsch", undefined)).toBe("NEU");
  });
});

describe("Brotkrumen", () => {
  const mitText = erlaubteEbenen(() => true).map((e) => ({
    ...e,
    text: ebenenName(t, e.schluessel),
    reiter: e.reiter.map((r) => ({ ...r, text: r.sammel ? t.navigationSammel[r.sammel] : t.navigation[r.textSchluessel], ziele: r.ziele.map((z) => ({ ...z, text: t.navigation[z.textSchluessel] })) })),
  }));
  const texte = (p: string, seite: Parameters<typeof brotkrumen>[2] = {}) => brotkrumen(mitText, p, seite)?.krumen.map((k) => k.text);

  it("zeigt Ebene › Reiter › Unterseite und lässt gleiche Namen hintereinander weg", () => {
    expect(texte("/haeuser")).toEqual(["Häuser"]);
    expect(texte("/tilgungsplaene")).toEqual(["Finanzierung", "Zahlungen", "Tilgungspläne"]);
    expect(texte("/rechte/branding")).toEqual(["Verwaltung", "Einstellungen", "Branding"]);
    expect(brotkrumen(mitText, "/haeuser", {})?.detail).toBe(false);
  });

  it("nimmt auf Detailseiten den Datensatz und den Seitentitel dazu", () => {
    const haus = { href: "/haeuser/h1", text: "Ahornweg 20, Karlsruhe" };
    expect(texte("/haeuser/h1/gutachten", { titel: "Gutachten", zurueck: haus })).toEqual(["Häuser", "Ahornweg 20, Karlsruhe", "Gutachten"]);
    // Zurück zur Liste ist schon als Reiter da
    expect(texte("/haeuser/h1", { titel: "Ahornweg 20, Karlsruhe", zurueck: { href: "/haeuser", text: "Häuser" } })).toEqual(["Häuser", "Ahornweg 20, Karlsruhe"]);
    expect(brotkrumen(mitText, "/haeuser/h1", {})?.detail).toBe(true);
    expect(texte("/gesellschaften/kredite/k1", { titel: "Darlehen 1", zurueck: { href: "/gesellschaften/g1", text: "CR Alpha GmbH" } })).toEqual([
      "Finanzierung",
      "Kredite",
      "CR Alpha GmbH",
      "Darlehen 1",
    ]);
  });
});

describe("Befehlspalette: Seiten finden", () => {
  const mitText = erlaubteEbenen(() => true).map((e) => ({
    text: ebenenName(t, e.schluessel),
    reiter: e.reiter.map((r) => ({ text: r.sammel ? t.navigationSammel[r.sammel] : t.navigation[r.textSchluessel], ziele: r.ziele.map((z) => ({ pfad: z.pfad, text: t.navigation[z.textSchluessel] })) })),
  }));

  it("findet Seiten nach Namen, auch ohne Umlaute", () => {
    expect(seitenTreffer(mitText, "Tilgungspl")[0]).toMatchObject({ pfad: "/tilgungsplaene", text: "Tilgungspläne", unter: "Finanzierung › Zahlungen" });
    expect(seitenTreffer(mitText, "tilgungsplaene")[0]?.pfad).toBe("/tilgungsplaene");
    expect(seitenTreffer(mitText, "glossar")[0]?.pfad).toBe("/glossar");
    expect(seitenTreffer(mitText, "  ")).toEqual([]);
    expect(seitenTreffer(mitText, "xyzxyz")).toEqual([]);
  });

  it("findet Sammelreiter und zeigt nur erlaubte Seiten", () => {
    expect(seitenTreffer(mitText, "Zahlungen").map((x) => x.pfad)).toContain("/tilgungsplaene");
    const investor = erlaubteEbenen((b, aktion) => darf("INVESTOR", b, aktion)).map((e) => ({
      text: ebenenName(t, e.schluessel),
      reiter: e.reiter.map((r) => ({ text: t.navigation[r.textSchluessel], ziele: r.ziele.map((z) => ({ pfad: z.pfad, text: t.navigation[z.textSchluessel] })) })),
    }));
    expect(seitenTreffer(investor, "Import")).toEqual([]);
    expect(seitenTreffer(mitText, "Import").map((x) => x.pfad)).toContain("/import");
  });

  it("zeigt höchstens acht Treffer, beste zuerst", () => {
    const viele = seitenTreffer(mitText, "e");
    expect(viele.length).toBeLessThanOrEqual(8);
    const k = seitenTreffer(mitText, "Kredit");
    expect(k[0]?.pfad).toBe("/kredite");
  });
});

describe("Filter-Links", () => {
  it("setzt und entfernt Parameter und behält die übrigen", () => {
    expect(filterHref("/kredite", { g: "a", zins: undefined }, "zins", "FEST")).toBe("/kredite?g=a&zins=FEST");
    expect(filterHref("/kredite", { g: "a", zins: "FEST" }, "g", undefined)).toBe("/kredite?zins=FEST");
    expect(filterHref("/kredite", {}, "g", undefined)).toBe("/kredite");
  });
});
