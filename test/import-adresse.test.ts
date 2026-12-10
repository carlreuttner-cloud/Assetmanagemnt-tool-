/**
 * Import-Adresse (ohne Datenbank): Die Automatik greift nur, wenn ALLE Bedingungen erfüllt sind; jede einzelne
 * Bedingung verhindert sie für sich allein. Dazu Weiterleitungen, Signatur des Webhooks und der Tagesbericht.
 */
import { describe, expect, it } from "vitest";
import { texte } from "@/i18n";
import { AUTOMATIK_ARTEN_STANDARD, AUTOMATIK_GRUENDE, automatikArtenAus, automatikWahl, pruefeAutomatik, type AutomatikEingabe, type AutomatikGrund } from "@/lib/einspielen/automatik";
import type { Vorschlag, VorschlagZeile } from "@/lib/einspielen/vorschlag";
import { bestimmeAbsender, findeUrsprungsabsender, leseAdresse } from "@/lib/mail-weiterleitung";
import { TokenSpeicher, mailgunSignatur, maxMailMb, pruefeMailgunSignatur } from "@/lib/mail-webhook";
import { berichtFaellig, berlinMitternacht, berlinZeit, istUhrzeit, tagesGrenzen, tagesberichtMail } from "@/lib/tagesbericht";

const zeile = (z: Partial<VorschlagZeile> = {}): VorschlagZeile => ({ schluessel: "z2", gruppe: "neu", bezeichnung: "30.11.2026 · Zins", feld: "Buchung", typ: "betrag", alt: null, neu: "1234.56", fundstelle: "Zeile 2", zitat: "30.11.2026 | Zinsen | 1.234,56", waehlbar: true, gewaehlt: true, ...z });

function sicher(): AutomatikEingabe {
  const vorschlag: Vorschlag = {
    erkennung: {
      format: "csv",
      art: { art: "KREDITBUCHUNGEN", sicherheit: "hoch", gruende: [], alternativen: [], ueber: "struktur" },
      objekt: { objekt: { art: "kredit", id: "k1", name: "Darlehen Nordbank" }, sicherheit: "hoch", gruende: [], konkurrenz: [], ueber: "merkmal" },
      stichtag: { datum: "2026-11-30", quelle: "datei", beleg: "Zeile 2" },
      ki: "nichtNoetig",
      kiModell: null,
      hinweis: null,
    },
    zeilen: [zeile(), zeile({ schluessel: "z3", gruppe: "unveraendert", waehlbar: false, gewaehlt: false })],
    angaben: {},
    hindernis: null,
    hindernisWerte: {},
    doppelt: null,
    seite: null,
  };
  return { modus: "AUTOMATISCH", erlaubteArten: [...AUTOMATIK_ARTEN_STANDARD], vorschlag, absenderVertraut: true };
}

