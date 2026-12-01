import { describe, expect, it } from "vitest";
import { dezimal } from "@/lib/geld";
import { kappungsgrenze } from "@/lib/kappungsgrenze";
import {
  erkenneMietaenderungen,
  laufendeMinderung,
  letzteMietaenderung,
  ohneMinderung,
  ungeklaerteRueckgaenge,
  vertraglicheMiete,
  wirksameLetzteErhoehung,
  type Entscheidung,
  type ListenPunkt,
} from "@/lib/mietaenderung";

/** Monatliche Listen ab Januar 2024 mit den angegebenen Mieten (Stichtag Monatsende). */
function monatlich(mieten: number[], start = 2024): ListenPunkt[] {
  return mieten.map((m, i) => {
    const jahr = start + Math.floor(i / 12);
    const monat = (i % 12) + 1;
    const letzter = new Date(Date.UTC(jahr, monat, 0)).getUTCDate();
    return { stichtag: `${jahr}-${String(monat).padStart(2, "0")}-${letzter}`, miete: dezimal(m), quelle: `Liste ${jahr}-${monat}` };
  });
}
const basis = { beginn: "2020-01-01", indexmiete: false, vormiete: null, entscheidungen: [] as Entscheidung[] };
const entscheidung = (datum: string, art: Entscheidung["art"], e: Partial<Entscheidung> = {}): Entscheidung => ({ datum, art, grund: null, von: null, bis: null, notiz: null, am: new Date("2026-01-01"), durch: "Test", ...e });

