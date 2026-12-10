import "server-only";
import { fuelle, texte, type Texte } from "@/i18n";
import { basisDb } from "@/lib/db/client";
import { mandantDb } from "@/lib/db/mandant";
import type { IsoDatum } from "@/lib/datum";
import type { Vorschlag } from "@/lib/einspielen/vorschlag";
import { formatierer } from "@/lib/format";
import { mailVersandEingerichtet, sendeMail } from "@/lib/mail-senden";
import { berichtFaellig, tagesGrenzen, tagesberichtMail, type Tagesbericht } from "@/lib/tagesbericht";

type Db = ReturnType<typeof mandantDb>;

export type BerichtAnsicht = {
  tag: IsoDatum;
  mails: number;
  quarantaene: number;
  automatisch: Array<{ id: string; zeit: Date; dateiname: string; art: string; quelle: string; zusammenfassung: string | null; rueckgaengig: boolean }>;
  wartet: Array<{ id: string; sitzungId: string; zeit: Date; dateiname: string; art: string | null; objekt: string | null; stichtag: IsoDatum | null; gruende: string[]; quelle: string; absender: string | null }>;
  abgelehnt: Array<{ id: string; zeit: Date; dateiname: string; text: string | null; quelle: string }>;
};

/**
 * Lädt den Tagesbericht: automatische Übernahmen und Ablehnungen des Tages, dazu alles, was noch auf Prüfung
 * wartet (auch von früheren Tagen). Nur Vorgänge aus Import-Adresse und Team-Postfach (gemeinsame Sitzungen).
 */
export async function ladeTagesbericht(db: Db, tag: IsoDatum): Promise<BerichtAnsicht> {
  const { von, bis } = tagesGrenzen(tag);
  const imTag = { gte: von, lt: bis };
  const [mails, quarantaene, automatisch, wartet, abgelehnt] = await Promise.all([
    db.eingangMail.count({ where: { empfangenAm: imTag, ergebnis: { not: "DOPPELT" } } }),
    db.eingang.count({ where: { status: "QUARANTAENE" } }),
    db.importvorgang.findMany({
      where: { automatisch: true, erstelltAm: imTag, rueckgaengigVonId: null },
      orderBy: { erstelltAm: "asc" },
      select: { id: true, erstelltAm: true, dateiname: true, art: true, quelle: true, zusammenfassung: true, rueckgaengigAm: true },
    }),
    db.einspielnachricht.findMany({
      where: { sitzung: { benutzerId: null }, status: { in: ["OFFEN", "RUECKFRAGE"] }, eingangId: { not: null } },
      orderBy: { erstelltAm: "desc" },
      take: 500,
      select: { id: true, sitzungId: true, erstelltAm: true, dateiname: true, vorschlag: true, sitzung: { select: { quelle: true } }, eingang: { select: { absenderAdresse: true } } },
    }),
    db.einspielnachricht.findMany({
      where: { sitzung: { benutzerId: null }, status: "FEHLER", erstelltAm: imTag },
      orderBy: { erstelltAm: "asc" },
      select: { id: true, erstelltAm: true, dateiname: true, text: true, sitzung: { select: { quelle: true } } },
    }),
  ]);
  return {
    tag,
    mails,
    quarantaene,
    automatisch: automatisch.map((v) => ({ id: v.id, zeit: v.erstelltAm, dateiname: v.dateiname, art: v.art, quelle: v.quelle, zusammenfassung: v.zusammenfassung, rueckgaengig: v.rueckgaengigAm !== null })),
    wartet: wartet.map((n) => {
      const v = n.vorschlag as unknown as Vorschlag | null;
      return {
        id: n.id,
        sitzungId: n.sitzungId,
        zeit: n.erstelltAm,
        dateiname: n.dateiname ?? "",
        art: v?.erkennung.art.art ?? null,
        objekt: v?.erkennung.objekt.objekt?.name ?? null,
        stichtag: v?.erkennung.stichtag?.datum ?? null,
        gruende: v?.automatik?.gruende ?? [],
        quelle: n.sitzung.quelle,
        absender: n.eingang?.absenderAdresse ?? null,
      };
    }),
    abgelehnt: abgelehnt.map((n) => ({ id: n.id, zeit: n.erstelltAm, dateiname: n.dateiname ?? "", text: n.text, quelle: n.sitzung.quelle })),
  };
}