describe("Automatisch übernehmen, wenn sicher", () => {
  it("übernimmt, wenn alle Bedingungen erfüllt sind", () => {
    expect(pruefeAutomatik(sicher())).toEqual({ sicher: true, gruende: [] });
    expect(automatikWahl(sicher().vorschlag)).toEqual(["z2"]);
  });

  // Jede Bedingung für sich allein: genau eine Angabe wird verschlechtert, alles andere bleibt sicher.
  const faelle: Array<[string, AutomatikGrund, (e: AutomatikEingabe) => void]> = [
    ["Einstellung „Nur vorschlagen“", "modus", (e) => (e.modus = "NUR_VORSCHLAGEN")],
    ["Art nur mit Sicherheit „mittel“", "artUnsicher", (e) => (e.vorschlag.erkennung.art.sicherheit = "mittel")],
    ["Art nicht in der erlaubten Liste", "artNichtErlaubt", (e) => (e.erlaubteArten = ["MIETERLISTE"])],
    ["Art grundsätzlich nicht automatikfähig (Kreditvertrag)", "artNichtErlaubt", (e) => { e.vorschlag.erkennung.art.art = "KREDITVERTRAG"; e.erlaubteArten = ["KREDITVERTRAG" as never]; }],
    ["Zuordnung nur über die KI", "zuordnung", (e) => (e.vorschlag.erkennung.objekt.ueber = "ki")],
    ["Zuordnung nicht sicher", "zuordnung", (e) => (e.vorschlag.erkennung.objekt.sicherheit = "mittel")],
    ["Zuordnung fehlt", "zuordnung", (e) => (e.vorschlag.erkennung.objekt.objekt = null)],
    ["kein Stichtag", "stichtag", (e) => (e.vorschlag.erkennung.stichtag = null)],
    ["Rückfrage offen", "hindernis", (e) => (e.vorschlag.hindernis = "spaltenFehlen")],
    ["nichts zu übernehmen", "hindernis", (e) => (e.vorschlag.zeilen = [zeile({ gruppe: "unveraendert" })])],
    ["Konflikt mit dem Bestand", "konflikt", (e) => e.vorschlag.zeilen.push(zeile({ schluessel: "z9", gruppe: "konflikt" }))],
    ["Wert ohne Stichtag", "konflikt", (e) => e.vorschlag.zeilen.push(zeile({ schluessel: "z9", gruppe: "ohneStichtag" }))],
    ["Löschung", "loeschung", (e) => (e.vorschlag.zeilen[0].wirkung = "loeschung")],
    ["Einheiten des Bestands fehlen in der Datei", "loeschung", (e) => (e.vorschlag.angaben.fehlendeEinheiten = "WE 07")],
    ["neue Stammdaten in einer Zeile", "stammdaten", (e) => (e.vorschlag.zeilen[0].wirkung = "stammdaten")],
    ["neuer Kredit aus einem Vertrag", "stammdaten", (e) => (e.vorschlag.angaben.neuerKredit = true)],
    ["Wert ohne Zitat", "beleg", (e) => (e.vorschlag.zeilen[0].zitat = null)],
    ["Wert ohne Fundstelle", "beleg", (e) => (e.vorschlag.zeilen[0].fundstelle = " ")],
    ["Zeile nicht lesbar", "zeilenfehler", (e) => e.vorschlag.zeilen.push(zeile({ schluessel: "x4", gruppe: "fehler", waehlbar: false }))],
    ["Absender unbekannt", "absender", (e) => (e.absenderVertraut = false)],
    ["Datei schon eingespielt", "doppelt", (e) => (e.vorschlag.doppelt = { importId: "i1", am: "2026-11-30T10:00:00.000Z" })],
  ];
  it.each(faelle)("%s verhindert die Automatik allein", (_name, grund, aendere) => {
    const e = sicher();
    aendere(e);
    const r = pruefeAutomatik(e);
    expect(r.sicher).toBe(false);
    expect(r.gruende).toEqual([grund]);
  });

  it("deckt jede Bedingung mit mindestens einem Fall ab und hat für jede einen Text", () => {
    expect(new Set(faelle.map((f) => f[1]))).toEqual(new Set(AUTOMATIK_GRUENDE));
    const t = texte("de").tagesbericht.gruende as Record<string, string>;
    for (const g of AUTOMATIK_GRUENDE) expect(t[g]).toBeTruthy();
  });

  it("legt ältere Fassungen automatisch ab und braucht für Arten ohne Ziel keine Zuordnung", () => {
    const e = sicher();
    e.vorschlag.zeilen = [zeile({ gruppe: "aelter" })];
    expect(pruefeAutomatik(e).sicher).toBe(true);
    const k = sicher();
    k.vorschlag.erkennung.art.art = "KONTOAUSZUG";
    k.vorschlag.erkennung.objekt = { objekt: null, sicherheit: "hoch", gruende: [], konkurrenz: [], ueber: null };
    expect(pruefeAutomatik(k).sicher).toBe(true);
  });

  it("lässt in der Einstellung nur automatikfähige Arten zu", () => {
    expect(automatikArtenAus(["MIETERLISTE", "KREDITVERTRAG", "STAMMDATEN", "quatsch"])).toEqual(["MIETERLISTE"]);
  });
});

