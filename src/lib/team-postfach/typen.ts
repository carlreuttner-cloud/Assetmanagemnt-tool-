/**
 * Team-Postfach: nur lesen. Diese Schnittstelle ist alles, was der Abgleich von einem Postfach kennt.
 * Sie hat bewusst keine Funktion, die etwas am Postfach verändert (kein Markieren, Verschieben, Löschen).
 */
export type OrdnerArt = "papierkorb" | "spam" | "entwuerfe" | "gesendet" | "postausgang";

export type PostfachOrdner = {
  /** Kennung für weitere Aufrufe (IMAP: Pfad, Microsoft: Ordner-ID, Google: Label-ID) */
  id: string;
  /** Anzeigename mit Pfad, z. B. „Posteingang/Hausverwaltungen“ */
  name: string;
  art: OrdnerArt | null;
};

export type MailKopf = {
  id: string;
  /** Gelesen-Status, wie ihn das Postfach vor dem Abruf meldet */
  gelesen: boolean;
  eingegangenAm: Date | null;
  nachrichtId: string | null;
  groesse: number | null;
  /** false = sicher ohne Anhang (dann wird die Mail gar nicht erst geladen); null = unbekannt */
  hatAnhang: boolean | null;
};

export interface PostfachLeser {
  ordner(): Promise<PostfachOrdner[]>;
  /** Mails eines Ordners, die seit `seit` eingegangen sind */
  liste(ordner: PostfachOrdner, seit: Date): Promise<MailKopf[]>;
  /** Rohmail (MIME), ohne den Gelesen-Status zu berühren */
  rohmail(ordner: PostfachOrdner, id: string): Promise<Buffer>;
  /** Gelesen-Status jetzt (für den Vorher-Nachher-Vergleich) */
  gelesen(ordner: PostfachOrdner, ids: string[]): Promise<Map<string, boolean>>;
  schliesse(): Promise<void>;
}

export type ImapZugang = { host: string; port: number; tls: boolean; benutzer: string; passwort: string };
export type MicrosoftZugang = { verzeichnisId: string; anwendungId: string; geheimnis: string };
export type GoogleZugang = { clientId: string; clientGeheimnis: string; erneuerungsToken: string };
export type Zugang = { anbieter: "IMAP"; daten: ImapZugang } | { anbieter: "MICROSOFT"; daten: MicrosoftZugang } | { anbieter: "GOOGLE"; daten: GoogleZugang };

/** Fehler ohne Zugangsdaten im Text (wird im Lauf-Protokoll gezeigt). */
export class PostfachFehler extends Error {
  constructor(public readonly grund: "anmeldung" | "verbindung" | "antwort" | "nurLesen" | "berechtigung", hinweis?: string) {
    super(hinweis ? `${grund}: ${hinweis}` : grund);
  }
}
