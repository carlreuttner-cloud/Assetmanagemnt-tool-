"use server";

import { refresh } from "next/cache";
import { texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { speichereNavigationVoreinstellung } from "@/lib/daten/navigationswahl";
import { speichereDesignVoreinstellung, speichereFarbschemaVoreinstellung } from "@/lib/daten/designwahl";
import { DESIGNS, FARBSCHEMATA } from "@/lib/farben";
import { EingabeFehler, fuehreAus, formularLeser, type AktionsErgebnis } from "@/lib/formular";
import { speichereAutomatik, speichereTagesbericht } from "@/lib/daten/import-adresse";
import { AUTOMATIK_ARTEN_WAEHLBAR } from "@/lib/einspielen/automatik";
import { istUhrzeit } from "@/lib/tagesbericht";
import { NAVIGATIONSARTEN } from "@/lib/navigation";

/** Voreinstellung der Navigation für den Mandanten speichern (nur mit Schreibrecht der Benutzerverwaltung). */
export async function navigationVoreinstellungSpeichern(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const kontext = await pruefeZugriff("benutzerverwaltung", "schreiben");
    const t = texte(kontext.mandant.sprache).navigationsart;
    const art = formularLeser(fd, kontext.mandant.sprache).auswahl("navigation", t.voreinstellung, NAVIGATIONSARTEN);
    await speichereNavigationVoreinstellung(kontext, art);
    refresh();
    return { ok: t.gespeichert };
  });
}

/** Voreinstellung des Designs für den Mandanten speichern (nur mit Schreibrecht der Benutzerverwaltung). */
export async function designVoreinstellungSpeichern(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const kontext = await pruefeZugriff("benutzerverwaltung", "schreiben");
    const t = texte(kontext.mandant.sprache).design;
    const design = formularLeser(fd, kontext.mandant.sprache).auswahl("design", t.voreinstellung, DESIGNS);
    await speichereDesignVoreinstellung(kontext, design);
    refresh();
    return { ok: t.gespeichert };
  });
}

/** Voreinstellung des Farbschemas (hell, dunkel, automatisch) für den Mandanten speichern (nur mit Schreibrecht der Benutzerverwaltung). */
export async function farbschemaVoreinstellungSpeichern(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const kontext = await pruefeZugriff("benutzerverwaltung", "schreiben");
    const t = texte(kontext.mandant.sprache).farbschema;
    const farbschema = formularLeser(fd, kontext.mandant.sprache).auswahl("farbschema", t.voreinstellung, FARBSCHEMATA);
    await speichereFarbschemaVoreinstellung(kontext, farbschema);
    refresh();
    return { ok: t.gespeichert };
  });
}

/**
 * „Nur vorschlagen“ oder „Automatisch übernehmen, wenn sicher“ und die dafür erlaubten Arten. Eigenes Einzelrecht
 * („Automatik einschalten“), getrennt vom Einspielen und von der Benutzerverwaltung.
 */
export async function importAutomatikSpeichern(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const kontext = await pruefeZugriff("importAutomatik", "schreiben");
    const t = texte(kontext.mandant.sprache).importAdresse;
    const modus = formularLeser(fd, kontext.mandant.sprache).auswahl("modus", t.modusTitel, ["NUR_VORSCHLAGEN", "AUTOMATISCH"] as const);
    const arten = AUTOMATIK_ARTEN_WAEHLBAR.filter((a) => fd.get(`art:${a}`) === "on");
    if (!(await speichereAutomatik(kontext, modus, [...arten]))) throw new EingabeFehler(t.keine);
    refresh();
    return { ok: t.gespeichert };
  });
}

/** Uhrzeit und Mail-Empfänger des Tagesberichts (nur Admins und Mitarbeiter des Mandanten). */
export async function tagesberichtSpeichern(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const kontext = await pruefeZugriff("benutzerverwaltung", "schreiben");
    const t = texte(kontext.mandant.sprache).importAdresse;
    const uhrzeit = String(fd.get("uhrzeit") ?? "").trim();
    if (!istUhrzeit(uhrzeit)) throw new EingabeFehler(t.berichtUhrzeitFehler);
    const empfaenger = [...fd.keys()].filter((k) => k.startsWith("an:") && fd.get(k) === "on").map((k) => k.slice(3));
    await speichereTagesbericht(kontext, uhrzeit, empfaenger);
    refresh();
    return { ok: t.gespeichert };
  });
}
