import { ImapFlow } from "imapflow";
import { ordnerArtAusName } from "./ordner";
import { PostfachFehler, type ImapZugang, type MailKopf, type OrdnerArt, type PostfachLeser, type PostfachOrdner } from "./typen";

/**
 * IMAP, nur lesend. Zwei Sicherungen im eigenen Code, unabhängig von der Bibliothek:
 *  1. Ordner werden ausschließlich mit EXAMINE geöffnet (`readOnly: true`); meldet der Server den Ordner
 *     trotzdem als beschreibbar, bricht der Abruf ab.
 *  2. Jeder Befehl, den die Bibliothek an den Server schicken will, läuft durch `pruefeBefehl`: Erlaubt ist nur
 *     die Liste `ERLAUBTE_BEFEHLE` (Anmelden, Ordner auflisten, EXAMINE, Suchen, Abrufen, Abmelden). Beim
 *     Abrufen sind nur Teile erlaubt, die den Gelesen-Status nicht berühren (BODY.PEEK[…], nie BODY[…]).
 * Alles andere wird vor dem Senden abgelehnt.
 */
export const ERLAUBTE_BEFEHLE = new Set(["CAPABILITY", "STARTTLS", "LOGIN", "AUTHENTICATE", "ID", "ENABLE", "NAMESPACE", "COMPRESS", "LIST", "LSUB", "STATUS", "EXAMINE", "SEARCH", "UID SEARCH", "FETCH", "UID FETCH", "NOOP", "LOGOUT"]);

type Atom = { type?: string; value?: unknown; section?: unknown };

