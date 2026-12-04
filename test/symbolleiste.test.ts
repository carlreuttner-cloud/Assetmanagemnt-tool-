import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import { darf, type Rechte } from "@/lib/auth/rechte";
import { flyoutEintraege, flyoutIndex, flyoutSchritt, monogramm, offenesFlyout, type FlyoutZustand } from "@/lib/flyout";
import { aktiveEbene, ebenenNavigation, erlaubteEbenen, REITER_LEISTE_COOKIE, LEISTE_SCHMAL_COOKIE, ebenenName } from "@/lib/navigation";

const t = texte();

describe("Symbolleiste in der Navigation „Reiter“: aktive Ebene", () => {
  const ebenen = ebenenNavigation();
  it.each([
    ["/", "ueberblick"],
    ["/haeuser", "haeuser"],
    ["/haeuser/abc", "haeuser"],
    ["/dcf", "haeuser"],
    ["/kredite", "finanzierung"],
    ["/einstellungen", "verwaltung"],
  ])("%s gehört zur Ebene %s", (pfad, ebene) => {
    expect(aktiveEbene(ebenen, pfad)?.ebene.schluessel).toBe(ebene);
  });

  it("hat für jede Ebene einen Namen (Tooltip und aria-label)", () => {
    for (const e of ebenen) expect(ebenenName(t, e.schluessel)).toBeTruthy();
  });
});

describe("Aufklapp-Menü: Einträge", () => {
  const ebenen = ebenenNavigation();

  it("zeigt oben die Ebene, darunter alle Reiter und bei Sammelreitern die Unterseiten", () => {
    const haeuser = ebenen.find((e) => e.schluessel === "haeuser")!;
    const liste = flyoutEintraege(ebenen, "haeuser", "/haeuser");
    expect(liste[0]).toMatchObject({ art: "ebene", pfad: haeuser.reiter[0].ziele[0].pfad, aufDemWeg: true });
    expect(liste.filter((e) => e.art === "reiter").map((e) => e.schluessel)).toEqual(haeuser.reiter.map((r) => `r:${r.schluessel}`));
    const unterseiten = haeuser.reiter.filter((r) => r.ziele.length > 1).flatMap((r) => r.ziele.map((z) => z.pfad));
    expect(liste.filter((e) => e.art === "unterseite").map((e) => e.pfad)).toEqual(unterseiten);
    // ein Sammelreiter führt zu seiner ersten Seite
    const bewertung = haeuser.reiter.find((r) => r.sammel === "bewertung")!;
    expect(liste.find((e) => e.schluessel === "r:bewertung")?.pfad).toBe(bewertung.ziele[0].pfad);
  });

  it("markiert genau die aktuelle Seite", () => {
    const liste = flyoutEintraege(ebenen, "haeuser", "/dcf");
    expect(liste.filter((e) => e.aktuell).map((e) => e.pfad)).toEqual(["/dcf"]);
    expect(liste.find((e) => e.schluessel === "r:bewertung")?.aufDemWeg).toBe(true);
    // anderes Menü als die aktuelle Ebene: nichts markiert
    expect(flyoutEintraege(ebenen, "finanzierung", "/dcf").some((e) => e.aktuell || e.aufDemWeg)).toBe(false);
  });

  it("zeigt nur erlaubte Reiter (Hausverwaltung ohne Hausverwaltungsdetails)", () => {
    const rechte: Rechte = {
      admin: false,
      bereiche: { uebersicht: "lesen", haeuser: "schreiben", mieter: "lesen" },
      reiterAus: ["/energie"],
      hausverwaltungsdetails: false,
      dokumenttypen: "alle",
      alleDaten: false,
      nurLesen: false,
    };
    const erlaubt = erlaubteEbenen((b, a) => darf(rechte, b, a), rechte);
    const alle = erlaubt.flatMap((e) => flyoutEintraege(erlaubt, e.schluessel, "/haeuser").map((x) => x.pfad));
    expect(erlaubt.map((e) => e.schluessel)).not.toContain("finanzierung");
    expect(alle).not.toContain("/kredite");
    expect(alle).not.toContain("/energie");
    expect(alle).not.toContain("/einheiten");
    expect(flyoutEintraege(erlaubt, "finanzierung", "/")).toEqual([]);
    // jeder Eintrag stammt aus den erlaubten Ebenen
    const erlaubtePfade = new Set(erlaubt.flatMap((e) => e.reiter.flatMap((r) => r.ziele.map((z) => z.pfad))));
    for (const p of alle) expect(erlaubtePfade.has(p)).toBe(true);
  });
});

