import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import { darf, loeseRechte, VORLAGE_RECHTE, type Rechte, type Vorlage } from "@/lib/auth/rechte";
import {
  ARBEITSBEREICHE,
  NAVIGATIONSARTEN,
  SEITEN,
  aktiveEbene,
  ebenenName,
  ebenenNavigation,
  erlaubteEbenen,
  seiteZuPfad,
  wirksameNavigation,
} from "@/lib/navigation";
import { DREHSCHEIBEN, OBJEKT_ARTEN, erlaubteObjektReiter, objektReiter, objektZuOrt } from "@/lib/objekt-drehscheiben";
import { brotkrumen } from "@/components/navigation-kontext";
import { seitenTreffer } from "@/lib/suche";

const t = texte();
const pfade = (e: ReturnType<typeof ebenenNavigation>) => e.flatMap((x) => x.reiter.flatMap((r) => r.ziele.map((z) => z.pfad)));
const mitText = (ebenen: ReturnType<typeof ebenenNavigation>) =>
  ebenen.map((e) => ({
    ...e,
    text: ebenenName(t, e.schluessel),
    reiter: e.reiter.map((r) => ({ ...r, text: r.sammel ? t.navigationSammel[r.sammel] : t.navigation[r.textSchluessel], ziele: r.ziele.map((z) => ({ ...z, text: t.navigation[z.textSchluessel] })) })),
  }));

/** Rechte einer Vorlage, wie sie ein Benutzer mit genau dieser Gruppe bekommt. */
const vorlageRechte = (v: Vorlage): Rechte => (v === "ADMIN" ? loeseRechte({ rolle: "ADMIN", gruppen: [], einzel: null }) : loeseRechte({ rolle: "EXTERN", gruppen: [VORLAGE_RECHTE[v]], einzel: null }));

