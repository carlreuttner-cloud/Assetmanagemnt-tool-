/**
 * Kleiner IMAP-Testserver (nur für Tests und die lokale Prüfung des Team-Postfachs). Er versteht gerade so viel
 * IMAP, wie ein lesender Abruf braucht, verhält sich beim Gelesen-Status aber wie ein echter Server
 * (BODY[] markiert als gelesen, BODY.PEEK[] nicht) und schreibt jeden empfangenen Befehl mit, damit Tests
 * prüfen können, dass nie etwas Schreibendes gesendet wurde.
 */
import { createServer, type Server, type Socket } from "node:net";

export type TestMail = { uid: number; gelesen: boolean; eingegangenAm: Date; roh: Buffer };
export type TestOrdner = { pfad: string; kennzeichen?: string; mails: TestMail[] };

export type ImapTestserver = {
  port: number;
  ordner: TestOrdner[];
  /** Alle empfangenen Befehle in Großbuchstaben ohne Marke, z. B. „UID FETCH 1 (BODY.PEEK[])“ (Passwort entfernt) */
  befehle: string[];
  /** Fehlverhalten für den Test der Sicherung: Server markiert jede abgerufene Mail als gelesen */
  markiertBeimLesen: boolean;
  lege(pfad: string, roh: string | Buffer, e?: { gelesen?: boolean; eingegangenAm?: Date }): TestMail;
  stoppe(): Promise<void>;
};

const kopfzeile = (roh: Buffer, name: string) => new RegExp(`^${name}:\\s*(.*)$`, "im").exec(roh.toString("utf8").split(/\r?\n\r?\n/)[0])?.[1]?.trim() ?? null;
const zk = (s: string | null) => (s === null ? "NIL" : `"${s.replace(/[\\"]/g, "\\$&")}"`);
const MONATE = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const imapDatum = (d: Date) => `${String(d.getUTCDate()).padStart(2, "0")}-${MONATE[d.getUTCMonth()]}-${d.getUTCFullYear()} ${d.toISOString().slice(11, 19)} +0000`;

function umschlag(roh: Buffer): string {
  const von = /<?([^\s<>@]+)@([^\s<>]+)>?\s*$/.exec(kopfzeile(roh, "From") ?? "");
  const adresse = von ? `((NIL NIL ${zk(von[1])} ${zk(von[2])}))` : "NIL";
  return `(${zk(kopfzeile(roh, "Date"))} ${zk(kopfzeile(roh, "Subject"))} ${adresse} ${adresse} ${adresse} NIL NIL NIL NIL ${zk(kopfzeile(roh, "Message-ID"))})`;
}

function aufbau(roh: Buffer): string {
  const text = `("text" "plain" ("charset" "utf-8") NIL NIL "7bit" 20 1 NIL NIL NIL NIL)`;
  if (!/Content-Disposition:\s*attachment/i.test(roh.toString("latin1"))) return text;
  return `(${text}("application" "octet-stream" ("name" "anhang") NIL NIL "base64" 100 NIL ("attachment" ("filename" "anhang")) NIL NIL) "mixed" ("boundary" "x") NIL NIL NIL)`;
}

function uidsAus(menge: string, mails: TestMail[]): TestMail[] {
  const hoechste = Math.max(0, ...mails.map((m) => m.uid));
  const gewaehlt = new Set<number>();
  for (const teil of menge.split(",")) {
    const [a, b] = teil.split(":").map((x) => (x === "*" ? hoechste : Number(x)));
    for (const m of mails) if (m.uid >= Math.min(a, b ?? a) && m.uid <= Math.max(a, b ?? a)) gewaehlt.add(m.uid);
  }
  return mails.filter((m) => gewaehlt.has(m.uid));
}

