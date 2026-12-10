import "server-only";
/**
 * Team-Postfach: Einrichtung, Verbindungstest und Tagesabgleich. Gelesen wird ausschließlich über
 * `src/lib/team-postfach/` (nur lesend); jede Mail mit Anhang läuft danach durch denselben Weg wie die
 * Import-Adresse (`verarbeiteMail`). Die Rohmail wird nicht gespeichert.
 * Zugangsdaten: verschlüsselt gespeichert, nur hier für den Abruf entschlüsselt, nie zurück an die Oberfläche.
 */
import type { PostfachAnbieter, PostfachAusloeser, PostfachLaufStatus } from "@/generated/prisma/client";
import { texte } from "@/i18n";
import { fuelle } from "@/i18n/fuelle";
import type { Kontext } from "@/lib/auth/kontext";
import { basisDb } from "@/lib/db/client";
import { entferne } from "@/lib/dateispeicher";
import { entschluessle, verschluessle } from "@/lib/geheimnis";
import { maxMailMb } from "@/lib/mail-eingang";
import { mailVersandEingerichtet, sendeMail } from "@/lib/mail-senden";
import { oeffneLeser } from "@/lib/team-postfach/leser";
import { istAusgenommen } from "@/lib/team-postfach/ordner";
import { SPERRE_STUNDEN, abgleichFaellig, leseAb } from "@/lib/team-postfach/plan";
import { PostfachFehler, type PostfachLeser, type PostfachOrdner, type Zugang } from "@/lib/team-postfach/typen";
import { verarbeiteMail } from "./mail-eingang";

export type PostfachAnsicht = {
  id: string;
  anbieter: PostfachAnbieter;
  adresse: string;
  ordnerAusnahmen: string[];
  uhrzeit: string;
  modus: "NUR_VORSCHLAGEN" | "AUTOMATISCH";
  aktiv: boolean;
  pausiertGrund: string | null;
  letzterLauf: Date | null;
  letzterErfolg: Date | null;
  angefordertAm: Date | null;
  laeuftSeit: Date | null;
};

const ANSICHT = { id: true, anbieter: true, adresse: true, ordnerAusnahmen: true, uhrzeit: true, modus: true, aktiv: true, pausiertGrund: true, letzterLauf: true, letzterErfolg: true, angefordertAm: true, laeuftSeit: true } as const;

/** Ohne das Feld `zugang`: Zugangsdaten verlassen diese Datei nie. */
export async function ladePostfaecher(kontext: Kontext): Promise<PostfachAnsicht[]> {
  return kontext.db.teamPostfach.findMany({ orderBy: { adresse: "asc" }, select: ANSICHT });
}

export async function ladeLaeufe(kontext: Kontext, anzahl = 30) {
  return kontext.db.postfachLauf.findMany({
    orderBy: { begonnenAm: "desc" },
    take: anzahl,
    select: { id: true, begonnenAm: true, beendetAm: true, status: true, ausloeser: true, ordner: true, mails: true, neu: true, anhaenge: true, automatisch: true, fehler: true, teamPostfach: { select: { adresse: true } } },
  });
}

export type PostfachEingabe = { anbieter: PostfachAnbieter; adresse: string; ordnerAusnahmen: string[]; uhrzeit: string; modus: "NUR_VORSCHLAGEN" | "AUTOMATISCH"; /** null = gespeicherte Zugangsdaten behalten */ zugang: Zugang | null };

/** Legt ein Postfach an oder ändert es. Die Zugangsdaten werden vor dem Speichern verschlüsselt. */
export async function speicherePostfach(kontext: Kontext, id: string | null, e: PostfachEingabe): Promise<string> {
  const daten = { anbieter: e.anbieter, adresse: e.adresse.trim().toLowerCase(), ordnerAusnahmen: e.ordnerAusnahmen, uhrzeit: e.uhrzeit, modus: e.modus };
  if (id) {
    await kontext.db.teamPostfach.update({ where: { id }, data: { ...daten, ...(e.zugang ? { zugang: verschluessle(e.zugang) } : {}) } });
    return id;
  }
  if (!e.zugang) throw new PostfachFehler("anmeldung", "Zugangsdaten fehlen");
  return (await kontext.db.teamPostfach.create({ data: { ...daten, zugang: verschluessle(e.zugang) } as never, select: { id: true } })).id;
}