describe("Einteilung „Arbeitsbereiche“", () => {
  const alle = ebenenNavigation(() => true, ARBEITSBEREICHE);

  it("enthält jede Seite aus SEITEN genau einmal und keine fremden Pfade", () => {
    const eingeteilt = ARBEITSBEREICHE.flatMap((b) => b.reiter.flatMap((r) => r.pfade));
    expect(SEITEN.length).toBe(75);
    expect(new Set(eingeteilt).size).toBe(eingeteilt.length);
    expect([...eingeteilt].sort()).toEqual(SEITEN.map((s) => s.pfad).sort());
    // Unterseiten (Vorlagen, Einstellungen …) kommen mit ihrer Seite mit
    const ziele = pfade(alle);
    for (const s of SEITEN) for (const u of s.unterseiten ?? []) expect(ziele).toContain(u.pfad);
    expect(new Set(ziele).size).toBe(ziele.length);
  });

  it("hat sieben Bereiche mit höchstens sieben Reitern, alle mit Text und Frage", () => {
    expect(alle.map((e) => e.schluessel)).toEqual(["heute", "bestand", "betrieb", "finanzen", "entscheidungen", "investoren", "daten"]);
    for (const e of alle) {
      expect(ebenenName(t, e.schluessel)).toBeTruthy();
      expect(t.navigationArbeitsbereicheFrage[e.schluessel as keyof typeof t.navigationArbeitsbereicheFrage]).toBeTruthy();
      expect(e.reiter.length).toBeLessThanOrEqual(7);
      for (const r of e.reiter) {
        expect(r.ziele.length).toBeLessThanOrEqual(7);
        if (r.sammel) {
          expect(t.navigationSammel[r.sammel]).toBeTruthy();
          expect(r.ziele.length).toBeGreaterThan(1);
        }
      }
    }
  });

  it("ordnet die Reiter wie vorgegeben, die erste Seite ist das Ziel", () => {
    const erste = (k: string) => alle.find((e) => e.schluessel === k)!.reiter.map((r) => r.ziele[0].pfad);
    expect(erste("heute")).toEqual(["/", "/fristen", "/aufgaben", "/posteingang", "/tagesbericht", "/fehlende-daten", "/notizen"]);
    expect(erste("finanzen")[0]).toBe("/kreditspiegel");
    expect(erste("investoren")).toEqual(["/investoren", "/kapitalkonten", "/analysen", "/berichte", "/portal", "/datenraum"]);
  });

  it("lässt die bisherige Einteilung (Reiter, Seitenleiste) unverändert", () => {
    const reiter = erlaubteEbenen(() => true);
    expect(erlaubteEbenen(() => true, undefined, "SEITENLEISTE")).toEqual(reiter);
    expect(erlaubteEbenen(() => true, undefined, "NEU")).toEqual(reiter);
    expect(reiter[0].schluessel).toBe("ueberblick");
    expect(erlaubteEbenen(() => true, undefined, "ARBEITSBEREICHE")).toEqual(alle);
  });

  it("zeigt je Rolle und Vorlage in allen drei Arten dieselben Seiten, nur anders angeordnet", () => {
    const basis = { admin: false, reiterAus: ["/kredite", "/berichte", "/posteingang"], hausverwaltungsdetails: false } as unknown as Rechte;
    const faelle: Array<{ darf: (b: Parameters<typeof darf>[1], a?: "schreiben") => boolean; rechte?: Rechte }> = [
      ...(["ADMIN", "MITARBEITER", "HAUSVERWALTUNG", "INVESTOR", "EXTERN"] as const).flatMap((rolle) => [
        { darf: (b: Parameters<typeof darf>[1], a?: "schreiben") => darf(rolle, b, a) },
        { darf: (b: Parameters<typeof darf>[1], a?: "schreiben") => darf(rolle, b, a), rechte: basis },
      ]),
      ...(["ADMIN", "MITARBEITER", "HAUSVERWALTUNG", "INVESTOR", "BANK"] as const).map((v) => {
        const r = vorlageRechte(v);
        return { darf: (b: Parameters<typeof darf>[1], a?: "schreiben") => darf(r, b, a), rechte: r };
      }),
    ];
    for (const f of faelle) {
      const je = NAVIGATIONSARTEN.map((art) => erlaubteEbenen(f.darf, f.rechte, art));
      const mengen = je.map((e) => [...pfade(e)].sort());
      expect(mengen[1]).toEqual(mengen[0]);
      expect(mengen[2]).toEqual(mengen[0]);
      // leere Bereiche entfallen
      for (const e of je[2]) expect(e.reiter.length).toBeGreaterThan(0);
    }
    // Hausverwaltung: nur der Import, also nur „Daten und Verwaltung“
    expect(erlaubteEbenen((b) => darf("HAUSVERWALTUNG", b), undefined, "ARBEITSBEREICHE").map((e) => e.schluessel)).toEqual(["daten"]);
    // Bank: gesperrte Reiter fehlen auch hier
    const bank = vorlageRechte("BANK");
    const bankPfade = pfade(erlaubteEbenen((b, a) => darf(bank, b, a), bank, "ARBEITSBEREICHE"));
    expect(bankPfade).not.toContain("/kapitalkonten");
    expect(bankPfade).not.toContain("/posteingang");
    expect(bankPfade).toContain("/kredite");
  });

  it("findet für Detailpfade den richtigen Bereich", () => {
    const bereich = (p: string) => aktiveEbene(alle, p)?.ebene.schluessel;
    expect(bereich("/")).toBe("heute");
    expect(bereich("/haeuser/abc")).toBe("bestand");
    expect(bereich("/haeuser/einheiten/e1")).toBe("bestand");
    expect(bereich("/gesellschaften/g1/finanzen")).toBe("bestand");
    expect(bereich("/gesellschaften/kredite/xyz")).toBe("finanzen");
    expect(bereich("/gesellschaften/referenzzinsen")).toBe("finanzen");
    expect(bereich("/kredite/angebote")).toBe("finanzen");
    expect(bereich("/kapitaldienst")).toBe("finanzen");
    expect(bereich("/instandhaltung/h1")).toBe("betrieb");
    expect(bereich("/datenhilfe/x/y")).toBe("heute");
    expect(bereich("/berichte/vorlagen")).toBe("investoren");
    expect(bereich("/rechte/branding")).toBe("daten");
    expect(aktiveEbene(alle, "/kredite/angebote")?.reiter.schluessel).toBe("refinanzierung");
  });

  it("Brotkrumen und Befehlspalette arbeiten auf der neuen Einteilung", () => {
    const ebenen = mitText(alle);
    const krumen = (p: string, seite: Parameters<typeof brotkrumen>[2] = {}) => brotkrumen(ebenen, p, seite)?.krumen.map((k) => k.text);
    expect(krumen("/tilgungsplaene")).toEqual(["Finanzierung und Liquidität", "Zahlungen", "Tilgungspläne"]);
    expect(krumen("/gesellschaften/kredite/k1", { titel: "Darlehen 1", zurueck: { href: "/gesellschaften/g1", text: "CR Alpha GmbH" } })).toEqual([
      "Finanzierung und Liquidität",
      "Kredite",
      "CR Alpha GmbH",
      "Darlehen 1",
    ]);
    expect(krumen("/haeuser/einheiten/e1", { titel: "WE 01", zurueck: { href: "/haeuser/h1", text: "Ahornweg 20" } })).toEqual(["Bestand", "Flächen", "Einheiten", "Ahornweg 20", "WE 01"]);
    expect(seitenTreffer(ebenen, "Liquid")[0]).toEqual({ pfad: "/liquiditaet", text: "Liquidität", unter: "Finanzierung und Liquidität › Liquidität" });
  });

  it("speichert die dritte Art als eigene Wahl oder Voreinstellung", () => {
    expect(wirksameNavigation("ARBEITSBEREICHE", "NEU")).toBe("ARBEITSBEREICHE");
    expect(wirksameNavigation(null, "ARBEITSBEREICHE")).toBe("ARBEITSBEREICHE");
  });
});

