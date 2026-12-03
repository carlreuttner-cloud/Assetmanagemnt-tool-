import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import { darf } from "@/lib/auth/rechte";
import { filterHref } from "@/lib/filter";
import {
  EBENEN,
  NAVIGATION,
  SEITEN,
  aktiveEbene,
  aktiverReiter,
  ebenenNavigation,
  erlaubteEbenen,
  erlaubteNavigation,
  reiterErlaubt,
  wirksameNavigation,
} from "@/lib/navigation";
import type { Rechte } from "@/lib/auth/rechte";

const t = texte();

describe("Navigation", () => {
  const alle = erlaubteNavigation(() => true);

  it("hat für jede Gruppe und jeden Reiter einen Text und eindeutige Pfade", () => {
    const pfade = NAVIGATION.flatMap((g) => g.reiter.map((r) => r.pfad));
    expect(new Set(pfade).size).toBe(pfade.length);
    for (const g of NAVIGATION) {
      expect(t.navigationGruppen[g.schluessel]).toBeTruthy();
      for (const r of g.reiter) expect(t.navigation[r.textSchluessel]).toBeTruthy();
    }
  });

  it("findet den Reiter über den längsten passenden Pfad", () => {
    expect(aktiverReiter(alle, "/")?.reiter.pfad).toBe("/");
    expect(aktiverReiter(alle, "/gesellschaften/abc")?.reiter.pfad).toBe("/gesellschaften");
    expect(aktiverReiter(alle, "/gesellschaften/kredite/abc")?.reiter.pfad).toBe("/kredite");
    expect(aktiverReiter(alle, "/gesellschaften/referenzzinsen")?.gruppe.schluessel).toBe("finanzierung");
    expect(aktiverReiter(alle, "/haeuser/einheiten/x")?.reiter.pfad).toBe("/einheiten");
    expect(aktiverReiter(alle, "/haeuser/x")?.reiter.pfad).toBe("/haeuser");
    expect(aktiverReiter(alle, "/portfolios/p1")?.reiter.pfad).toBe("/portfolios");
    // kein Präfix-Treffer über Wortgrenzen hinweg
    expect(aktiverReiter(alle, "/haeuserx")?.reiter.pfad).not.toBe("/haeuser");
  });

  it("filtert Reiter nach Rolle und lässt leere Gruppen weg", () => {
    const hv = erlaubteNavigation((b) => darf("HAUSVERWALTUNG", b));
    expect(hv.map((g) => g.schluessel)).toEqual(["dokumente"]);
    expect(hv[0].reiter.map((r) => r.pfad)).toEqual(["/import"]);
    const investor = erlaubteNavigation((b) => darf("INVESTOR", b)).flatMap((g) => g.reiter.map((r) => r.pfad));
    expect(investor).toEqual(expect.arrayContaining(["/portal", "/portfolios", "/kredite", "/einheiten", "/investitionen"]));
    expect(investor).not.toContain("/import");
  });
});