export async function loeschePostfach(kontext: Kontext, id: string): Promise<void> {
  await kontext.db.teamPostfach.delete({ where: { id } });
}

/** Ein- und ausschalten. Einschalten hebt auch eine Pause der App auf (nach Prüfung durch den Admin). */
export async function setzePostfachAktiv(kontext: Kontext, id: string, aktiv: boolean): Promise<void> {
  await kontext.db.teamPostfach.update({ where: { id }, data: { aktiv, pausiertGrund: null } });
}

/** „Jetzt abgleichen“: Der Hintergrunddienst holt die Anforderung innerhalb einer Minute ab. */
export async function fordereAbgleichAn(kontext: Kontext, id: string): Promise<void> {
  await kontext.db.teamPostfach.update({ where: { id }, data: { angefordertAm: new Date() } });
}

export type OrdnerAnsicht = { name: string; art: PostfachOrdner["art"]; ausgenommen: boolean };

/** „Verbindung testen“: meldet sich an und liest nur die Ordnerliste. */
export async function testeVerbindung(kontext: Kontext, id: string): Promise<OrdnerAnsicht[]> {
  const p = await kontext.db.teamPostfach.findFirstOrThrow({ where: { id }, select: { adresse: true, zugang: true, ordnerAusnahmen: true } });
  const leser = await oeffneLeser(entschluessle<Zugang>(p.zugang), p.adresse);
  try {
    return (await leser.ordner()).map((o) => ({ name: o.name, art: o.art, ausgenommen: istAusgenommen(o, p.ordnerAusnahmen) })).sort((a, b) => a.name.localeCompare(b.name, "de"));
  } finally {
    await leser.schliesse();
  }
}

export type LaufErgebnis = { status: PostfachLaufStatus | "GESPERRT"; laufId: string | null; mails: number; neu: number; automatisch: number };

const fehlerText = (e: unknown) => (e instanceof PostfachFehler ? e.message : e instanceof Error ? e.name : "Fehler").slice(0, 300);

/**
 * Ein Lauf des Tagesabgleichs für ein Postfach. Nie zwei gleichzeitig (Sperre in der Datenbank).
 * Jede Mail wird nur gelesen; direkt nach dem Lesen wird ihr Gelesen-Status mit dem Stand davor verglichen.
 * Hat er sich geändert, gilt der Lauf als fehlerhaft, das Postfach wird pausiert und die Admins werden benachrichtigt.
 * `oeffne` lässt sich für Tests ersetzen.
 */
