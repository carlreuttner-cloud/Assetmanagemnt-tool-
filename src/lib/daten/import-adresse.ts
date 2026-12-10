import "server-only";
import type { Kontext } from "@/lib/auth/kontext";
import { basisDb } from "@/lib/db/client";
import { AUTOMATIK_ARTEN_STANDARD, automatikArtenAus } from "@/lib/einspielen/automatik";
import type { EinspielArt } from "@/lib/einspielen/arten";
import { mailDomain, STANDARD_MAIL_DOMAIN } from "@/lib/mail-eingang";

export type ImportEinstellung = {
  /** null = noch keine Import-Adresse angelegt */
  adresse: string | null;
  aktiv: boolean;
  /** Empfang echter Mails eingerichtet (Domain und Geheimnis des Webhooks gesetzt) */
  eingerichtet: boolean;
  modus: "NUR_VORSCHLAGEN" | "AUTOMATISCH";
  arten: EinspielArt[];
  bericht: { uhrzeit: string; empfaenger: string[] };
  /** Admins und Mitarbeiter, die den Tagesbericht per Mail bekommen können (nie Investoren oder Hausverwaltungen) */
  moeglicheEmpfaenger: Array<{ id: string; name: string; email: string }>;
};

export async function ladeImportEinstellung(kontext: Kontext): Promise<ImportEinstellung> {
  const [postfach, mandant, mitglieder] = await Promise.all([
    kontext.db.mailPostfach.findFirst({ select: { kennung: true, aktiv: true, modus: true, automatikArten: true } }),
    basisDb.mandant.findUniqueOrThrow({ where: { id: kontext.mandant.id }, select: { tagesberichtUhrzeit: true, tagesberichtEmpfaenger: true } }),
    basisDb.mitgliedschaft.findMany({ where: { mandantId: kontext.mandant.id, rolle: { in: ["ADMIN", "MITARBEITER"] }, benutzer: { aktiv: true } }, orderBy: { benutzer: { name: "asc" } }, select: { benutzer: { select: { id: true, name: true, email: true } } } }),
  ]);
  const moegliche = mitglieder.map((m) => m.benutzer);
  return {
    adresse: postfach ? `${postfach.kennung}@${mailDomain()}` : null,
    aktiv: postfach?.aktiv ?? false,
    eingerichtet: mailDomain() !== STANDARD_MAIL_DOMAIN && !!(process.env.EINGANG_MAIL_SIGNATURSCHLUESSEL || process.env.EINGANG_MAIL_SCHLUESSEL),
    modus: postfach?.modus ?? "AUTOMATISCH",
    arten: postfach ? automatikArtenAus(postfach.automatikArten) : [...AUTOMATIK_ARTEN_STANDARD],
    bericht: { uhrzeit: mandant.tagesberichtUhrzeit, empfaenger: mandant.tagesberichtEmpfaenger.filter((id) => moegliche.some((m) => m.id === id)) },
    moeglicheEmpfaenger: moegliche,
  };
}

/** Modus und erlaubte Arten der Automatik (über `kontext.db`, damit die Änderung im Änderungsprotokoll steht). */
export async function speichereAutomatik(kontext: Kontext, modus: ImportEinstellung["modus"], arten: EinspielArt[]): Promise<boolean> {
  const postfach = await kontext.db.mailPostfach.findFirst({ select: { id: true } });
  if (!postfach) return false;
  await kontext.db.mailPostfach.update({ where: { id: postfach.id }, data: { modus, automatikArten: automatikArtenAus(arten) } });
  return true;
}

export async function speichereTagesbericht(kontext: Kontext, uhrzeit: string, empfaenger: string[]): Promise<void> {
  const vorher = await basisDb.mandant.findUniqueOrThrow({ where: { id: kontext.mandant.id }, select: { tagesberichtUhrzeit: true, tagesberichtEmpfaenger: true } });
  // Nur Admins und Mitarbeiter dieses Mandanten dürfen Empfänger sein.
  const erlaubt = await basisDb.mitgliedschaft.findMany({ where: { mandantId: kontext.mandant.id, benutzerId: { in: empfaenger }, rolle: { in: ["ADMIN", "MITARBEITER"] }, benutzer: { aktiv: true } }, select: { benutzerId: true } });
  const neu = { tagesberichtUhrzeit: uhrzeit, tagesberichtEmpfaenger: erlaubt.map((m) => m.benutzerId).sort() };
  await basisDb.$transaction([
    basisDb.mandant.update({ where: { id: kontext.mandant.id }, data: neu }),
    basisDb.aenderungsprotokoll.create({ data: { mandantId: kontext.mandant.id, benutzerId: kontext.benutzer.id, tabelle: "Mandant", datensatzId: kontext.mandant.id, aktion: "GEAENDERT", alteWerte: vorher, neueWerte: neu } }),
  ]);
}