/** Kurzform für die Berichtsmail (Texte schon übersetzt). */
export function berichtFuerMail(a: BerichtAnsicht, t: Texte): Tagesbericht {
  const tb = t.tagesbericht;
  const arten = t.einspielen.arten as Record<string, string>;
  const importArten = t.importprotokoll.arten as Record<string, string>;
  const gruende = tb.gruende as Record<string, string>;
  return {
    tag: a.tag,
    mails: a.mails,
    quarantaene: a.quarantaene,
    automatisch: a.automatisch.map((x) => ({ datei: x.dateiname, art: importArten[x.art] ?? x.art, objekt: null, ergebnis: x.rueckgaengig ? tb.rueckgaengig : (x.zusammenfassung ?? "") })),
    wartet: a.wartet.map((x) => ({ datei: x.dateiname, art: x.art ? (arten[x.art] ?? x.art) : null, objekt: x.objekt, ergebnis: x.gruende.map((g) => gruende[g] ?? g).join("; ") || tb.kacheln.wartet })),
    abgelehnt: a.abgelehnt.map((x) => ({ datei: x.dateiname, art: null, objekt: null, ergebnis: x.text ?? "" })),
  };
}

export type BerichtVersand = { ok: true; anzahl: number } | { ok: false; grund: "keinVersand" | "keineEmpfaenger" };

/**
 * Schickt den Tagesbericht an die eingestellten Empfänger. Empfänger sind nur aktive Admins und Mitarbeiter des
 * Mandanten (nie Investoren oder Hausverwaltungen), auch wenn in der Einstellung etwas anderes stünde.
 */
export async function sendeTagesbericht(mandantId: string, tag: IsoDatum): Promise<BerichtVersand> {
  if (!mailVersandEingerichtet()) return { ok: false, grund: "keinVersand" };
  const mandant = await basisDb.mandant.findUniqueOrThrow({ where: { id: mandantId }, select: { id: true, name: true, sprache: true, waehrung: true, tagesberichtEmpfaenger: true } });
  const empfaenger = await basisDb.mitgliedschaft.findMany({
    where: { mandantId, benutzerId: { in: mandant.tagesberichtEmpfaenger }, rolle: { in: ["ADMIN", "MITARBEITER"] }, benutzer: { aktiv: true } },
    select: { benutzer: { select: { email: true } } },
  });
  const an = [...new Set(empfaenger.map((e) => e.benutzer.email))];
  if (an.length === 0) return { ok: false, grund: "keineEmpfaenger" };
  const t = texte(mandant.sprache);
  const f = formatierer(mandant);
  const ansicht = await ladeTagesbericht(mandantDb({ mandantId, benutzerId: null }), tag);
  const basis = /^https?:\/\//.test(process.env.APP_URL ?? "") ? process.env.APP_URL!.replace(/\/+$/, "") : null;
  const mail = tagesberichtMail(berichtFuerMail(ansicht, t), { mandant: mandant.name, tagText: f.datum(tag), adresse: basis ? `${basis}/tagesbericht?tag=${tag}` : null }, t.tagesbericht);
  await sendeMail({ an, cc: [], betreff: mail.betreff, text: mail.text });
  await basisDb.mandant.update({ where: { id: mandantId }, data: { tagesberichtGesendet: tag } });
  return { ok: true, anzahl: an.length };
}

/** Für den Hintergrunddienst: sendet den Bericht jedes Mandanten, dessen Uhrzeit erreicht ist (einmal je Tag). */
export async function sendeFaelligeTagesberichte(jetzt = new Date()): Promise<Array<{ mandantId: string; ergebnis: BerichtVersand }>> {
  const mandanten = await basisDb.mandant.findMany({ where: { NOT: { tagesberichtEmpfaenger: { isEmpty: true } } }, select: { id: true, tagesberichtUhrzeit: true, tagesberichtGesendet: true } });
  const ergebnisse: Array<{ mandantId: string; ergebnis: BerichtVersand }> = [];
  for (const m of mandanten) {
    const tag = berichtFaellig({ jetzt, uhrzeit: m.tagesberichtUhrzeit, gesendet: m.tagesberichtGesendet });
    if (!tag) continue;
    try {
      ergebnisse.push({ mandantId: m.id, ergebnis: await sendeTagesbericht(m.id, tag) });
    } catch (fehler) {
      console.error("Tagesbericht konnte nicht gesendet werden", fehler);
    }
  }
  return ergebnisse;
}

export const berichtVersandText = (r: BerichtVersand, t: Texte) => (r.ok ? fuelle(t.tagesbericht.gesendet, { anzahl: r.anzahl }) : r.grund === "keinVersand" ? t.tagesbericht.keinVersand : t.tagesbericht.keineEmpfaenger);