describe("Navigation neu und klassisch aus derselben Liste", () => {
  const ebenen = ebenenNavigation();
  const pfadeNeu = (e: ReturnType<typeof ebenenNavigation>) => e.flatMap((x) => x.reiter.flatMap((r) => r.ziele.map((z) => z.pfad)));

  it("lässt die klassische Navigation unverändert (Gruppen und Reihenfolge der Reiter)", () => {
    expect(Object.fromEntries(NAVIGATION.map((g) => [g.schluessel, g.reiter.map((r) => r.pfad)]))).toEqual({
      ueberblick: ["/", "/auswertungen", "/gesellschaften", "/portfolios", "/beteiligte", "/bewertung", "/marktvergleich", "/maerkte", "/kapitalkonten", "/renditen", "/kapitalabrufe", "/plan-ist", "/budget", "/fristen", "/aufgaben", "/notizen", "/stichtagsvergleich", "/fehlende-daten", "/berichte"],
      // neu: Rückstände mit Vormonatsvergleich direkt nach Mieter, Versicherungen nach Energie
      hausverwaltung: ["/haeuser", "/einheiten", "/leerstaende", "/mieter", "/rueckstaende", "/indexmieten", "/serienbriefe", "/mailversand", "/gewerbe", "/stellplaetze", "/investitionen", "/energie", "/versicherungen", "/instandhaltung", "/hausverwaltungen"],
      // neu: Kreditspiegel nach Kredite, Zinsanpassungen nach Zinsrisiko
      finanzierung: ["/kredite", "/kreditspiegel", "/refinanzierung", "/zinsrisiko", "/zinsanpassungen", "/sondertilgungen", "/sicherheiten", "/beleihungsreserve", "/kredite/angebote", "/tilgungsplaene", "/quartalszahlungen", "/monatsende", "/gesellschaftskonten", "/liquiditaet", "/ausschuettungen", "/gesellschaften/referenzzinsen", "/szenarien", "/ankauf", "/exit", "/dcf", "/ki-vorschlag"],
      dokumente: ["/posteingang", "/dokumente", "/datenraum", "/transaktionen", "/archiv", "/import"],
      analyse: ["/ki-fragen", "/ki-assistent", "/glossar", "/hilfe"],
      portal: ["/portal", "/investoren"],
      // neu: Einstellungen (Voreinstellung der Navigation), erscheint in beiden Varianten
      verwaltung: ["/rechte", "/aenderungen", "/einstellungen"],
    });
  });

  it("zeigt jede Seite der Liste in beiden Varianten genau einmal", () => {
    const klassisch = NAVIGATION.flatMap((g) => g.reiter.map((r) => r.pfad)).sort();
    const liste = SEITEN.map((s) => s.pfad).sort();
    expect(klassisch).toEqual(liste);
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
      expect(t.navigationEbenen[e.schluessel]).toBeTruthy();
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
  });

  it("wendet in beiden Varianten dieselben Rechte an", () => {
    const basis: Rechte = { admin: false, reiterAus: ["/kredite", "/berichte"], hausverwaltungsdetails: false } as unknown as Rechte;
    for (const rolle of ["ADMIN", "MITARBEITER", "HAUSVERWALTUNG", "INVESTOR", "EXTERN"] as const) {
      for (const rechte of [undefined, basis]) {
        const pruefe = (b: Parameters<typeof darf>[1], aktion?: "schreiben") => darf(rolle, b, aktion);
        const klassisch = erlaubteNavigation(pruefe, rechte).flatMap((g) => g.reiter.map((r) => r.pfad));
        const neu = erlaubteEbenen(pruefe, rechte);
        const seiten = new Set(SEITEN.map((s) => s.pfad));
        expect(pfadeNeu(neu).filter((p) => seiten.has(p)).sort()).toEqual([...klassisch].sort());
        for (const e of neu) expect(e.reiter.length).toBeGreaterThan(0);
      }
    }
    // Unterseite nur mit Schreibrecht (Berichtsvorlagen); ausgeblendeter Reiter nimmt seine Unterseiten mit
    expect(pfadeNeu(erlaubteEbenen((b, aktion) => darf("INVESTOR", b, aktion)))).not.toContain("/berichte/vorlagen");
    expect(pfadeNeu(erlaubteEbenen((b, aktion) => darf("ADMIN", b, aktion)))).toContain("/berichte/vorlagen");
    expect(pfadeNeu(erlaubteEbenen(() => true, basis))).not.toContain("/berichte/vorlagen");
    expect(reiterErlaubt(basis, "/berichte/vorlagen/x")).toBe(false);
    expect(reiterErlaubt(basis, "/gesellschaften/kredite/x")).toBe(false);
    // Verwaltung lässt sich nicht abschalten
    expect(reiterErlaubt({ ...basis, reiterAus: ["/rechte", "/einstellungen"] }, "/rechte/branding")).toBe(true);
  });

  it("nimmt die eigene Wahl vor der Voreinstellung des Mandanten, sonst neu", () => {
    expect(wirksameNavigation(null, null)).toBe("NEU");
    expect(wirksameNavigation(null, "KLASSISCH")).toBe("KLASSISCH");
    expect(wirksameNavigation("NEU", "KLASSISCH")).toBe("NEU");
    expect(wirksameNavigation("KLASSISCH", "NEU")).toBe("KLASSISCH");
    expect(wirksameNavigation("quatsch", undefined)).toBe("NEU");
  });
});

describe("Filter-Links", () => {
  it("setzt und entfernt Parameter und behält die übrigen", () => {
    expect(filterHref("/kredite", { g: "a", zins: undefined }, "zins", "FEST")).toBe("/kredite?g=a&zins=FEST");
    expect(filterHref("/kredite", { g: "a", zins: "FEST" }, "g", undefined)).toBe("/kredite?zins=FEST");
    expect(filterHref("/kredite", {}, "g", undefined)).toBe("/kredite");
  });
});