/** Abruf-Teile, die eine Mail als gelesen markieren würden: BODY[…] oder BINARY[…] ohne PEEK, RFC822, RFC822.TEXT. */
function markiertAlsGelesen(attribute: unknown): boolean {
  if (Array.isArray(attribute)) return attribute.some(markiertAlsGelesen);
  if (attribute && typeof attribute === "object") {
    const a = attribute as Atom;
    const wert = typeof a.value === "string" ? a.value.toUpperCase() : "";
    if (wert === "RFC822" || wert === "RFC822.TEXT") return true;
    if ((wert === "BODY" || wert === "BINARY") && a.section !== undefined) return true;
    return Array.isArray(a.value) ? markiertAlsGelesen(a.value) : false;
  }
  if (typeof attribute === "string") {
    const wert = attribute.toUpperCase();
    return wert === "RFC822" || wert === "RFC822.TEXT" || /^(BODY|BINARY)\[/.test(wert);
  }
  return false;
}

/** Wirft, wenn der Befehl nicht zu den erlaubten Lesebefehlen gehört. Rein, damit es ohne Server testbar ist. */
export function pruefeBefehl(befehl: string, attribute?: unknown): void {
  const name = String(befehl).trim().toUpperCase();
  if (!ERLAUBTE_BEFEHLE.has(name)) throw new PostfachFehler("nurLesen", `Befehl ${name} ist nicht erlaubt`);
  if ((name === "FETCH" || name === "UID FETCH") && markiertAlsGelesen(attribute)) throw new PostfachFehler("nurLesen", "Abruf würde den Gelesen-Status ändern");
}

const ART_AUS_KENNZEICHEN: Record<string, OrdnerArt> = { "\\Trash": "papierkorb", "\\Junk": "spam", "\\Drafts": "entwuerfe", "\\Sent": "gesendet" };

type Knoten = { type?: string; disposition?: string; childNodes?: Knoten[] };
const hatAnhang = (k: Knoten | undefined): boolean | null => {
  if (!k) return null;
  const typ = (k.type ?? "").toLowerCase();
  if ((k.disposition ?? "").toLowerCase() === "attachment") return true;
  if (k.childNodes?.length) return k.childNodes.some((c) => hatAnhang(c) === true);
  return !(typ.startsWith("text/") || typ.startsWith("multipart/") || typ === "");
};

const HOECHSTENS_JE_ORDNER = 2000;

export async function oeffneImap(z: ImapZugang): Promise<PostfachLeser> {
  const client = new ImapFlow({
    host: z.host,
    port: z.port,
    secure: z.tls,
    // Unverschlüsselt nur für den lokalen Testserver; sonst TLS bzw. STARTTLS mit Zertifikatsprüfung
    doSTARTTLS: z.tls ? undefined : false,
    auth: { user: z.benutzer, pass: z.passwort },
    logger: false,
    disableAutoIdle: true,
    connectionTimeout: 30_000,
    greetingTimeout: 30_000,
    socketTimeout: 120_000,
  } as ConstructorParameters<typeof ImapFlow>[0]);
  // Sicherung 2: jeder Befehl durch die Prüfung
  const roh = client as unknown as { exec: (befehl: string, attribute?: unknown, optionen?: unknown) => Promise<unknown> };
  const senden = roh.exec.bind(client);
  roh.exec = (befehl, attribute, optionen) => {
    try {
      pruefeBefehl(befehl, attribute);
    } catch (e) {
      return Promise.reject(e);
    }
    return senden(befehl, attribute, optionen);
  };
  client.on("error", () => undefined);
  try {
    await client.connect();
  } catch (e) {
    const f = e as { authenticationFailed?: boolean; code?: string };
    throw new PostfachFehler(f.authenticationFailed ? "anmeldung" : "verbindung", f.code);
  }

  let offen: string | null = null;
  const oeffne = async (pfad: string) => {
    if (offen === pfad) return;
    // Sicherung 1: nur EXAMINE
    const m = await client.mailboxOpen(pfad, { readOnly: true });
    if (m.readOnly === false) throw new PostfachFehler("nurLesen", "Ordner wurde beschreibbar geöffnet");
    offen = pfad;
  };

  return {
    async ordner() {
      const liste = await client.list();
      return liste
        .filter((o) => !o.flags?.has("\\Noselect") && !o.flags?.has("\\NonExistent"))
        .map((o): PostfachOrdner => {
          const name = o.delimiter ? o.path.split(o.delimiter).join("/") : o.path;
          return { id: o.path, name, art: (o.specialUse && ART_AUS_KENNZEICHEN[o.specialUse]) || ordnerArtAusName(name) };
        });
    },
    async liste(ordner, seit) {
      await oeffne(ordner.id);
      const uids = ((await client.search({ since: seit }, { uid: true })) || []).slice(-HOECHSTENS_JE_ORDNER);
      if (uids.length === 0) return [];
      const koepfe: MailKopf[] = [];
      for await (const m of client.fetch(uids, { uid: true, flags: true, envelope: true, internalDate: true, size: true, bodyStructure: true }, { uid: true })) {
        const datum = m.internalDate ? new Date(m.internalDate) : null;
        if (datum && datum < seit) continue;
        koepfe.push({ id: String(m.uid), gelesen: m.flags?.has("\\Seen") ?? false, eingegangenAm: datum, nachrichtId: m.envelope?.messageId ?? null, groesse: m.size ?? null, hatAnhang: hatAnhang(m.bodyStructure as Knoten | undefined) });
      }
      return koepfe;
    },
    async rohmail(ordner, id) {
      await oeffne(ordner.id);
      const m = await client.fetchOne(id, { uid: true, source: true }, { uid: true });
      if (!m || !m.source) throw new PostfachFehler("antwort", "Mail nicht lesbar");
      return m.source;
    },
    async gelesen(ordner, ids) {
      const status = new Map<string, boolean>();
      if (ids.length === 0) return status;
      await oeffne(ordner.id);
      for await (const m of client.fetch(ids.map(Number), { uid: true, flags: true }, { uid: true })) status.set(String(m.uid), m.flags?.has("\\Seen") ?? false);
      return status;
    },
    async schliesse() {
      try {
        await client.logout();
      } catch {
        client.close();
      }
    },
  };
}