describe("Weitergeleitete Mails", () => {
  it("liest den ursprünglichen Absender aus dem Weiterleitungskopf (Outlook, Gmail, Apple Mail)", () => {
    expect(findeUrsprungsabsender("Hallo,\nzur Info.\n\nVon: HV Müller <post@hv-mueller.example>\nGesendet: Montag, 30. November 2026 09:12\nAn: Carl\nBetreff: Mieterliste")).toEqual({ adresse: "post@hv-mueller.example", name: "HV Müller" });
    expect(findeUrsprungsabsender("---------- Forwarded message ---------\nFrom: Bank <kredit@testbank-nord.example>\nDate: Mon, 30 Nov 2026\nSubject: Auszug\nTo: x")?.adresse).toBe("kredit@testbank-nord.example");
    expect(findeUrsprungsabsender("Anfang der weitergeleiteten Nachricht:\n\n> Von: \"Steuerbüro\" <kanzlei@stb.example>\n> Betreff: SuSa\n> Datum: 1. Dezember 2026")?.adresse).toBe("kanzlei@stb.example");
    expect(findeUrsprungsabsender("Von: HV Müller [mailto:post@hv-mueller.example]\nGesendet: heute")?.adresse).toBe("post@hv-mueller.example");
    expect(leseAdresse("ohne adresse")).toBeNull();
  });

  it("nimmt ein bloßes „Von:“ im Fließtext nicht als Weiterleitung", () => {
    expect(findeUrsprungsabsender("Die Liste ist\nVon: chef@firma.example freigegeben worden.\nViele Grüße")).toBeNull();
    expect(findeUrsprungsabsender(null)).toBeNull();
  });

  it("liest den ursprünglichen Absender nur bei vertrauenswürdigen Weiterleitern", () => {
    const text = "Von: Bank <kredit@testbank-nord.example>\nGesendet: heute\nBetreff: Auszug";
    expect(bestimmeAbsender({ von: "carl@firma.example", vonName: "Carl", vertrauterWeiterleiter: true, angehaengt: null, mailtext: text })).toEqual({ von: "kredit@testbank-nord.example", vonName: "Bank", weitergeleitetVon: "carl@firma.example" });
    // Ein Fremder kann sich nicht durch einen erfundenen Weiterleitungskopf als bekannte Bank ausgeben
    expect(bestimmeAbsender({ von: "fremd@boese.example", vonName: null, vertrauterWeiterleiter: false, angehaengt: null, mailtext: text })).toEqual({ von: "fremd@boese.example", vonName: null, weitergeleitetVon: null });
    // Angehängte Original-Mail geht dem Text vor
    expect(bestimmeAbsender({ von: "carl@firma.example", vonName: null, vertrauterWeiterleiter: true, angehaengt: { adresse: "post@hv-mueller.example", name: null }, mailtext: text }).von).toBe("post@hv-mueller.example");
    expect(bestimmeAbsender({ von: "carl@firma.example", vonName: "Carl", vertrauterWeiterleiter: true, angehaengt: null, mailtext: "Anbei die Liste." })).toEqual({ von: "carl@firma.example", vonName: "Carl", weitergeleitetVon: null });
  });
});

