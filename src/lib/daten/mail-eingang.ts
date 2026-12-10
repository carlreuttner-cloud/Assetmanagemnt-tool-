import "server-only";
/**
 * E-Mail-Eingang: verarbeitet eine Mail im Rohformat (MIME). Genutzt vom lokalen Test-Mailserver
 * (scripts/mail-eingang.ts) und vom Webhook /api/eingang/mail für den Mail-Dienst.
 * Jede Mail an eine Import-Adresse wird protokolliert. Anhänge bekannter Absender und vertrauenswürdiger
 * Weiterleiter laufen durch die Einspiel-Pipeline (wie im Fenster „Daten einspielen“); je nach Einstellung des
 * Mandanten wird ein sicherer Vorschlag ohne Klick übernommen, alles andere wartet auf Prüfung. Anhänge fremder
 * oder verdächtiger Absender bleiben in Quarantäne. Links werden nie abgerufen, die Rohmail wird nicht gespeichert.
 */
import MsgReader from "@kenjiuno/msgreader";
import { simpleParser, type AddressObject } from "mailparser";
import { texte } from "@/i18n";
import { automatikKontext } from "@/lib/auth/automatik-kontext";
import { basisDb } from "@/lib/db/client";
import { mandantDb } from "@/lib/db/mandant";
import { nimmInQuarantaene, spieleMailEin } from "@/lib/daten/einspielen";
import { pruefsummeVon } from "@/lib/daten/importvorgang";
import { packeAus, type EinspielDatei } from "@/lib/daten/einspielen-lesen";
import { AUTOMATIK_ARTEN_STANDARD, automatikArtenAus, pruefeAutomatik } from "@/lib/einspielen/automatik";
import { erkenneFormat, istBeiwerk } from "@/lib/einspielen/format";
import { formatierer } from "@/lib/format";
import { MAX_ANHAENGE, findeBekannten, kennungenAus, mailDomain, maxMailMb, normalisiereAdresse, werteAbsenderpruefungAus } from "@/lib/mail-eingang";
import { bestimmeAbsender, leseAdresse, type Ursprung } from "@/lib/mail-weiterleitung";

export type MailUmschlag = { an?: string[]; von?: string | null };

/** Mail aus einem Team-Postfach: Der Mandant steht fest (keine Import-Adresse nötig), dazu Ordner und Eingangszeit. */
export type PostfachZiel = { mandantId: string; teamPostfachId: string; modus: "NUR_VORSCHLAGEN" | "AUTOMATISCH"; ordner: string; eingegangenAm: Date | null };

export type MailVerarbeitung =
  | { ergebnis: "UNBEKANNTE_ADRESSE" | "ZU_GROSS" | "UNLESBAR" | "UEBERSPRUNGEN" }
  | { ergebnis: "AUFGENOMMEN" | "QUARANTAENE" | "OHNE_ANHANG" | "DOPPELT" | "FEHLER"; mailId: string; aufgenommen: number; automatisch?: number };

const adressen = (feld: AddressObject | AddressObject[] | undefined) =>
  (Array.isArray(feld) ? feld : feld ? [feld] : []).flatMap((a) => a.value.map((v) => v.address ?? "")).filter(Boolean);

/** Absender einer angehängten Mail (.eml als message/rfc822 oder .msg), sonst null. */
async function angehaengterAbsender(anhaenge: Array<{ content: Buffer; filename?: string; contentType?: string }>): Promise<Ursprung | null> {
  for (const a of anhaenge) {
    const name = (a.filename ?? "").toLowerCase();
    try {
      if (a.contentType === "message/rfc822" || name.endsWith(".eml")) {
        const innen = await simpleParser(a.content, { skipHtmlToText: true, skipTextLinks: true });
        const von = innen.from?.value[0];
        if (von?.address) return { adresse: normalisiereAdresse(von.address), name: von.name || null };
      } else if (name.endsWith(".msg")) {
        const info = new MsgReader(a.content.buffer.slice(a.content.byteOffset, a.content.byteOffset + a.content.byteLength) as ArrayBuffer).getFileData();
        const von = leseAdresse(`${info.senderName ?? ""} <${info.senderSmtpAddress ?? info.senderEmail ?? ""}>`);
        if (von) return von;
      }
    } catch {
      // nicht lesbar: weiter mit dem Weiterleitungskopf im Text
    }
  }
  return null;
}