export async function starteImapTestserver(zugang: { benutzer: string; passwort: string }, ordner: TestOrdner[] = []): Promise<ImapTestserver> {
  const zustand = { ordner, befehle: [] as string[], markiertBeimLesen: false };
  const verbindungen = new Set<Socket>();
  const server: Server = createServer((s) => {
    verbindungen.add(s);
    s.on("close", () => verbindungen.delete(s));
    s.on("error", () => undefined);
    let offen: TestOrdner | null = null;
    let puffer = "";
    const sende = (zeile: string | Buffer) => s.write(typeof zeile === "string" ? `${zeile}\r\n` : zeile);
    sende("* OK [CAPABILITY IMAP4rev1 SPECIAL-USE] Testserver bereit");
    s.on("data", (d) => {
      puffer += d.toString("latin1");
      let ende: number;
      while ((ende = puffer.indexOf("\r\n")) >= 0) {
        const zeile = puffer.slice(0, ende);
        puffer = puffer.slice(ende + 2);
        verarbeite(zeile);
      }
    });
    const verarbeite = (zeile: string) => {
      const m = /^(\S+)\s+(UID\s+\S+|\S+)\s*(.*)$/i.exec(zeile);
      if (!m) return;
      const [, marke, rohBefehl, rest] = m;
      const befehl = rohBefehl.toUpperCase().replace(/\s+/g, " ");
      zustand.befehle.push(befehl === "LOGIN" ? "LOGIN" : `${befehl} ${rest}`.trim().toUpperCase());
      const ok = (text = "fertig") => sende(`${marke} OK ${text}`);
      const name = (text: string) => /^"((?:[^"\\]|\\.)*)"/.exec(text)?.[1] ?? text.split(" ")[0];
      switch (befehl) {
        case "CAPABILITY":
          sende("* CAPABILITY IMAP4rev1 SPECIAL-USE");
          return ok();
        case "LOGIN": {
          const teile = [...rest.matchAll(/"((?:[^"\\]|\\.)*)"|(\S+)/g)].map((x) => x[1] ?? x[2]);
          if (teile[0] !== zugang.benutzer || teile[1] !== zugang.passwort) return sende(`${marke} NO [AUTHENTICATIONFAILED] Anmeldung abgelehnt`);
          return ok("[CAPABILITY IMAP4rev1 SPECIAL-USE] angemeldet");
        }
        case "LIST":
        case "LSUB":
          if (befehl === "LIST") {
            if (/""\s+""\s*$/.test(rest)) sende(`* LIST (\\Noselect) "/" ""`);
            else for (const o of zustand.ordner) sende(`* LIST (\\HasNoChildren${o.kennzeichen ? ` ${o.kennzeichen}` : ""}) "/" ${zk(o.pfad)}`);
          }
          return ok();
        case "EXAMINE":
        case "SELECT": {
          const o = zustand.ordner.find((x) => x.pfad.toUpperCase() === name(rest).toUpperCase());
          if (!o) return sende(`${marke} NO Ordner unbekannt`);
          offen = o;
          sende(`* ${o.mails.length} EXISTS`);
          sende("* 0 RECENT");
          sende("* FLAGS (\\Seen \\Answered \\Flagged \\Deleted \\Draft)");
          sende("* OK [UIDVALIDITY 1] gueltig");
          sende(`* OK [UIDNEXT ${Math.max(0, ...o.mails.map((x) => x.uid)) + 1}] naechste`);
          return ok(befehl === "EXAMINE" ? "[READ-ONLY] nur lesen" : "[READ-WRITE] beschreibbar");
        }
        case "UID SEARCH":
        case "SEARCH": {
          if (!offen) return sende(`${marke} BAD kein Ordner`);
          const seit = /SINCE\s+"?(\d{1,2})-(\w{3})-(\d{4})"?/i.exec(rest);
          const ab = seit ? Date.UTC(Number(seit[3]), MONATE.findIndex((x) => x.toLowerCase() === seit[2].toLowerCase()), Number(seit[1])) : 0;
          sende(`* SEARCH ${offen.mails.filter((x) => x.eingegangenAm.getTime() >= ab).map((x) => x.uid).join(" ")}`.trimEnd());
          return ok();
        }
        case "UID FETCH": {
          if (!offen) return sende(`${marke} BAD kein Ordner`);
          const [menge] = rest.split(" ");
          const teile = rest.slice(menge.length).toUpperCase();
          const ordnerMails = offen.mails;
          for (const mail of uidsAus(menge, ordnerMails)) {
            const ganz = /BODY(\.PEEK)?\[\]/.exec(teile);
            // Echtes Serververhalten: BODY[] ohne PEEK markiert als gelesen
            if (ganz && (!ganz[1] || zustand.markiertBeimLesen)) mail.gelesen = true;
            const felder = [`UID ${mail.uid}`];
            if (teile.includes("FLAGS") || ganz) felder.push(`FLAGS (${mail.gelesen ? "\\Seen" : ""})`);
            if (teile.includes("INTERNALDATE")) felder.push(`INTERNALDATE "${imapDatum(mail.eingegangenAm)}"`);
            if (teile.includes("RFC822.SIZE")) felder.push(`RFC822.SIZE ${mail.roh.length}`);
            if (teile.includes("ENVELOPE")) felder.push(`ENVELOPE ${umschlag(mail.roh)}`);
            if (teile.includes("BODYSTRUCTURE")) felder.push(`BODYSTRUCTURE ${aufbau(mail.roh)}`);
            const kopf = `* ${ordnerMails.indexOf(mail) + 1} FETCH (${felder.join(" ")}`;
            if (ganz) {
              s.write(`${kopf} BODY[] {${mail.roh.length}}\r\n`);
              s.write(mail.roh);
              s.write(")\r\n");
            } else sende(`${kopf})`);
          }
          return ok();
        }
        case "UID STORE": {
          // Nur damit ein Test zeigen könnte, dass Schreiben auffällt; der Abruf der App sendet das nie.
          if (!offen) return sende(`${marke} BAD kein Ordner`);
          const [menge] = rest.split(" ");
          for (const mail of uidsAus(menge, offen.mails)) mail.gelesen = /\+FLAGS/i.test(rest) ? true : /-FLAGS/i.test(rest) ? false : mail.gelesen;
          return ok();
        }
        case "NOOP":
        case "CLOSE":
        case "UNSELECT":
          return ok();
        case "LOGOUT":
          sende("* BYE bis bald");
          ok();
          return s.end();
        default:
          return sende(`${marke} BAD unbekannter Befehl`);
      }
    };
  });
  await new Promise<void>((fertig) => server.listen(0, "127.0.0.1", fertig));
  const adresse = server.address();
  return {
    port: typeof adresse === "object" && adresse ? adresse.port : 0,
    get ordner() {
      return zustand.ordner;
    },
    get befehle() {
      return zustand.befehle;
    },
    get markiertBeimLesen() {
      return zustand.markiertBeimLesen;
    },
    set markiertBeimLesen(wert: boolean) {
      zustand.markiertBeimLesen = wert;
    },
    lege(pfad, roh, e = {}) {
      let o = zustand.ordner.find((x) => x.pfad === pfad);
      if (!o) zustand.ordner.push((o = { pfad, mails: [] }));
      const mail: TestMail = { uid: Math.max(0, ...o.mails.map((x) => x.uid)) + 1, gelesen: e.gelesen ?? false, eingegangenAm: e.eingegangenAm ?? new Date(), roh: Buffer.isBuffer(roh) ? roh : Buffer.from(roh, "utf8") };
      o.mails.push(mail);
      return mail;
    },
    stoppe: () =>
      new Promise<void>((fertig) => {
        for (const v of verbindungen) v.destroy();
        server.close(() => fertig());
      }),
  };
}
