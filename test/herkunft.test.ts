import { describe, expect, it } from "vitest";
import { istDirektaufruf, leseBezug, leseVerlauf, mitVorauswahl, navigiere, objektAusPfad, sichtbareStationen, type Verlauf } from "@/lib/herkunft";

function gehe(urls: string[]): Verlauf {
  let v: Verlauf | null = null;
  for (const u of urls) v = navigiere(v, u).verlauf;
  return v!;
}

describe("Herkunft: Objekte aus Pfaden", () => {
  it("erkennt Detailseiten", () => {
    expect(objektAusPfad("/haeuser/abc123")).toEqual({ art: "haus", id: "abc123" });
    expect(objektAusPfad("/gesellschaften/g1")).toEqual({ art: "gesellschaft", id: "g1" });
    expect(objektAusPfad("/gesellschaften/kredite/k1")).toEqual({ art: "kredit", id: "k1" });
    expect(objektAusPfad("/mieter/personen/m1")).toEqual({ art: "mieter", id: "m1" });
    expect(objektAusPfad("/portfolios/p1")).toEqual({ art: "portfolio", id: "p1" });
  });
  it("Listen, Neu-Seiten und Unterseiten sind keine Objekte", () => {
    for (const p of ["/haeuser", "/haeuser/neu", "/gesellschaften/neu", "/gesellschaften/referenzzinsen", "/haeuser/abc/bearbeiten", "/auswertungen"]) {
      expect(objektAusPfad(p)).toBeNull();
    }
  });
});

describe("Herkunft: Verlauf je Tab", () => {
  it("neue Seiten werden Stationen, Filter ändern nur die Station", () => {
    const v = gehe(["/gesellschaften/g1", "/haeuser/h1", "/auswertungen?h=h1", "/auswertungen?h=h1&ansicht=karte"]);
    expect(v.eintraege.map((e) => e.url)).toEqual(["/gesellschaften/g1", "/haeuser/h1", "/auswertungen?h=h1&ansicht=karte"]);
    expect(v.index).toBe(2);
  });

  it("zurück auf den Pfad der vorigen Station springt zurück, vor wieder vor", () => {
    let v = gehe(["/mieter?q=x&seite=3", "/haeuser/h1"]);
    const z = navigiere(v, "/mieter?q=x&seite=3");
    expect(z.art).toBe("zurueck");
    expect(z.verlauf.index).toBe(0);
    expect(z.verlauf.eintraege).toHaveLength(2);
    v = z.verlauf;
    const vor = navigiere(v, "/haeuser/h1");
    expect(vor.art).toBe("vor");
    expect(vor.verlauf.index).toBe(1);
  });

  it("neue Seite nach einem Rücksprung verwirft die alten Folgestationen", () => {
    let v = gehe(["/", "/haeuser/h1", "/auswertungen"]);
    v = navigiere(v, "/haeuser/h1").verlauf;
    v = navigiere(v, "/dokumente").verlauf;
    expect(v.eintraege.map((e) => e.pfad)).toEqual(["/", "/haeuser/h1", "/dokumente"]);
  });

  it("Sprung auf eine Station im Pfad", () => {
    const v = gehe(["/gesellschaften/g1", "/haeuser/h1", "/auswertungen", "/dokumente"]);
    const s = navigiere(v, "/gesellschaften/g1", 0);
    expect(s.art).toBe("sprung");
    expect(s.verlauf.index).toBe(0);
  });

  it("zeigt höchstens 5 Stationen; ohne Herkunft keine", () => {
    expect(sichtbareStationen(gehe(["/haeuser/h1"]))).toEqual([]);
    const v = gehe(["/", "/a", "/b", "/c", "/d", "/e", "/f"]);
    const s = sichtbareStationen(v);
    expect(s.map((x) => x.station.pfad)).toEqual(["/b", "/c", "/d", "/e", "/f"]);
    expect(s.at(-1)?.index).toBe(v.index);
  });

  it("unlesbarer Speicher gilt als leer", () => {
    expect(leseVerlauf("kaputt")).toBeNull();
    expect(leseVerlauf(JSON.stringify({ eintraege: [{}], index: 0 }))).toBeNull();
    expect(navigiere(null, "/haeuser").art).toBe("start");
  });
});

describe("Herkunft: Vorauswahl", () => {
  it("wählt das Herkunftsobjekt vor, wenn noch nichts gewählt ist", () => {
    expect(mitVorauswahl("/auswertungen", { art: "haus", id: "h1" })).toBe("/auswertungen?h=h1");
    expect(mitVorauswahl("/auswertungen?ansicht=karte", { art: "gesellschaft", id: "g1" })).toBe("/auswertungen?ansicht=karte&g=g1");
    expect(mitVorauswahl("/mieter", { art: "haus", id: "h1" })).toBe("/mieter?haus=h1");
  });
  it("nutzt den Bezug, wenn die Seite das Objekt nicht kennt", () => {
    expect(mitVorauswahl("/kredite", { art: "haus", id: "h1" }, [{ art: "gesellschaft", id: "g1" }])).toBe("/kredite?g=g1");
  });
  it("lässt eine vorhandene Auswahl und fremde Seiten unverändert", () => {
    expect(mitVorauswahl("/auswertungen?g=g2", { art: "haus", id: "h1" })).toBeNull();
    expect(mitVorauswahl("/dokumente", { art: "haus", id: "h1" })).toBeNull();
    expect(mitVorauswahl("/auswertungen", null)).toBeNull();
    expect(mitVorauswahl("/kredite", { art: "haus", id: "h1" })).toBeNull();
  });
  it("liest den Bezug sicher", () => {
    expect(leseBezug("gesellschaft:g1")).toEqual([{ art: "gesellschaft", id: "g1" }]);
    expect(leseBezug("unsinn:x gesellschaft:<b>")).toEqual([]);
  });
});

describe("Herkunft: Direktaufruf", () => {
  it("ohne Herkunft bei eingetippter Adresse oder fremder Seite", () => {
    expect(istDirektaufruf("navigate", "", "https://app")).toBe(true);
    expect(istDirektaufruf("navigate", "https://andere.de/x", "https://app")).toBe(true);
    expect(istDirektaufruf("navigate", "https://app/haeuser", "https://app")).toBe(false);
    expect(istDirektaufruf("reload", "", "https://app")).toBe(false);
    expect(istDirektaufruf("back_forward", "", "https://app")).toBe(false);
  });
});