describe("Objekt-Drehscheiben", () => {
  it("verweisen nur auf vorhandene Seiten der Navigation, mit Text", () => {
    for (const art of OBJEKT_ARTEN) {
      for (const r of DREHSCHEIBEN[art]) {
        expect(seiteZuPfad(r.recht)?.pfad).toBe(r.recht);
        expect(seiteZuPfad(r.ziel.replace("{id}", "x").split(/[?#]/)[0])).not.toBeNull();
        expect(t.objektReiter[r.schluessel]).toBeTruthy();
        expect(t.objektReiter.label[art]).toBeTruthy();
      }
    }
  });

  it("zeigen nur erlaubte Ziele", () => {
    const admin = erlaubteObjektReiter((b, a) => darf("ADMIN", b, a));
    expect(admin.haus).toEqual(DREHSCHEIBEN.haus.map((r) => r.schluessel));
    // Bank: keine Szenarien (Exit) – Haus ohne Exit, aber mit Gutachten und Dokumenten
    const bank = vorlageRechte("BANK");
    const fuerBank = erlaubteObjektReiter((b, a) => darf(bank, b, a), bank);
    expect(fuerBank.haus).not.toContain("exit");
    expect(fuerBank.haus).toContain("gutachten");
    expect(fuerBank.haus).toContain("dokumente");
    // Ausgeblendeter Reiter „Kredite“ nimmt Finanzierung und den ganzen Kredit mit
    const ohneKredite = { ...bank, reiterAus: [...bank.reiterAus, "/kredite"] };
    const r = erlaubteObjektReiter((b, a) => darf(ohneKredite, b, a), ohneKredite);
    expect(r.haus).not.toContain("finanzierung");
    expect(r.gesellschaft).not.toContain("kredite");
    expect(r.kredit).toEqual(["dokumente"]);
    // Hausverwaltung (nur Import): nichts
    expect(erlaubteObjektReiter((b) => darf("HAUSVERWALTUNG", b)).haus).toEqual([]);
    expect(objektReiter("haus", "h1", ["steckbrief", "exit"])).toEqual([
      { schluessel: "steckbrief", href: "/haeuser/h1" },
      { schluessel: "exit", href: "/exit?h=h1" },
    ]);
  });

  it("erkennen Objekt und aktiven Reiter an der Adresse", () => {
    const such = (q: string) => new URLSearchParams(q);
    expect(objektZuOrt("/haeuser/h1", null)).toEqual({ art: "haus", id: "h1", aktiv: "steckbrief" });
    expect(objektZuOrt("/haeuser/h1", null, "einheiten")).toEqual({ art: "haus", id: "h1", aktiv: "einheitenMieter" });
    expect(objektZuOrt("/haeuser/h1/gutachten/g9", null)).toEqual({ art: "haus", id: "h1", aktiv: "gutachten" });
    expect(objektZuOrt("/energie/h1", null)?.aktiv).toBe("energie");
    expect(objektZuOrt("/dokumente/haus/h1", null)).toEqual({ art: "haus", id: "h1", aktiv: "dokumente" });
    expect(objektZuOrt("/exit", such("h=h1"))).toEqual({ art: "haus", id: "h1", aktiv: "exit" });
    expect(objektZuOrt("/exit", such(""))).toBeNull();
    expect(objektZuOrt("/gesellschaften/g1/finanzen/2024", null)).toEqual({ art: "gesellschaft", id: "g1", aktiv: "finanzen" });
    expect(objektZuOrt("/gesellschaften/kredite/k1", null)).toEqual({ art: "kredit", id: "k1", aktiv: "vertrag" });
    expect(objektZuOrt("/dokumente/kredit/k1", null)?.art).toBe("kredit");
    // Listen, Formulare und Einheiten sind keine Drehscheiben
    for (const p of ["/haeuser", "/haeuser/neu", "/haeuser/h1/bearbeiten", "/haeuser/einheiten/e1", "/gesellschaften/referenzzinsen", "/gesellschaften/kredite/neu", "/energie"]) {
      expect(objektZuOrt(p, null)).toBeNull();
    }
  });
});