describe("Mietänderungen aus Mieterlisten", () => {
  it("Erhöhung wird als Mieterhöhung vorgeschlagen, bei Indexmiete als Indexanpassung", () => {
    const punkte = monatlich([800, 800, 850, 850]);
    const [c] = erkenneMietaenderungen({ ...basis, punkte });
    expect(c.datum).toBe("2024-03-31");
    expect(c.vorherStichtag).toBe("2024-02-29");
    expect(c.von.toString()).toBe("800");
    expect(c.auf.toString()).toBe("850");
    expect(c.art).toBe("MIETERHOEHUNG");
    expect(c.herkunft).toBe("vorschlag");
    expect(erkenneMietaenderungen({ ...basis, indexmiete: true, punkte })[0].art).toBe("INDEXANPASSUNG");
  });

  it("Rückgang mit Rückkehr auf den alten Wert innerhalb von 12 Monaten: befristete Minderung, Rückkehr ist keine Mieterhöhung", () => {
    const punkte = monatlich([800, 800, 640, 640, 640, 800, 800]);
    const liste = erkenneMietaenderungen({ ...basis, punkte });
    expect(liste.map((c) => c.art)).toEqual(["BEFRISTETE_MINDERUNG", "MINDERUNG_ENDE"]);
    const m = liste[0].minderung!;
    expect(m.von).toBe("2024-03-31");
    expect(m.endeLaut).toBe("2024-06-30");
    expect(m.vertraglicheMiete.toString()).toBe("800");
    expect(m.geminderteMiete.toString()).toBe("640");
    // zählt nicht als letzte Mietänderung
    expect(letzteMietaenderung(liste, "2024-12-31")).toBeNull();
    // während der Minderung gilt die vertragliche Miete
    expect(laufendeMinderung(liste, "2024-04-15")?.vertraglicheMiete.toString()).toBe("800");
    expect(vertraglicheMiete(dezimal(640), liste, "2024-04-15")).toEqual({ miete: dezimal(800), gemindert: true });
    expect(laufendeMinderung(liste, "2024-07-31")).toBeNull();
  });

  it("Rückgang ohne Rückkehr (oder erst nach mehr als 12 Monaten): „Mietrückgang prüfen“, nicht automatisch eingeordnet", () => {
    const ohne = erkenneMietaenderungen({ ...basis, punkte: monatlich([800, 800, 700, 700, 700]) });
    expect(ohne[0].art).toBeNull();
    expect(ohne[0].herkunft).toBe("offen");
    expect(ungeklaerteRueckgaenge(ohne)).toHaveLength(1);
    const spaet = erkenneMietaenderungen({ ...basis, punkte: monatlich([800, 700, ...Array(13).fill(700), 800]) });
    expect(spaet[0].art).toBeNull();
    // ohne vorherige Minderung ist der spätere Anstieg ein Vorschlag „Mieterhöhung“
    expect(spaet[1].art).toBe("MIETERHOEHUNG");
  });

  it("Entscheidung geht vor: laufende Minderung mit Grund und geplantem Ende", () => {
    const punkte = monatlich([800, 800, 600, 600]);
    const liste = erkenneMietaenderungen({ ...basis, punkte, entscheidungen: [entscheidung("2024-03-31", "BEFRISTETE_MINDERUNG", { grund: "SCHADEN", von: "2024-03-01", bis: "2024-09-30", notiz: "Wasserschaden" })] });
    expect(liste[0].herkunft).toBe("entschieden");
    expect(liste[0].vorschlag).toBeNull();
    const m = laufendeMinderung(liste, "2024-04-30")!;
    expect(m.bis).toBe("2024-09-30");
    expect(m.grund).toBe("SCHADEN");
    expect(m.abgelaufen).toBe(false);
    expect(laufendeMinderung(liste, "2024-10-31")?.abgelaufen).toBe(true);
  });

  it("Mieterwechsel: von der letzten Miete des Vormieters auf die erste Miete", () => {
    const liste = erkenneMietaenderungen({ ...basis, beginn: "2024-01-01", vormiete: { stichtag: "2023-11-30", miete: dezimal(700), quelle: "Liste 2023-11" }, punkte: monatlich([780, 780]) });
    expect(liste[0]).toMatchObject({ datum: "2024-01-01", art: "MIETERWECHSEL" });
    expect(liste[0].differenz.toString()).toBe("80");
    expect(letzteMietaenderung(liste, "2024-02-29")?.art).toBe("MIETERWECHSEL");
  });

  it("Frist: gespeicherte „letzte Mieterhöhung“ im Zeitraum einer Minderung zählt nicht", () => {
    const punkte = monatlich([800, 800, 640, 640, 800, 800]);
    const liste = erkenneMietaenderungen({ ...basis, punkte });
    // Hausverwaltung hat das Ende der Minderung als „Mieterhöhung“ eingetragen
    const w = wirksameLetzteErhoehung("2024-05-01", "2020-01-01", liste);
    expect(w.ignoriert).toBe("2024-05-01");
    expect(w.datum).toBeNull();
    expect(w.herkunft).toBe("mietbeginn");
    // außerhalb jeder Minderung bleibt das gespeicherte Datum
    expect(wirksameLetzteErhoehung("2023-06-01", "2020-01-01", liste)).toEqual({ datum: "2023-06-01", herkunft: "feld", ignoriert: null });
  });

  it("Frist: bestätigte Erhöhung laut Liste nach dem gespeicherten Datum zählt mit ihrem Stichtag; durch das Datum erklärte nicht", () => {
    const punkte = monatlich([800, 800, 850, 850, 900]);
    const liste = erkenneMietaenderungen({ ...basis, punkte, entscheidungen: [entscheidung("2024-05-31", "MIETERHOEHUNG")] });
    expect(wirksameLetzteErhoehung("2024-03-01", "2020-01-01", liste)).toEqual({ datum: "2024-05-31", herkunft: "mieterliste", ignoriert: null });
    // ohne Bestätigung bleibt das gespeicherte Datum (keine Änderung bestehender Fristen)
    expect(wirksameLetzteErhoehung("2024-03-01", "2020-01-01", erkenneMietaenderungen({ ...basis, punkte })).datum).toBe("2024-03-01");
  });

  it("Kappungsgrenze rechnet mit der vertraglichen Miete ohne Minderung", () => {
    // Minderung genau zum Beginn des Drei-Jahres-Zeitraums: Listenwert 600 statt vertraglich 800
    const punkte = monatlich([800, 800, 600, 600, 800, 800, 800, 800, 800, 800, 880], 2023);
    const liste = erkenneMietaenderungen({ ...basis, punkte });
    const historie = ohneMinderung(punkte, liste, "(ohne Minderung)");
    expect(historie[2].miete.toString()).toBe("800");
    expect(historie[2].quelle).toContain("ohne Minderung");
    const k = kappungsgrenze({ aktuelleMiete: dezimal(880), beginn: "2020-01-01", letzteMieterhoehung: "2023-11-01", wirksamAb: "2026-03-31", historie });
    expect(k.art).toBe("berechnet");
    if (k.art === "berechnet") expect(k.ausgangsmiete.toString()).toBe("800");
  });
});
