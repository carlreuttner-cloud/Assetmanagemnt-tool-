/**
 * Tagesbericht des Datenimports (Import-Adresse, Team-Postfach): reine Funktionen für Tagesgrenzen in
 * Europe/Berlin, Fälligkeit des Versands und den Mailtext. Zahlen sind nur Anzahlen (keine Beträge).
 */
import { fuelle } from "@/i18n/fuelle";
import type { IsoDatum } from "./datum";

export const BERICHT_ZEITZONE = "Europe/Berlin";

const teile = (d: Date) => {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: BERICHT_ZEITZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const t = Object.fromEntries(f.formatToParts(d).map((p) => [p.type, p.value]));
  return { tag: `${t.year}-${t.month}-${t.day}` as IsoDatum, uhrzeit: `${t.hour}:${t.minute}` };
};

/** Tag und Uhrzeit eines Zeitpunkts in Deutschland. */
export const berlinZeit = (d: Date) => teile(d);

/** Mitternacht (Beginn) eines Tages in Deutschland als Zeitpunkt; berücksichtigt Sommer- und Winterzeit. */
export function berlinMitternacht(tag: IsoDatum): Date {
  for (const versatz of ["+01:00", "+02:00"]) {
    const d = new Date(`${tag}T00:00:00${versatz}`);
    const t = teile(d);
    if (t.tag === tag && t.uhrzeit === "00:00") return d;
  }
  return new Date(`${tag}T00:00:00+01:00`);
}

export function tagesGrenzen(tag: IsoDatum): { von: Date; bis: Date } {
  const von = berlinMitternacht(tag);
  // 26 Stunden später liegt sicher im Folgetag (auch am Tag der Zeitumstellung); davon die Mitternacht
  const bis = berlinMitternacht(teile(new Date(von.getTime() + 26 * 60 * 60 * 1000)).tag);
  return { von, bis };
}

export const istUhrzeit = (wert: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(wert);

/** Ist der Versand fällig? Einmal je Tag, ab der eingestellten Uhrzeit (Europe/Berlin). */
export function berichtFaellig(e: { jetzt: Date; uhrzeit: string; gesendet: string | null }): IsoDatum | null {
  const t = teile(e.jetzt);
  if (e.gesendet === t.tag) return null;
  return t.uhrzeit >= (istUhrzeit(e.uhrzeit) ? e.uhrzeit : "18:00") ? t.tag : null;
}

export type BerichtEintrag = { datei: string; art: string | null; objekt: string | null; ergebnis: string };

export type Tagesbericht = {
  tag: IsoDatum;
  mails: number;
  quarantaene: number;
  automatisch: BerichtEintrag[];
  wartet: BerichtEintrag[];
  abgelehnt: BerichtEintrag[];
};

export type BerichtTexte = {
  kacheln: { mails: string; automatisch: string; wartet: string; quarantaene: string; abgelehnt: string };
  mail: { betreff: string; kopf: string; zeile: string; automatisch: string; wartet: string; abgelehnt: string; eintrag: string; nichts: string; link: string; fuss: string };
};

const MAX_ZEILEN = 40;

/** Betreff und Text der Berichtsmail. Dateinamen aus Mails sind Daten und werden nur als Text eingesetzt. */
export function tagesberichtMail(b: Tagesbericht, e: { mandant: string; tagText: string; adresse: string | null }, t: BerichtTexte): { betreff: string; text: string } {
  const tm = t.mail;
  const liste = (eintraege: BerichtEintrag[]) =>
    eintraege.length === 0
      ? [tm.nichts]
      : [
          ...eintraege.slice(0, MAX_ZEILEN).map((x) => fuelle(tm.eintrag, { datei: x.datei.replace(/[\r\n]+/g, " ").slice(0, 120), art: x.art ?? "?", objekt: x.objekt ? `, ${x.objekt}` : "", ergebnis: x.ergebnis })),
          ...(eintraege.length > MAX_ZEILEN ? [`… +${eintraege.length - MAX_ZEILEN}`] : []),
        ];
  const zeile = (name: string, wert: number) => fuelle(tm.zeile, { name, wert });
  const text = [
    fuelle(tm.kopf, { mandant: e.mandant, tag: e.tagText }),
    "",
    zeile(t.kacheln.mails, b.mails),
    zeile(t.kacheln.automatisch, b.automatisch.length),
    zeile(t.kacheln.wartet, b.wartet.length),
    zeile(t.kacheln.quarantaene, b.quarantaene),
    zeile(t.kacheln.abgelehnt, b.abgelehnt.length),
    "",
    tm.automatisch,
    ...liste(b.automatisch),
    "",
    tm.wartet,
    ...liste(b.wartet),
    "",
    tm.abgelehnt,
    ...liste(b.abgelehnt),
    "",
    ...(e.adresse ? [fuelle(tm.link, { adresse: e.adresse }), ""] : []),
    tm.fuss,
  ].join("\n");
  return { betreff: fuelle(tm.betreff, { mandant: e.mandant, tag: e.tagText }), text };
}