export async function gleichePostfachAb(postfachId: string, ausloeser: PostfachAusloeser = "ZEITPLAN", e: { jetzt?: Date; oeffne?: (zugang: Zugang, adresse: string) => Promise<PostfachLeser> } = {}): Promise<LaufErgebnis> {
  const jetzt = e.jetzt ?? new Date();
  // Sperre: nur holen, wenn kein Lauf aktiv ist (oder die Sperre hängen geblieben ist)
  const gesperrt = await basisDb.teamPostfach.updateMany({
    where: { id: postfachId, OR: [{ laeuftSeit: null }, { laeuftSeit: { lt: new Date(jetzt.getTime() - SPERRE_STUNDEN * 60 * 60 * 1000) } }] },
    data: { laeuftSeit: jetzt },
  });
  if (gesperrt.count === 0) return { status: "GESPERRT", laufId: null, mails: 0, neu: 0, automatisch: 0 };
  const p = await basisDb.teamPostfach.findUniqueOrThrow({ where: { id: postfachId } });
  const lauf = await basisDb.postfachLauf.create({ data: { mandantId: p.mandantId, teamPostfachId: p.id, ausloeser, begonnenAm: jetzt }, select: { id: true } });
  const zahl = { ordner: 0, mails: 0, neu: 0, anhaenge: 0, automatisch: 0 };
  let status: PostfachLaufStatus = "ERFOLG";
  let fehler: string | null = null;
  let leser: PostfachLeser | null = null;
  try {
    leser = await (e.oeffne ?? oeffneLeser)(entschluessle<Zugang>(p.zugang), p.adresse);
    const seit = leseAb({ jetzt, letzterErfolg: p.letzterErfolg });
    const grenze = maxMailMb() * 1024 * 1024;
    const ordner = (await leser.ordner()).filter((o) => !istAusgenommen(o, p.ordnerAusnahmen));
    abgleich: for (const o of ordner) {
      zahl.ordner++;
      const koepfe = await leser.liste(o, seit);
      zahl.mails += koepfe.length;
      // Schon verarbeitete Mails (auch über die Import-Adresse) gar nicht erst laden
      const ids = koepfe.map((k) => k.nachrichtId).filter((x): x is string => !!x);
      const bekannt = new Set(ids.length ? (await basisDb.eingangMail.findMany({ where: { mandantId: p.mandantId, nachrichtId: { in: ids.map((x) => x.slice(0, 300)) } }, select: { nachrichtId: true } })).map((m) => m.nachrichtId) : []);
      for (const k of koepfe) {
        if (k.hatAnhang === false) continue;
        if (k.nachrichtId && bekannt.has(k.nachrichtId.slice(0, 300))) continue;
        if (k.groesse !== null && k.groesse > grenze) continue;
        const roh = await leser.rohmail(o, k.id);
        // Sicherung: Gelesen-Status direkt nach dem Lesen mit dem Stand davor vergleichen
        const danach = (await leser.gelesen(o, [k.id])).get(k.id);
        if (danach !== undefined && danach !== k.gelesen) {
          status = "STATUS_VERAENDERT";
          fehler = "gelesenStatus";
          break abgleich;
        }
        const r = await verarbeiteMail(roh, {}, { mandantId: p.mandantId, teamPostfachId: p.id, modus: p.modus, ordner: o.name, eingegangenAm: k.eingegangenAm });
        if ("mailId" in r && r.ergebnis !== "DOPPELT") {
          zahl.neu++;
          zahl.anhaenge += r.aufgenommen;
          zahl.automatisch += r.automatisch ?? 0;
        }
      }
    }
  } catch (x) {
    status = "FEHLER";
    fehler = fehlerText(x);
  } finally {
    await leser?.schliesse().catch(() => undefined);
  }
  const ende = new Date();
  await basisDb.postfachLauf.update({ where: { id: lauf.id }, data: { ...zahl, status, fehler, beendetAm: ende } });
  await basisDb.teamPostfach.update({
    where: { id: p.id },
    data: {
      laeuftSeit: null,
      letzterLauf: jetzt,
      ...(status === "ERFOLG" ? { letzterErfolg: jetzt } : {}),
      // Gelesen-Status verändert: anhalten, bis ein Admin geprüft hat
      ...(status === "STATUS_VERAENDERT" ? { aktiv: false, pausiertGrund: "gelesenStatus" } : {}),
    },
  });
  if (status === "STATUS_VERAENDERT") await benachrichtigeAdmins(p.mandantId, p.adresse).catch((x) => console.error("Benachrichtigung zum Team-Postfach fehlgeschlagen", fehlerText(x)));
  return { status, laufId: lauf.id, mails: zahl.mails, neu: zahl.neu, automatisch: zahl.automatisch };
}

