/**
 * Login-Sperre (Produktionsreife): begrenzt fehlgeschlagene Anmeldungen je Konto (E-Mail) und je
 * IP-Adresse. Reine Funktionen; die Versuche stehen in der Tabelle Anmeldeversuch.
 *
 * Regeln: ab 5 Fehlversuchen je E-Mail in 15 Minuten ist die E-Mail gesperrt, bis der fünftletzte
 * Fehlversuch 15 Minuten zurückliegt; ab 30 Fehlversuchen je IP-Adresse in 15 Minuten die
 * IP-Adresse. Die Sperre gilt auch für E-Mails ohne Benutzer, damit die Antwort nicht verrät, ob
 * es das Konto gibt. Versuche während einer Sperre zählen nicht mit (sonst könnte ein Angreifer
 * ein Konto dauerhaft sperren, ohne dass die Sperre je abläuft, solange er weiter probiert).
 */
export const SPERRE = { fensterMinuten: 15, maxJeKonto: 5, maxJeIp: 30, aufbewahrungTage: 90 } as const;

export type SperrGrund = "GESPERRT_KONTO" | "GESPERRT_IP";

export interface Sperrzustand {
  gesperrt: SperrGrund | null;
  /** Ende der Sperre; null, wenn nicht gesperrt */
  bis: Date | null;
}

/** Ende der Sperre aus den Zeitpunkten der gezählten Fehlversuche im Fenster; null = nicht gesperrt. */
function sperreBis(fehlversuche: Date[], max: number, jetzt: Date): Date | null {
  const fenster = SPERRE.fensterMinuten * 60_000;
  const imFenster = fehlversuche.filter((z) => jetzt.getTime() - z.getTime() < fenster && z.getTime() <= jetzt.getTime()).sort((a, b) => a.getTime() - b.getTime());
  if (imFenster.length < max) return null;
  // Frei, sobald weniger als `max` Fehlversuche im Fenster liegen: wenn der max-letzte herausfällt.
  return new Date(imFenster[imFenster.length - max].getTime() + fenster);
}

/**
 * Sperrzustand aus den Fehlversuchen mit falschem Passwort (Grund FALSCH oder INAKTIV) der letzten
 * 15 Minuten für diese E-Mail und diese IP-Adresse.
 */
export function sperrzustand(fehlKonto: Date[], fehlIp: Date[], jetzt: Date): Sperrzustand {
  const konto = sperreBis(fehlKonto, SPERRE.maxJeKonto, jetzt);
  if (konto) return { gesperrt: "GESPERRT_KONTO", bis: konto };
  const ip = sperreBis(fehlIp, SPERRE.maxJeIp, jetzt);
  if (ip) return { gesperrt: "GESPERRT_IP", bis: ip };
  return { gesperrt: null, bis: null };
}

/** Verbleibende Minuten bis zum Ende der Sperre, aufgerundet, mindestens 1. */
export function restMinuten(bis: Date, jetzt: Date): number {
  return Math.max(1, Math.ceil((bis.getTime() - jetzt.getTime()) / 60_000));
}

/**
 * IP-Adresse des Aufrufers aus X-Forwarded-For. Maßgeblich ist der letzte Eintrag: ihn setzt der
 * eigene Reverse Proxy (Caddy); frühere Einträge kann der Aufrufer frei erfinden. Ohne Kopfzeile
 * (lokal ohne Proxy) null: dann gilt nur die Sperre je Konto.
 */
export function ipAusKopf(xForwardedFor: string | null | undefined): string | null {
  const letzter = (xForwardedFor ?? "").split(",").map((s) => s.trim()).filter(Boolean).at(-1);
  return letzter && /^[0-9a-fA-F:.]{3,45}$/.test(letzter) ? letzter.toLowerCase() : null;
}

/** Demo-Zugänge der Testdaten; im Produktionsbetrieb (PRODUKTION=1) ist die Anmeldung damit gesperrt. */
export function istDemoZugang(email: string): boolean {
  return /@(demo|cr-demo)\.local$/i.test(email.trim());
}
