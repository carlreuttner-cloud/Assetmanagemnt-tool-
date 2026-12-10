/**
 * Team-Postfach, nur lesen: Ordnerauswahl, Zeitplan, Verschlüsselung der Zugangsdaten und vor allem die
 * doppelte Sicherung des Gelesen-Status (kein schreibender Befehl im Code, Prüfung jedes IMAP-Befehls,
 * Abruf gegen einen Test-IMAP-Server, Microsoft und Google nur mit GET).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import MailComposer from "nodemailer/lib/mail-composer";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { entschluessle, geheimnisEingerichtet, GeheimnisFehler, verschluessle } from "@/lib/geheimnis";
import { oeffneGoogle } from "@/lib/team-postfach/google";
import { holeZugriffstoken, lies } from "@/lib/team-postfach/http";
import { ERLAUBTE_BEFEHLE, oeffneImap, pruefeBefehl } from "@/lib/team-postfach/imap";
import { oeffneMicrosoft } from "@/lib/team-postfach/microsoft";
import { istAusgenommen, ordnerArtAusName, ordnerAusnahmenAus } from "@/lib/team-postfach/ordner";
import { abgleichFaellig, leseAb } from "@/lib/team-postfach/plan";
import { PostfachFehler } from "@/lib/team-postfach/typen";
import { starteImapTestserver, type ImapTestserver } from "./hilfen/imap-testserver";

vi.mock("server-only", () => ({}));

const ORDNER = join(__dirname, "..", "src", "lib", "team-postfach");

describe("Ordner", () => {
  it("erkennt Papierkorb, Spam, Entwürfe und Gesendet an deutschen und englischen Namen", () => {
    expect(ordnerArtAusName("Gelöschte Elemente")).toBe("papierkorb");
    expect(ordnerArtAusName("INBOX/Trash")).toBe("papierkorb");
    expect(ordnerArtAusName("Junk-E-Mail")).toBe("spam");
    expect(ordnerArtAusName("Entwürfe")).toBe("entwuerfe");
    expect(ordnerArtAusName("Sent Items")).toBe("gesendet");
    expect(ordnerArtAusName("Hausverwaltungen")).toBeNull();
    expect(ordnerArtAusName("Posteingang")).toBeNull();
  });
  it("überspringt feste Ordner immer und weitere nach Einstellung (auch Unterordner)", () => {
    expect(istAusgenommen({ name: "Papierkorb", art: "papierkorb" }, [])).toBe(true);
    expect(istAusgenommen({ name: "Posteingang", art: null }, [])).toBe(false);
    expect(istAusgenommen({ name: "Privat/Urlaub", art: null }, ["privat"])).toBe(true);
    expect(istAusgenommen({ name: "Posteingang/Newsletter", art: null }, ["Newsletter"])).toBe(true);
    expect(istAusgenommen({ name: "Posteingang/Banken", art: null }, ["Newsletter"])).toBe(false);
    expect(ordnerAusnahmenAus("Privat\n Newsletter ;Privat")).toEqual(["Privat", "Newsletter"]);
  });
});

describe("Zeitplan", () => {
  const um = (iso: string) => new Date(iso);
  it("ein Lauf je Tag ab der eingestellten Uhrzeit (Europe/Berlin)", () => {
    // 05:30 UTC im Dezember = 06:30 in Deutschland
    expect(abgleichFaellig({ jetzt: um("2026-12-10T04:30:00Z"), uhrzeit: "06:00", geplantAm: null, aktiv: true })).toBeNull();
    expect(abgleichFaellig({ jetzt: um("2026-12-10T05:30:00Z"), uhrzeit: "06:00", geplantAm: null, aktiv: true })).toBe("2026-12-10");
    expect(abgleichFaellig({ jetzt: um("2026-12-10T15:00:00Z"), uhrzeit: "06:00", geplantAm: "2026-12-10", aktiv: true })).toBeNull();
    expect(abgleichFaellig({ jetzt: um("2026-12-11T05:30:00Z"), uhrzeit: "06:00", geplantAm: "2026-12-10", aktiv: true })).toBe("2026-12-11");
  });
  it("Sommerzeit zählt mit, angehaltene Postfächer laufen nicht", () => {
    // 04:30 UTC im Juli = 06:30 in Deutschland
    expect(abgleichFaellig({ jetzt: um("2026-07-10T04:30:00Z"), uhrzeit: "06:00", geplantAm: null, aktiv: true })).toBe("2026-07-10");
    expect(abgleichFaellig({ jetzt: um("2026-07-10T04:30:00Z"), uhrzeit: "06:00", geplantAm: null, aktiv: false })).toBeNull();
  });
  it("gelesen wird seit dem letzten erfolgreichen Lauf mit einem Tag Überlappung, beim ersten Lauf sieben Tage zurück", () => {
    const jetzt = um("2026-12-10T06:00:00Z");
    expect(leseAb({ jetzt, letzterErfolg: um("2026-12-09T06:00:00Z") }).toISOString()).toBe("2026-12-08T06:00:00.000Z");
    expect(leseAb({ jetzt, letzterErfolg: null }).toISOString()).toBe("2026-12-03T06:00:00.000Z");
  });
});

describe("Zugangsdaten", () => {
  const env = { ZUGANGSDATEN_SCHLUESSEL: "a".repeat(64) };
  it("werden mit AES-256-GCM verschlüsselt; der Text enthält das Passwort nicht und ist jedes Mal anders", () => {
    const geheim = { anbieter: "IMAP", daten: { passwort: "sehr-geheim-4711" } };
    const a = verschluessle(geheim, env);
    const b = verschluessle(geheim, env);
    expect(a).not.toContain("sehr-geheim");
    expect(Buffer.from(a.split(".")[3], "base64url").toString("latin1")).not.toContain("sehr-geheim");
    expect(a).not.toBe(b);
    expect(entschluessle(a, env)).toEqual(geheim);
  });
  it("ohne oder mit falschem Schlüssel geht nichts; veränderte Daten werden erkannt", () => {
    expect(geheimnisEingerichtet({})).toBe(false);
    expect(geheimnisEingerichtet({ ZUGANGSDATEN_SCHLUESSEL: "zu-kurz" })).toBe(false);
    expect(geheimnisEingerichtet(env)).toBe(true);
    expect(() => verschluessle({ a: 1 }, {})).toThrow(GeheimnisFehler);
    const a = verschluessle({ a: 1 }, env);
    expect(() => entschluessle(a, { ZUGANGSDATEN_SCHLUESSEL: "b".repeat(64) })).toThrow(GeheimnisFehler);
    const teile = a.split(".");
    teile[3] = Buffer.from("verändert").toString("base64url");
    expect(() => entschluessle(teile.join("."), env)).toThrow(GeheimnisFehler);
    // Fehlertext ohne Inhalt
    try {
      entschluessle(a, { ZUGANGSDATEN_SCHLUESSEL: "b".repeat(64) });
    } catch (e) {
      expect((e as Error).message).toBe("Zugangsdaten: unlesbar");
    }
  });
});

describe("Sicherung 1: im Code gibt es nichts, das ein Postfach verändert", () => {
  const dateien = readdirSync(ORDNER).filter((d) => d.endsWith(".ts"));
  const quelle = (d: string) => readFileSync(join(ORDNER, d), "utf8");
  it("kein schreibender IMAP-Befehl, kein SELECT, kein PATCH, kein modify, keine Schreibfunktion der Bibliothek", () => {
    expect(dateien.length).toBeGreaterThanOrEqual(8);
    const verboten = [/\bSTORE\b/, /\bSELECT\b/, /\bPATCH\b/, /modify/i, /\bEXPUNGE\b/, /\bAPPEND\b/, /\bCOPY\b/, /\bMOVE\b/, /\bDELETE\b/, /\bPUT\b/, /messageFlags/, /messageDelete/, /messageMove/, /messageCopy/, /setFlagColor/, /\.append\(/, /mailboxDelete|mailboxCreate|mailboxRename/, /getMailboxLock/, /batchModify|\/trash|\/send\b|sendMail/i];
    for (const d of dateien) for (const muster of verboten) expect(muster.test(quelle(d)), `${d} enthält ${muster}`).toBe(false);
  });
  it("Ordner werden nur mit readOnly geöffnet", () => {
    const imap = quelle("imap.ts");
    const aufrufe = [...imap.matchAll(/mailboxOpen\(([^)]*)\)/g)];
    expect(aufrufe.length).toBe(1);
    expect(aufrufe[0][1]).toContain("readOnly: true");
  });
  it("ins Netz geht es nur über http.ts: GET zum Lesen, POST nur zum Anmelden", () => {
    for (const d of dateien.filter((x) => x !== "http.ts")) {
      expect(/(?<![.\w])fetch\(/.test(quelle(d)), `${d} ruft fetch direkt`).toBe(false);
      expect(/method:/.test(quelle(d)), `${d} setzt eine Methode`).toBe(false);
    }
    const methoden = [...quelle("http.ts").matchAll(/method:\s*"(\w+)"/g)].map((m) => m[1]);
    expect(methoden.sort()).toEqual(["GET", "POST"]);
  });
  it("die Liste der erlaubten IMAP-Befehle enthält nur lesende", () => {
    expect([...ERLAUBTE_BEFEHLE].sort()).toEqual(["AUTHENTICATE", "CAPABILITY", "COMPRESS", "ENABLE", "EXAMINE", "FETCH", "ID", "LIST", "LOGIN", "LOGOUT", "LSUB", "NAMESPACE", "NOOP", "SEARCH", "STARTTLS", "STATUS", "UID FETCH", "UID SEARCH"]);
  });
});

describe("Sicherung 2: jeder IMAP-Befehl wird vor dem Senden geprüft", () => {
  it.each(["STORE", "UID STORE", "SELECT", "COPY", "UID COPY", "MOVE", "UID MOVE", "EXPUNGE", "UID EXPUNGE", "APPEND", "DELETE", "CREATE", "RENAME", "CLOSE", "SUBSCRIBE", "SETFLAGS"])("%s wird abgelehnt", (befehl) => {
    expect(() => pruefeBefehl(befehl, [])).toThrow(PostfachFehler);
  });
  it("Abrufen ist erlaubt, solange es den Gelesen-Status nicht berührt", () => {
    expect(() => pruefeBefehl("EXAMINE", [{ type: "ATOM", value: "INBOX" }])).not.toThrow();
    expect(() => pruefeBefehl("UID FETCH", [{ type: "SEQUENCE", value: "1" }, [{ type: "ATOM", value: "UID" }, { type: "ATOM", value: "FLAGS" }, { type: "ATOM", value: "BODY.PEEK", section: [] }]])).not.toThrow();
    expect(() => pruefeBefehl("UID FETCH", [{ type: "SEQUENCE", value: "1" }, [{ type: "ATOM", value: "BODYSTRUCTURE" }, { type: "ATOM", value: "ENVELOPE" }]])).not.toThrow();
  });
  it("BODY[…] ohne PEEK, RFC822 und RFC822.TEXT würden als gelesen markieren und werden abgelehnt", () => {
    expect(() => pruefeBefehl("UID FETCH", [{ type: "SEQUENCE", value: "1" }, [{ type: "ATOM", value: "BODY", section: [] }]])).toThrow(/Gelesen-Status/);
    expect(() => pruefeBefehl("FETCH", [{ type: "SEQUENCE", value: "1" }, [{ type: "ATOM", value: "RFC822" }]])).toThrow(PostfachFehler);
    expect(() => pruefeBefehl("FETCH", [{ type: "SEQUENCE", value: "1" }, { type: "ATOM", value: "rfc822.text" }])).toThrow(PostfachFehler);
    expect(() => pruefeBefehl("UID FETCH", ["1", "BODY[TEXT]"])).toThrow(PostfachFehler);
    expect(() => pruefeBefehl("UID FETCH", [{ type: "ATOM", value: "BINARY", section: [{ type: "ATOM", value: "1" }] }])).toThrow(PostfachFehler);
  });
});

describe("IMAP gegen den Test-Server", () => {
  let server: ImapTestserver;
  const zugang = () => ({ host: "127.0.0.1", port: server.port, tls: false, benutzer: "team", passwort: "geheim-4711" });
  const mail = (e: { betreff: string; id: string; anhang?: boolean }) =>
    new MailComposer({ from: "hv@hausverwaltung.example", to: "team@firma.example", subject: e.betreff, text: "Anbei.", messageId: e.id, attachments: e.anhang ? [{ filename: "liste.csv", content: "a;b\n1;2" }] : [] }).compile().build();

  beforeAll(async () => {
    server = await starteImapTestserver({ benutzer: "team", passwort: "geheim-4711" }, [
      { pfad: "INBOX", mails: [] },
      { pfad: "INBOX/Hausverwaltungen", mails: [] },
      { pfad: "Trash", kennzeichen: "\\Trash", mails: [] },
      { pfad: "Spam", mails: [] },
      { pfad: "Entwuerfe", mails: [] },
      { pfad: "Gesendet", mails: [] },
    ]);
    server.lege("INBOX", await mail({ betreff: "Mieterliste", id: "<a1@test>", anhang: true }));
    server.lege("INBOX", await mail({ betreff: "Rückfrage", id: "<a2@test>" }), { gelesen: true });
    server.lege("INBOX", await mail({ betreff: "Alt", id: "<a3@test>", anhang: true }), { eingegangenAm: new Date(Date.now() - 30 * 864e5) });
    server.lege("Trash", await mail({ betreff: "Gelöscht", id: "<a4@test>", anhang: true }));
  });
  afterAll(() => server.stoppe());

  it("liest Ordner, Köpfe und Rohmail; der Gelesen-Status bleibt, wie er war", async () => {
    const vorher = server.ordner.flatMap((o) => o.mails.map((m) => m.gelesen));
    const leser = await oeffneImap(zugang());
    const ordner = await leser.ordner();
    expect(Object.fromEntries(ordner.map((o) => [o.name, o.art]))).toEqual({ INBOX: null, "INBOX/Hausverwaltungen": null, Trash: "papierkorb", Spam: "spam", Entwuerfe: "entwuerfe", Gesendet: "gesendet" });
    const inbox = ordner.find((o) => o.name === "INBOX")!;
    const koepfe = await leser.liste(inbox, new Date(Date.now() - 2 * 864e5));
    expect(koepfe.map((k) => [k.nachrichtId, k.gelesen, k.hatAnhang])).toEqual([
      ["<a1@test>", false, true],
      ["<a2@test>", true, false],
    ]);
    const roh = await leser.rohmail(inbox, koepfe[0].id);
    expect(roh.equals(server.ordner[0].mails[0].roh)).toBe(true);
    expect((await leser.gelesen(inbox, [koepfe[0].id])).get(koepfe[0].id)).toBe(false);
    await leser.schliesse();
    expect(server.ordner.flatMap((o) => o.mails.map((m) => m.gelesen))).toEqual(vorher);
  });

  it("auf der Leitung: nur EXAMINE, BODY.PEEK[] und nie STORE, SELECT oder BODY[]", () => {
    const b = server.befehle;
    expect(b.some((x) => x.startsWith("EXAMINE "))).toBe(true);
    expect(b.some((x) => x.includes("BODY.PEEK[]"))).toBe(true);
    expect(b.filter((x) => /^(UID )?STORE\b|^SELECT\b|EXPUNGE|^APPEND\b|^(UID )?(COPY|MOVE)\b|^DELETE\b|^CLOSE\b/.test(x))).toEqual([]);
    expect(b.filter((x) => /BODY\[/.test(x))).toEqual([]);
    expect(b.filter((x) => /RFC822(?!\.SIZE)/.test(x))).toEqual([]);
    // Das Passwort wird nicht mitgeschrieben
    expect(b.join(" ")).not.toContain("GEHEIM-4711");
  });

  it("der Test-Server verhält sich echt: ein Abruf ohne PEEK würde als gelesen markieren (deshalb die Sicherung)", async () => {
    const { ImapFlow } = await import("imapflow");
    const roh = new ImapFlow({ host: "127.0.0.1", port: server.port, secure: false, doSTARTTLS: false, auth: { user: "team", pass: "geheim-4711" }, logger: false } as never);
    await roh.connect();
    await roh.mailboxOpen("INBOX/Hausverwaltungen");
    await roh.logout();
    expect(server.befehle.at(-2)).toBe("SELECT INBOX/HAUSVERWALTUNGEN");
  });

  it("falsches Passwort: Fehler „anmeldung“ ohne Zugangsdaten im Text", async () => {
    const fehler = await oeffneImap({ ...zugang(), passwort: "falsch-0815" }).catch((e) => e);
    expect(fehler).toBeInstanceOf(PostfachFehler);
    expect(fehler.grund).toBe("anmeldung");
    expect(String(fehler.message)).not.toContain("falsch-0815");
  });

  it("nicht erreichbarer Server: Fehler „verbindung“", async () => {
    const fehler = await oeffneImap({ ...zugang(), port: 1 }).catch((e) => e);
    expect(fehler).toBeInstanceOf(PostfachFehler);
    expect(fehler.grund).toBe("verbindung");
  });
});

describe("Microsoft 365 und Google: nur GET, Anmelden nur an den Anmelde-Adressen", () => {
  type Aufruf = { url: string; methode: string };
  const abrufMit = (antworten: (url: string) => unknown) => {
    const aufrufe: Aufruf[] = [];
    const abruf = (async (url: string | URL | Request, init?: RequestInit) => {
      aufrufe.push({ url: String(url), methode: init?.method ?? "GET" });
      const a = antworten(String(url));
      if (a instanceof Response) return a;
      return new Response(JSON.stringify(a), { status: 200, headers: { "Content-Type": "application/json" } });
    }) as typeof fetch;
    return { abruf, aufrufe };
  };

  it("Microsoft Graph: Ordner, Liste, Rohmail über $value, Status über isRead", async () => {
    const { abruf, aufrufe } = abrufMit((url) => {
      if (url.startsWith("https://login.microsoftonline.com/")) return { access_token: "t" };
      if (url.includes("/mailFolders/deleteditems")) return { id: "f-papierkorb" };
      if (/\/mailFolders\/(junkemail|drafts|sentitems|outbox|recoverableitemsdeletions)\?/.test(url)) return new Response("{}", { status: 404 });
      if (url.includes("/mailFolders?")) return { value: [{ id: "f-ein", displayName: "Posteingang", childFolderCount: 1 }, { id: "f-papierkorb", displayName: "Gelöschte Elemente" }] };
      if (url.includes("/childFolders")) return { value: [{ id: "f-hv", displayName: "Hausverwaltungen" }] };
      if (url.includes("/mailFolders/f-hv/messages")) return { value: [{ id: "m1", isRead: false, receivedDateTime: "2026-12-10T08:00:00Z", internetMessageId: "<m1@x>", hasAttachments: true }] };
      if (url.endsWith("/messages/m1/$value")) return new Response("ROHMAIL", { status: 200 });
      if (url.includes("/messages/m1?")) return { id: "m1", isRead: false };
      return new Response("{}", { status: 404 });
    });
    const leser = await oeffneMicrosoft({ verzeichnisId: "v", anwendungId: "a", geheimnis: "g" }, "team@firma.example", abruf);
    const ordner = await leser.ordner();
    expect(ordner.map((o) => [o.name, o.art])).toEqual([
      ["Posteingang", null],
      ["Posteingang/Hausverwaltungen", null],
      ["Gelöschte Elemente", "papierkorb"],
    ]);
    const hv = ordner[1];
    const koepfe = await leser.liste(hv, new Date("2026-12-09T00:00:00Z"));
    expect(koepfe).toEqual([{ id: "m1", gelesen: false, eingegangenAm: new Date("2026-12-10T08:00:00Z"), nachrichtId: "<m1@x>", groesse: null, hatAnhang: true }]);
    expect((await leser.rohmail(hv, "m1")).toString()).toBe("ROHMAIL");
    expect((await leser.gelesen(hv, ["m1"])).get("m1")).toBe(false);
    const post = aufrufe.filter((a) => a.methode !== "GET");
    expect(post).toEqual([{ url: "https://login.microsoftonline.com/v/oauth2/v2.0/token", methode: "POST" }]);
    expect(aufrufe.filter((a) => a.methode === "GET").every((a) => a.url.startsWith("https://graph.microsoft.com/v1.0/users/team%40firma.example/"))).toBe(true);
  });

  it("Gmail: Labels, Liste, Rohmail (format=raw), Status über UNREAD", async () => {
    const roh = Buffer.from("From: a@b\r\n\r\nText").toString("base64url");
    const { abruf, aufrufe } = abrufMit((url) => {
      if (url === "https://oauth2.googleapis.com/token") return { access_token: "t" };
      if (url.endsWith("/labels")) return { labels: [{ id: "INBOX", name: "INBOX", type: "system" }, { id: "TRASH", name: "TRASH", type: "system" }, { id: "UNREAD", name: "UNREAD", type: "system" }, { id: "Label_1", name: "Banken", type: "user" }] };
      if (url.includes("/messages?")) return { messages: [{ id: "g1" }] };
      if (url.includes("format=metadata")) return { id: "g1", labelIds: ["INBOX", "UNREAD"], internalDate: "1796896800000", sizeEstimate: 100, payload: { headers: [{ name: "Message-ID", value: "<g1@x>" }] } };
      if (url.includes("format=raw")) return { id: "g1", raw: roh };
      if (url.includes("format=minimal")) return { id: "g1", labelIds: ["INBOX", "UNREAD"] };
      return new Response("{}", { status: 404 });
    });
    const leser = await oeffneGoogle({ clientId: "c", clientGeheimnis: "g", erneuerungsToken: "r" }, abruf);
    const ordner = await leser.ordner();
    expect(ordner.map((o) => [o.name, o.art])).toEqual([
      ["INBOX", null],
      ["TRASH", "papierkorb"],
      ["Banken", null],
    ]);
    const koepfe = await leser.liste(ordner[0], new Date("2026-12-09T00:00:00Z"));
    expect(koepfe[0]).toMatchObject({ id: "g1", gelesen: false, nachrichtId: "<g1@x>" });
    expect((await leser.rohmail(ordner[0], "g1")).toString()).toBe("From: a@b\r\n\r\nText");
    expect((await leser.gelesen(ordner[0], ["g1"])).get("g1")).toBe(false);
    expect(aufrufe.filter((a) => a.methode !== "GET")).toEqual([{ url: "https://oauth2.googleapis.com/token", methode: "POST" }]);
  });

  it("andere Adressen sind gesperrt, auch für das Anmelden", async () => {
    const { abruf, aufrufe } = abrufMit(() => ({}));
    await expect(lies(abruf, "https://graph.microsoft.com/beta/users/x/sendMail", "t")).rejects.toThrow(PostfachFehler);
    await expect(lies(abruf, "https://example.org/", "t")).rejects.toThrow(PostfachFehler);
    await expect(holeZugriffstoken(abruf, "https://graph.microsoft.com/v1.0/users/x/messages/1", {})).rejects.toThrow(PostfachFehler);
    expect(aufrufe).toEqual([]);
  });

  it("403 des Anbieters wird als fehlende Berechtigung gemeldet", async () => {
    const { abruf } = abrufMit((url) => (url.startsWith("https://login") ? { access_token: "t" } : new Response("{}", { status: 403 })));
    const leser = await oeffneMicrosoft({ verzeichnisId: "v", anwendungId: "a", geheimnis: "g" }, "team@firma.example", abruf);
    const fehler = await leser.liste({ id: "f", name: "x", art: null }, new Date()).catch((e) => e);
    expect(fehler.grund).toBe("berechtigung");
  });
});
