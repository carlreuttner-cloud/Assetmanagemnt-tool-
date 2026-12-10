/**
 * Team-Postfach gegen eine echte Datenbank und den Test-IMAP-Server (ohne KI-Schlüssel): Der Tagesabgleich liest
 * nur, übernimmt sichere Anhänge bekannter Absender mit der Quelle „Team-Postfach“, überspringt Papierkorb und
 * Mails ohne Anhang, nimmt nichts doppelt, läuft nie zweimal gleichzeitig und hält das Postfach an, sobald sich
 * der Gelesen-Status einer Mail ändert. Läuft nur mit DATABASE_URL.
 */
import { rm, stat } from "node:fs/promises";
import MailComposer from "nodemailer/lib/mail-composer";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { BEISPIEL_IBAN, EINSPIEL_BEISPIELE } from "../prisma/testdaten/einspiel-beispiele";
import { starteImapTestserver, type ImapTestserver } from "./hilfen/imap-testserver";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));

const mitDb = !!process.env.DATABASE_URL;

describe.skipIf(!mitDb)("Team-Postfach (Datenbank, Test-IMAP-Server)", async () => {
  delete process.env.ANTHROPIC_API_KEY;
  process.env.ZUGANGSDATEN_SCHLUESSEL = "c".repeat(64);
  const { basisDb } = await import("@/lib/db/client");
  const { pfadAufDisk, speichere } = await import("@/lib/dateispeicher");
  const { verschluessle } = await import("@/lib/geheimnis");
  const { faelligeAbgleiche, gleichePostfachAb, loescheAlteEinspieldateien } = await import("@/lib/daten/team-postfach");
  const { verarbeiteMail } = await import("@/lib/daten/mail-eingang");

  const kennung = `test-teampostfach-${Date.now()}`;
  const ids = {} as Record<"mandant" | "gesellschaft" | "kredit" | "postfach", string>;
  let server: ImapTestserver;
  let nr = 0;
  const csv = (EINSPIEL_BEISPIELE.find((b) => b.art === "KREDITBUCHUNGEN")!.inhalt as { text: string }).text;
  const mail = (e: { von?: string; betreff?: string; id?: string; anhang?: string | null; name?: string }) =>
    new MailComposer({
      from: e.von ?? "service@testbank-nord.example",
      to: "team@firma.example",
      subject: e.betreff ?? "Buchungen",
      text: "Anbei die Unterlagen.",
      messageId: e.id ?? `<${kennung}-${++nr}@test.local>`,
      attachments: e.anhang === null ? [] : [{ filename: e.name ?? "buchungen.csv", content: e.anhang ?? csv }],
    })
      .compile()
      .build();
  const postfach = () => basisDb.teamPostfach.findUniqueOrThrow({ where: { id: ids.postfach } });
  const laeufe = () => basisDb.postfachLauf.findMany({ where: { teamPostfachId: ids.postfach }, orderBy: { begonnenAm: "asc" } });
  const mails = () => basisDb.eingangMail.findMany({ where: { mandantId: ids.mandant }, orderBy: { empfangenAm: "asc" } });
  const buchungen = () => basisDb.kreditbuchung.count({ where: { kreditId: ids.kredit } });
  const gelesenStand = () => server.ordner.flatMap((o) => o.mails.map((m) => `${o.pfad}:${m.uid}:${m.gelesen}`));

  beforeAll(async () => {
    server = await starteImapTestserver({ benutzer: "team", passwort: "geheim-4711" }, [
      { pfad: "INBOX", mails: [] },
      { pfad: "INBOX/Banken", mails: [] },
      { pfad: "Trash", kennzeichen: "\\Trash", mails: [] },
      { pfad: "Gesendet", mails: [] },
      { pfad: "Privat", mails: [] },
    ]);
    const mandantId = (ids.mandant = (await basisDb.mandant.create({ data: { name: "Test Team-Postfach", slug: kennung } })).id);
    ids.gesellschaft = (await basisDb.gesellschaft.create({ data: { mandantId, name: "CR Lindenquartier GmbH & Co. KG" } })).id;
    ids.kredit = (await basisDb.kredit.create({ data: { mandantId, gesellschaftId: ids.gesellschaft, bezeichnung: "Darlehen Nordbank", bank: "Nordbank Hamburg AG (Demo)", iban: BEISPIEL_IBAN, ursprungsbetrag: "6000000", zinsArt: "FEST", sollzins: "3.45", tilgungsart: "ANNUITAET" } as never })).id;
    await basisDb.mailPostfach.create({ data: { mandantId, kennung } });
    await basisDb.mailAbsender.create({ data: { mandantId, adresse: "@testbank-nord.example", name: "Testbank Nord", absenderArt: "BANK" } });
    ids.postfach = (
      await basisDb.teamPostfach.create({
        data: { mandantId, anbieter: "IMAP", adresse: "team@firma.example", ordnerAusnahmen: ["Privat"], zugang: verschluessle({ anbieter: "IMAP", daten: { host: "127.0.0.1", port: server.port, tls: false, benutzer: "team", passwort: "geheim-4711" } }) },
      })
    ).id;
  });

  afterAll(async () => {
    await server.stoppe();
    await basisDb.mandant.deleteMany({ where: { slug: kennung } });
    if (ids.mandant) await rm(pfadAufDisk(ids.mandant), { recursive: true, force: true });
  });

  it("Zugangsdaten stehen nur verschlüsselt in der Datenbank; Standard ist „Automatisch übernehmen, wenn sicher“ um 06:00 Uhr", async () => {
    const p = await postfach();
    expect(p.zugang).not.toContain("geheim-4711");
    expect(p.zugang.startsWith("v1.")).toBe(true);
    expect(p.modus).toBe("AUTOMATISCH");
    expect(p.uhrzeit).toBe("06:00");
  });

  it("erster Lauf: sicherer Anhang eines bekannten Absenders wird übernommen (Quelle Team-Postfach, Ordner, Eingangszeit); Papierkorb, ausgenommene Ordner und Mails ohne Anhang bleiben außen vor", async () => {
    const eingang = new Date(Date.now() - 3 * 60 * 60 * 1000);
    server.lege("INBOX/Banken", await mail({ betreff: "Kontoumsätze Darlehen", id: `<${kennung}-bank@test.local>` }), { eingegangenAm: eingang });
    server.lege("INBOX", await mail({ von: "kollegin@firma.example", betreff: "Mittagessen?", anhang: null }), { gelesen: true });
    server.lege("Trash", await mail({ betreff: "gelöscht" }));
    server.lege("Privat", await mail({ betreff: "privat" }));
    server.lege("Gesendet", await mail({ betreff: "gesendet" }));
    const vorher = gelesenStand();

    const r = await gleichePostfachAb(ids.postfach, "HAND");
    expect(r).toMatchObject({ status: "ERFOLG", neu: 1, automatisch: 1 });
    expect(gelesenStand()).toEqual(vorher);
    expect(await buchungen()).toBeGreaterThan(0);

    const m = await mails();
    expect(m.length).toBe(1);
    expect(m[0]).toMatchObject({ von: "service@testbank-nord.example", betreff: "Kontoumsätze Darlehen", ordner: "INBOX/Banken", teamPostfachId: ids.postfach, ergebnis: "AUFGENOMMEN" });
    expect(Math.abs(m[0].eingegangenAm!.getTime() - eingang.getTime())).toBeLessThan(2000);
    const vorgang = await basisDb.importvorgang.findFirstOrThrow({ where: { mandantId: ids.mandant } });
    expect(vorgang).toMatchObject({ quelle: "TEAM_POSTFACH", automatisch: true, status: "UEBERNOMMEN", benutzerId: null });
    const e = await basisDb.eingang.findFirstOrThrow({ where: { mandantId: ids.mandant } });
    expect(e.quelle).toBe("TEAM_POSTFACH");

    const [lauf] = await laeufe();
    expect(lauf).toMatchObject({ status: "ERFOLG", ausloeser: "HAND", ordner: 2, mails: 2, neu: 1, automatisch: 1, fehler: null });
    const p = await postfach();
    expect(p.laeuftSeit).toBeNull();
    expect(p.letzterErfolg).not.toBeNull();

    // Auf der Leitung: nichts Schreibendes, Papierkorb/Gesendet/Privat nie geöffnet
    expect(server.befehle.filter((b) => /STORE|^SELECT\b|EXPUNGE|BODY\[/.test(b))).toEqual([]);
    expect(server.befehle.filter((b) => b.startsWith("EXAMINE ")).sort()).toEqual(["EXAMINE INBOX", "EXAMINE INBOX/BANKEN"]);
  });

  it("zweiter Lauf: dieselbe Mail wird nicht noch einmal geladen und nichts doppelt gebucht", async () => {
    const zahl = await buchungen();
    const abrufe = server.befehle.filter((b) => b.includes("BODY.PEEK[]")).length;
    const r = await gleichePostfachAb(ids.postfach);
    expect(r).toMatchObject({ status: "ERFOLG", neu: 0, automatisch: 0 });
    expect(await buchungen()).toBe(zahl);
    expect((await mails()).length).toBe(1);
    // Die Mail mit Anhang ist bekannt (Message-ID) und wird gar nicht erst abgerufen
    expect(server.befehle.filter((b) => b.includes("BODY.PEEK[]")).length).toBe(abrufe);
  });

  it("derselbe Anhang in einer anderen Mail (interne Weiterleitung) wird an der Prüfsumme erkannt", async () => {
    const zahl = await buchungen();
    server.lege("INBOX", await mail({ betreff: "WG: Kontoumsätze Darlehen" }));
    const r = await gleichePostfachAb(ids.postfach);
    expect(r.status).toBe("ERFOLG");
    expect(r.automatisch).toBe(0);
    expect(await buchungen()).toBe(zahl);
    expect(await basisDb.eingang.count({ where: { mandantId: ids.mandant } })).toBe(1);
    expect((await mails()).at(-1)!.hinweis).toContain("doppelt");
  });

  it("eine Mail, die schon über die Import-Adresse kam, wird im Postfach nicht noch einmal verarbeitet", async () => {
    const roh = await mail({ betreff: "Zweite Lieferung", id: `<${kennung}-beides@test.local>`, anhang: csv.replace(/\n[^\n]+$/, ""), name: "buchungen-2.csv" });
    const direkt = await verarbeiteMail(roh, { an: [`${kennung}@eingang.localhost`] });
    expect("mailId" in direkt).toBe(true);
    const anzahl = (await mails()).length;
    server.lege("INBOX", roh);
    await gleichePostfachAb(ids.postfach);
    expect((await mails()).length).toBe(anzahl);
  });

  it("fremder Absender: Anhang bleibt in Quarantäne und wird nie automatisch übernommen", async () => {
    const zahl = await buchungen();
    server.lege("INBOX", await mail({ von: "wer@fremd.example", betreff: "Bitte öffnen", anhang: "Datum;Betrag\n01.12.2026;1,00\n", name: "fremd.csv" }));
    const r = await gleichePostfachAb(ids.postfach);
    expect(r).toMatchObject({ status: "ERFOLG", automatisch: 0 });
    expect((await mails()).at(-1)).toMatchObject({ von: "wer@fremd.example", ergebnis: "QUARANTAENE" });
    expect(await buchungen()).toBe(zahl);
  });

  it("nie zwei Läufe gleichzeitig: ein gesperrtes Postfach startet nicht", async () => {
    await basisDb.teamPostfach.update({ where: { id: ids.postfach }, data: { laeuftSeit: new Date() } });
    const anzahl = (await laeufe()).length;
    expect((await gleichePostfachAb(ids.postfach)).status).toBe("GESPERRT");
    expect((await laeufe()).length).toBe(anzahl);
    // Eine hängen gebliebene Sperre (älter als drei Stunden) wird übernommen
    await basisDb.teamPostfach.update({ where: { id: ids.postfach }, data: { laeuftSeit: new Date(Date.now() - 4 * 60 * 60 * 1000) } });
    expect((await gleichePostfachAb(ids.postfach)).status).toBe("ERFOLG");
    const [a, b] = await Promise.all([gleichePostfachAb(ids.postfach), gleichePostfachAb(ids.postfach)]);
    expect([a.status, b.status].sort()).toEqual(["ERFOLG", "GESPERRT"]);
  });

  it("Zeitplan: je Tag ein geplanter Lauf; „Jetzt abgleichen“ wird genau einmal abgeholt", async () => {
    const eigene = async (jetzt: Date) => (await faelligeAbgleiche(jetzt)).filter((a) => a.postfachId === ids.postfach);
    await basisDb.teamPostfach.update({ where: { id: ids.postfach }, data: { geplantAm: null, angefordertAm: null } });
    expect(await eigene(new Date("2026-12-10T04:00:00Z"))).toEqual([]);
    expect(await eigene(new Date("2026-12-10T05:30:00Z"))).toEqual([{ postfachId: ids.postfach, ausloeser: "ZEITPLAN" }]);
    expect(await eigene(new Date("2026-12-10T05:31:00Z"))).toEqual([]);
    expect(await eigene(new Date("2026-12-11T05:30:00Z"))).toEqual([{ postfachId: ids.postfach, ausloeser: "ZEITPLAN" }]);
    await basisDb.teamPostfach.update({ where: { id: ids.postfach }, data: { angefordertAm: new Date() } });
    expect(await eigene(new Date("2026-12-11T09:00:00Z"))).toEqual([{ postfachId: ids.postfach, ausloeser: "HAND" }]);
    expect(await eigene(new Date("2026-12-11T09:01:00Z"))).toEqual([]);
  });

  it("Server nicht erreichbar: Lauf endet als Fehler ohne Zugangsdaten im Protokoll, das Postfach bleibt aktiv", async () => {
    const p = await postfach();
    await basisDb.teamPostfach.update({ where: { id: ids.postfach }, data: { zugang: verschluessle({ anbieter: "IMAP", daten: { host: "127.0.0.1", port: 1, tls: false, benutzer: "team", passwort: "geheim-4711" } }) } });
    const r = await gleichePostfachAb(ids.postfach);
    expect(r.status).toBe("FEHLER");
    const lauf = (await laeufe()).at(-1)!;
    expect(lauf.status).toBe("FEHLER");
    expect(lauf.fehler).toMatch(/^verbindung/);
    expect(lauf.fehler).not.toContain("geheim");
    const danach = await postfach();
    expect(danach.aktiv).toBe(true);
    expect(danach.laeuftSeit).toBeNull();
    expect(danach.letzterErfolg!.getTime()).toBe(p.letzterErfolg!.getTime());
    await basisDb.teamPostfach.update({ where: { id: ids.postfach }, data: { zugang: p.zugang } });
  });

  it("ändert sich der Gelesen-Status beim Abruf, gilt der Lauf als fehlerhaft und das Postfach wird angehalten", async () => {
    const zahl = await buchungen();
    server.markiertBeimLesen = true;
    server.lege("INBOX", await mail({ betreff: "Neue Buchungen", anhang: `${csv}\n`, name: "buchungen-neu.csv" }));
    const r = await gleichePostfachAb(ids.postfach);
    server.markiertBeimLesen = false;
    expect(r.status).toBe("STATUS_VERAENDERT");
    const lauf = (await laeufe()).at(-1)!;
    expect(lauf).toMatchObject({ status: "STATUS_VERAENDERT", fehler: "gelesenStatus" });
    const p = await postfach();
    expect(p).toMatchObject({ aktiv: false, pausiertGrund: "gelesenStatus", laeuftSeit: null });
    // Die betroffene Mail wurde nicht verarbeitet, und ein angehaltenes Postfach ist nicht mehr fällig
    expect(await buchungen()).toBe(zahl);
    expect((await faelligeAbgleiche(new Date("2027-01-05T08:00:00Z"))).filter((a) => a.postfachId === ids.postfach)).toEqual([]);
  });

  it("Löschkonzept: nicht übernommene Einspieldateien werden nach 90 Tagen samt Vorschlag gelöscht, übernommene bleiben", async () => {
    const alt = new Date(Date.now() - 91 * 24 * 60 * 60 * 1000);
    const pfad = await speichere(ids.mandant, "eingang", "csv", Buffer.from("a;b\n1;2\n"));
    const offen = await basisDb.eingang.create({ data: { mandantId: ids.mandant, quelle: "TEAM_POSTFACH", status: "UNSICHER", dateiname: "alt.csv", mimeType: "text/csv", groesseBytes: 8, speicherPfad: pfad, pruefsumme: `alt-${kennung}`, erstelltAm: alt } as never });
    const sitzung = await basisDb.einspielsitzung.create({ data: { mandantId: ids.mandant, quelle: "TEAM_POSTFACH", erstelltAm: alt } as never });
    await basisDb.einspielnachricht.create({ data: { mandantId: ids.mandant, sitzungId: sitzung.id, rolle: "KI", status: "OFFEN", eingangId: offen.id, dateiname: "alt.csv", erstelltAm: alt } as never });
    const uebernommen = await basisDb.eingang.findFirstOrThrow({ where: { mandantId: ids.mandant, status: "UEBERNOMMEN" } });
    await basisDb.eingang.update({ where: { id: uebernommen.id }, data: { erstelltAm: alt } });
    const jung = await basisDb.eingang.findFirstOrThrow({ where: { mandantId: ids.mandant, status: "QUARANTAENE" } });

    const r = await loescheAlteEinspieldateien();
    expect(r.dateien).toBeGreaterThanOrEqual(1);
    expect(await basisDb.eingang.findUnique({ where: { id: offen.id } })).toBeNull();
    expect(await basisDb.einspielnachricht.count({ where: { sitzungId: sitzung.id } })).toBe(0);
    await expect(stat(pfadAufDisk(pfad))).rejects.toThrow();
    expect(await basisDb.eingang.findUnique({ where: { id: uebernommen.id } })).not.toBeNull();
    expect(await basisDb.eingang.findUnique({ where: { id: jung.id } })).not.toBeNull();
  });
});