describe("Webhook des Mail-Dienstes", () => {
  const schluessel = "test-signaturschluessel-0123456789abcdef";
  const jetzt = 1_800_000_000;
  const gut = { timestamp: String(jetzt - 30), token: "a".repeat(50), signature: mailgunSignatur(schluessel, String(jetzt - 30), "a".repeat(50)) };

  it("nimmt nur richtig signierte, frische Zustellungen an", () => {
    expect(pruefeMailgunSignatur(gut, schluessel, jetzt)).toBe("ok");
    expect(pruefeMailgunSignatur({ ...gut, signature: gut.signature.toUpperCase() }, schluessel, jetzt)).toBe("ok");
    expect(pruefeMailgunSignatur({ ...gut, signature: "0".repeat(64) }, schluessel, jetzt)).toBe("signatur");
    expect(pruefeMailgunSignatur({ ...gut, token: "b".repeat(50) }, schluessel, jetzt)).toBe("signatur");
    expect(pruefeMailgunSignatur(gut, "anderer-schluessel", jetzt)).toBe("signatur");
    expect(pruefeMailgunSignatur({ ...gut, signature: null }, schluessel, jetzt)).toBe("fehlt");
    expect(pruefeMailgunSignatur(gut, "", jetzt)).toBe("fehlt");
    expect(pruefeMailgunSignatur(gut, schluessel, jetzt + 3600)).toBe("zeit");
  });

  it("nimmt dasselbe Token nur einmal an", () => {
    const s = new TokenSpeicher(60);
    expect(s.verbrauche("t1", jetzt)).toBe(true);
    expect(s.verbrauche("t1", jetzt + 10)).toBe(false);
    expect(s.verbrauche("t1", jetzt + 120)).toBe(true);
  });

  it("liest die Größenbegrenzung aus MAX_MAIL_MB", () => {
    expect(maxMailMb({})).toBe(40);
    expect(maxMailMb({ MAX_MAIL_MB: "25" })).toBe(25);
    expect(maxMailMb({ MAX_MAIL_MB: "0" })).toBe(40);
    expect(maxMailMb({ MAX_MAIL_MB: "abc" })).toBe(40);
  });
});

describe("Tagesbericht", () => {
  it("rechnet Tagesgrenzen in Europe/Berlin, auch bei Sommerzeit und Zeitumstellung", () => {
    expect(berlinMitternacht("2026-12-10").toISOString()).toBe("2026-12-09T23:00:00.000Z");
    expect(berlinMitternacht("2026-07-01").toISOString()).toBe("2026-06-30T22:00:00.000Z");
    const umstellung = tagesGrenzen("2026-10-25");
    expect((umstellung.bis.getTime() - umstellung.von.getTime()) / 3_600_000).toBe(25);
    expect(berlinZeit(new Date("2026-12-10T17:05:00Z"))).toEqual({ tag: "2026-12-10", uhrzeit: "18:05" });
  });

  it("ist einmal je Tag ab der eingestellten Uhrzeit fällig", () => {
    const um = (zeit: string) => new Date(`2026-12-10T${zeit}:00+01:00`);
    expect(berichtFaellig({ jetzt: um("17:59"), uhrzeit: "18:00", gesendet: null })).toBeNull();
    expect(berichtFaellig({ jetzt: um("18:00"), uhrzeit: "18:00", gesendet: "2026-12-09" })).toBe("2026-12-10");
    expect(berichtFaellig({ jetzt: um("19:30"), uhrzeit: "18:00", gesendet: "2026-12-10" })).toBeNull();
    expect(berichtFaellig({ jetzt: um("18:30"), uhrzeit: "kaputt", gesendet: null })).toBe("2026-12-10");
    expect(istUhrzeit("07:30")).toBe(true);
    expect(istUhrzeit("24:00")).toBe(false);
  });

  it("schreibt den Mailtext nur aus Anzahlen und Listen (Dateinamen bleiben Text)", () => {
    const t = texte("de").tagesbericht;
    const m = tagesberichtMail(
      { tag: "2026-12-10", mails: 3, quarantaene: 1, automatisch: [{ datei: "buchungen.csv", art: "Kreditbuchungen", objekt: null, ergebnis: "2 neu" }], wartet: [{ datei: "liste\r\nBcc: boese@x.example", art: "Mieterliste", objekt: "Am Lindengarten 12", ergebnis: "Konflikt mit dem Bestand" }], abgelehnt: [] },
      { mandant: "Demo GmbH", tagText: "10.12.2026", adresse: "https://app.example.de/tagesbericht?tag=2026-12-10" },
      t,
    );
    expect(m.betreff).toBe("Tagesbericht Datenimport Demo GmbH, 10.12.2026");
    expect(m.text).toContain("Automatisch übernommen: 1");
    expect(m.text).toContain("- buchungen.csv (Kreditbuchungen): 2 neu");
    expect(m.text).toContain("- liste Bcc: boese@x.example (Mieterliste, Am Lindengarten 12): Konflikt mit dem Bestand");
    expect(m.text).toContain("- nichts");
    expect(m.text).toContain("https://app.example.de/tagesbericht?tag=2026-12-10");
  });
});