describe("Aufklapp-Menü: Öffnen und Schließen", () => {
  const auf: FlyoutZustand = { id: "e:haeuser", pfad: "/" };

  it("öffnet per Klick, schließt beim zweiten Klick auf dasselbe Symbol", () => {
    const z = flyoutSchritt(null, { art: "umschalten", id: "e:haeuser", pfad: "/" });
    expect(offenesFlyout(z, "/")).toBe("e:haeuser");
    expect(flyoutSchritt(z, { art: "umschalten", id: "e:haeuser", pfad: "/" })).toBeNull();
  });

  it("hat immer nur ein Menü offen", () => {
    const z = flyoutSchritt(auf, { art: "umschalten", id: "e:finanzierung", pfad: "/" });
    expect(offenesFlyout(z, "/")).toBe("e:finanzierung");
  });

  it("schließt nach der Auswahl, mit Esc und bei Klick außerhalb", () => {
    expect(flyoutSchritt(auf, { art: "auswahl" })).toBeNull();
    expect(flyoutSchritt(auf, { art: "esc" })).toBeNull();
    expect(flyoutSchritt(auf, { art: "aussen" })).toBeNull();
  });

  it("gilt nach einem Seitenwechsel als geschlossen, auch ohne Ereignis", () => {
    expect(offenesFlyout(auf, "/")).toBe("e:haeuser");
    expect(offenesFlyout(auf, "/haeuser")).toBeNull();
    // ein auf der neuen Seite wieder geöffnetes Menü ist offen
    expect(offenesFlyout(flyoutSchritt(auf, { art: "umschalten", id: "e:haeuser", pfad: "/haeuser" }), "/haeuser")).toBe("e:haeuser");
  });

  it("wandert mit Pfeiltasten rundum, Pos1 und Ende", () => {
    expect(flyoutIndex(-1, 4, "ArrowDown")).toBe(0);
    expect(flyoutIndex(-1, 4, "ArrowUp")).toBe(3);
    expect(flyoutIndex(3, 4, "ArrowDown")).toBe(0);
    expect(flyoutIndex(0, 4, "ArrowUp")).toBe(3);
    expect(flyoutIndex(2, 4, "Home")).toBe(0);
    expect(flyoutIndex(1, 4, "End")).toBe(3);
    expect(flyoutIndex(1, 4, "Enter")).toBeNull();
    expect(flyoutIndex(0, 0, "ArrowDown")).toBeNull();
  });
});

describe("Symbolleiste: Kopf und gemerkte Breite", () => {
  it("bildet ein Monogramm aus dem Mandantennamen", () => {
    expect(monogramm("CR Demo Immobilien GmbH")).toBe("CR");
    expect(monogramm("Demo Hausverwaltung")).toBe("DH");
    expect(monogramm("muster")).toBe("M");
    expect(monogramm("  ")).toBe("?");
  });

  it("merkt die Breite in „Reiter“ getrennt von der eingeklappten Seitenleiste", () => {
    expect(REITER_LEISTE_COOKIE).not.toBe(LEISTE_SCHMAL_COOKIE);
  });

  it("hat Texte für Leiste, Konto und leere Listen", () => {
    const tn = t.navigationsart;
    for (const k of ["symbolleiste", "leisteAusklappen", "leisteEinklappen", "konto", "keineZuletzt"] as const) expect(tn[k]).toBeTruthy();
  });
});