/** Mail an die Admins des Mandanten (nie an Dritte), wenn ein Postfach angehalten wurde. Ohne Mailversand steht der Hinweis nur in der App. */
async function benachrichtigeAdmins(mandantId: string, adresse: string): Promise<void> {
  if (!mailVersandEingerichtet()) return;
  const mandant = await basisDb.mandant.findUniqueOrThrow({ where: { id: mandantId }, select: { sprache: true, name: true } });
  const admins = await basisDb.mitgliedschaft.findMany({ where: { mandantId, rolle: "ADMIN", benutzer: { aktiv: true } }, select: { benutzer: { select: { email: true } } } });
  if (admins.length === 0) return;
  const t = texte(mandant.sprache).teamPostfach;
  await sendeMail({ an: admins.map((a) => a.benutzer.email), cc: [], betreff: fuelle(t.pauseMailBetreff, { adresse }), text: fuelle(t.pauseMailText, { adresse, mandant: mandant.name }) });
}

/** Für den Hintergrunddienst: Postfächer, deren geplanter Lauf jetzt fällig ist oder die „Jetzt abgleichen“ angefordert haben. */
export async function faelligeAbgleiche(jetzt = new Date()): Promise<Array<{ postfachId: string; ausloeser: PostfachAusloeser }>> {
  const alle = await basisDb.teamPostfach.findMany({ select: { id: true, aktiv: true, uhrzeit: true, geplantAm: true, angefordertAm: true } });
  const faellig: Array<{ postfachId: string; ausloeser: PostfachAusloeser }> = [];
  for (const p of alle) {
    if (p.angefordertAm) {
      // Anforderung abholen; nur wer die Zeile ändert, startet (zwei Dienste gleichzeitig starten nicht doppelt)
      const r = await basisDb.teamPostfach.updateMany({ where: { id: p.id, angefordertAm: { not: null } }, data: { angefordertAm: null } });
      if (r.count > 0) faellig.push({ postfachId: p.id, ausloeser: "HAND" });
      continue;
    }
    const tag = abgleichFaellig({ jetzt, uhrzeit: p.uhrzeit, geplantAm: p.geplantAm, aktiv: p.aktiv });
    if (!tag) continue;
    const r = await basisDb.teamPostfach.updateMany({ where: { id: p.id, OR: [{ geplantAm: null }, { geplantAm: { not: tag } }] }, data: { geplantAm: tag } });
    if (r.count > 0) faellig.push({ postfachId: p.id, ausloeser: "ZEITPLAN" });
  }
  return faellig;
}

export const AUFBEWAHRUNG_TAGE = 90;

/**
 * Löschkonzept: Eingespielte Dateien, die nach 90 Tagen nicht übernommen sind (offen, verworfen, abgelehnt, Quarantäne),
 * werden samt Vorschlag gelöscht. Übernommene oder abgelegte Dateien (sie sind Dokumente) bleiben.
 */
export async function loescheAlteEinspieldateien(jetzt = new Date()): Promise<{ dateien: number; sitzungen: number }> {
  const grenze = new Date(jetzt.getTime() - AUFBEWAHRUNG_TAGE * 24 * 60 * 60 * 1000);
  const alt = await basisDb.eingang.findMany({
    where: {
      quelle: { in: ["FENSTER", "IMPORT_ADRESSE", "TEAM_POSTFACH"] },
      erstelltAm: { lt: grenze },
      dokumentId: null,
      status: { not: "UEBERNOMMEN" },
      einspielnachrichten: { none: { status: { in: ["UEBERNOMMEN", "ABGELEGT"] } } },
    },
    take: 2000,
    select: { id: true, speicherPfad: true },
  });
  let dateien = 0;
  for (const e of alt) {
    await basisDb.einspielnachricht.deleteMany({ where: { eingangId: e.id } });
    await basisDb.eingang.delete({ where: { id: e.id } });
    await entferne(e.speicherPfad);
    dateien++;
  }
  const sitzungen = await basisDb.einspielsitzung.deleteMany({ where: { erstelltAm: { lt: grenze }, geaendertAm: { lt: grenze }, nachrichten: { none: { status: { in: ["UEBERNOMMEN", "ABGELEGT"] } } } } });
  return { dateien, sitzungen: sitzungen.count };
}