export async function verarbeiteMail(roh: Buffer, umschlag: MailUmschlag = {}, ziel: PostfachZiel | null = null): Promise<MailVerarbeitung> {
  if (roh.length > maxMailMb() * 1024 * 1024) return { ergebnis: "ZU_GROSS" };
  let mail;
  try {
    mail = await simpleParser(roh, { skipHtmlToText: false, skipTextLinks: true });
  } catch {
    return { ergebnis: "UNLESBAR" };
  }

  // Empfänger: zuerst der Umschlag (RCPT TO), sonst die Kopfzeilen
  const empfaenger = umschlag.an?.length ? umschlag.an : [...adressen(mail.to), ...adressen(mail.cc), String(mail.headers.get("delivered-to") ?? "")];
  const kennungen = ziel ? [] : kennungenAus(empfaenger, mailDomain());
  if (!ziel && kennungen.length === 0) return { ergebnis: "UNBEKANNTE_ADRESSE" };
  // Einziger mandantenübergreifender Zugriff: Postfach zur Kennung finden (Team-Postfach: Mandant steht fest)
  const gefunden = await basisDb.mailPostfach.findFirst({
    where: ziel ? { mandantId: ziel.mandantId } : { kennung: { in: kennungen }, aktiv: true },
    select: { mandantId: true, modus: true, automatikArten: true, mandant: { select: { id: true, sprache: true, waehrung: true } } },
  });
  if (!gefunden && !ziel) return { ergebnis: "UNBEKANNTE_ADRESSE" };
  const postfach = gefunden
    ? { ...gefunden, modus: ziel?.modus ?? gefunden.modus }
    : { mandantId: ziel!.mandantId, modus: ziel!.modus, automatikArten: [...AUTOMATIK_ARTEN_STANDARD] as string[], mandant: await basisDb.mandant.findUniqueOrThrow({ where: { id: ziel!.mandantId }, select: { id: true, sprache: true, waehrung: true } }) };
  const quelle = ziel ? ("TEAM_POSTFACH" as const) : ("IMPORT_ADRESSE" as const);
  const herkunftMail = ziel ? { teamPostfachId: ziel.teamPostfachId, ordner: ziel.ordner.slice(0, 300), eingegangenAm: ziel.eingegangenAm } : {};
  const db = mandantDb({ mandantId: postfach.mandantId, benutzerId: null });

  const absender = mail.from?.value[0];
  const sender = normalisiereAdresse(absender?.address || umschlag.von || "unbekannt");
  const betreff = mail.subject?.slice(0, 300) ?? null;
  const nachrichtId = mail.messageId?.slice(0, 300) ?? null;
  const mailtext = (mail.text ?? "").trim().slice(0, 5000) || null;

  // Gleiche Message-ID: schon empfangen (auch wenn dieselbe Mail zweimal weitergeleitet ankommt)
  if (nachrichtId && (await db.eingangMail.findFirst({ where: { nachrichtId, ergebnis: { not: "DOPPELT" } }, select: { id: true } }))) {
    // Team-Postfach: dieselbe Mail taucht bei jedem Lauf im Überlappungszeitraum wieder auf, das ist kein Ereignis
    if (ziel) return { ergebnis: "UEBERSPRUNGEN" };
    const m = await db.eingangMail.create({ data: { von: sender, vonName: absender?.name?.slice(0, 200) || null, betreff, nachrichtId, groesseBytes: roh.length, ergebnis: "DOPPELT" } as never, select: { id: true } });
    return { ergebnis: "DOPPELT", mailId: m.id, aufgenommen: 0 };
  }

  const pruefung = werteAbsenderpruefungAus(mail.headers.get("authentication-results") as string | string[] | undefined);
  const bekannte = await db.mailAbsender.findMany({ select: { adresse: true, name: true, absenderArt: true, weiterleiter: true } });
  // Vertrauenswürdige Weiterleiter: Admins und Mitarbeiter des Mandanten sowie die gepflegte Liste. Nie bei auffälliger Absenderprüfung.
  const mitglieder = await basisDb.mitgliedschaft.findMany({ where: { mandantId: postfach.mandantId, rolle: { in: ["ADMIN", "MITARBEITER"] }, benutzer: { aktiv: true } }, select: { benutzer: { select: { email: true } } } });
  const istWeiterleiter = !pruefung.verdaechtig && (mitglieder.some((m) => normalisiereAdresse(m.benutzer.email) === sender) || !!findeBekannten(sender, bekannte.filter((b) => b.weiterleiter)));
  const lage = bestimmeAbsender({ von: sender, vonName: absender?.name?.slice(0, 200) || null, vertrauterWeiterleiter: istWeiterleiter, angehaengt: istWeiterleiter ? await angehaengterAbsender(mail.attachments) : null, mailtext });
  const von = lage.von;
  const basis = { von, vonName: lage.vonName?.slice(0, 200) || null, weitergeleitetVon: lage.weitergeleitetVon, betreff, nachrichtId, groesseBytes: roh.length, ...herkunftMail };
  const bekannt = findeBekannten(von, bekannte);
  const vertraut = (!!bekannt || istWeiterleiter) && !pruefung.verdaechtig;
  const quarantaene = !vertraut;
  const hinweise: string[] = [];
  if (!bekannt && !istWeiterleiter) hinweise.push("unbekannt");
  if (pruefung.verdaechtig) hinweise.push("pruefung");
  if (lage.weitergeleitetVon) hinweise.push("weitergeleitet");

  // Eingebettete Bilder (Logos in der Signatur) zählen nicht als Anhang
  const alle = mail.attachments.filter((a) => !a.related && a.content?.length > 0);
  const anhaenge = alle.slice(0, MAX_ANHAENGE);
  // Team-Postfach: Mails ohne Anhang (Schriftwechsel der Kollegen) werden weder protokolliert noch gelesen
  if (ziel && anhaenge.length === 0) return { ergebnis: "UEBERSPRUNGEN" };
  if (alle.length > MAX_ANHAENGE) hinweise.push("zuViele");
  const protokoll = await db.eingangMail.create({
    data: { ...basis, pruefung: pruefung.text, ergebnis: anhaenge.length === 0 ? "OHNE_ANHANG" : quarantaene ? "QUARANTAENE" : "AUFGENOMMEN", anzahlAnhaenge: alle.length, hinweis: hinweise.join("|") || null } as never,
    select: { id: true },
  });

  let aufgenommen = 0;
  let automatisch = 0;
  const fehler: string[] = [];
  if (anhaenge.length > 0) {
    try {
      const t = texte(postfach.mandant.sprache);
      const dateien: EinspielDatei[] = [];
      const abgelehnt: Array<{ dateiname: string; text: string }> = [];
      for (const a of anhaenge) {
        const inhalt = new Uint8Array(a.content);
        const name = a.filename || "Anhang";
        const format = erkenneFormat(inhalt, name);
        // Logos und Signaturbilder sind kein Anhang
        if (format.ok && istBeiwerk({ inline: a.contentDisposition === "inline" || !!a.cid, groesse: inhalt.length, format: format.format })) continue;
        const r = await packeAus(inhalt, name, betreff, mailtext);
        // Mailtexte ohne Anhang (auch aus angehängten Mails) gehen nicht in die Pipeline
        dateien.push(...r.dateien.filter((d) => d.format !== "text" || !d.aus || d.dateiname === name));
        abgelehnt.push(...r.abgelehnt.map((x) => ({ dateiname: x.dateiname, text: t.einspielen.abgelehnt[x.grund] })));
      }
      if (ziel && dateien.length > 0) {
        // Team-Postfach: Dateien, die schon einmal hereinkamen (anderer Ordner, interne Weiterleitung, Import-Adresse), nicht noch einmal
        const summen = dateien.map((d) => pruefsummeVon(d.daten));
        const bekannt = new Set((await db.eingang.findMany({ where: { pruefsumme: { in: summen } }, select: { pruefsumme: true } })).map((e) => e.pruefsumme));
        const neu = dateien.filter((_, i) => !bekannt.has(summen[i]) && summen.indexOf(summen[i]) === i);
        if (neu.length < dateien.length) hinweise.push("doppelt");
        dateien.length = 0;
        dateien.push(...neu);
      }
      const kontext = await automatikKontext(postfach.mandantId);
      const herkunft = { quelle, eingangMailId: protokoll.id, absenderAdresse: von, betreff };
      if (quarantaene) {
        // Fremde oder verdächtige Absender: nur aufbewahren, nichts erkennen lassen und nichts übernehmen.
        const r = await nimmInQuarantaene(kontext, dateien.slice(0, MAX_ANHAENGE), herkunft);
        aufgenommen = r.aufgenommen;
        fehler.push(...r.fehler, ...abgelehnt.map((x) => x.dateiname));
      } else {
        const erlaubteArten = automatikArtenAus(postfach.automatikArten);
        const r = await spieleMailEin(kontext, t, formatierer(postfach.mandant), {
          dateien: dateien.slice(0, MAX_ANHAENGE),
          abgelehnt,
          mail: herkunft,
          pruefe: (vorschlag) => pruefeAutomatik({ modus: postfach.modus, erlaubteArten, vorschlag, absenderVertraut: vertraut }),
        });
        aufgenommen = r.karten;
        automatisch = r.automatisch;
        if (r.automatisch > 0) hinweise.push("automatisch");
        if (r.abgelehnt > 0) hinweise.push("abgelehnt");
        fehler.push(...r.fehler);
      }
    } catch (e) {
      console.error("Mail konnte nicht eingespielt werden", e);
      fehler.push("Pipeline");
    }
  }
  const ergebnis = anhaenge.length === 0 ? "OHNE_ANHANG" : aufgenommen === 0 ? ((hinweise.includes("abgelehnt") || hinweise.includes("doppelt")) && fehler.length === 0 ? "OHNE_ANHANG" : "FEHLER") : quarantaene ? "QUARANTAENE" : "AUFGENOMMEN";
  await db.eingangMail.update({
    where: { id: protokoll.id },
    data: { ergebnis, aufgenommen, hinweis: [...hinweise, ...(fehler.length ? [`fehler:${fehler.join("; ").slice(0, 500)}`] : [])].join("|") || null } as never,
  });
  return { ergebnis, mailId: protokoll.id, aufgenommen, automatisch };
}
