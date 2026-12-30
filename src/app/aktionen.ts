"use server";

import { AuthError, CredentialsSignin } from "next-auth";
import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { signIn, signOut } from "@/auth";
import { ANSICHT_COOKIE, getKontext, MANDANT_COOKIE, pruefeZugriff, STAND_COOKIE } from "@/lib/auth/kontext";
import { heute } from "@/lib/datum";
import { gueltigerStand } from "@/lib/stand";
import { startseite } from "@/lib/auth/rechte";
import { konfigurierteAnbieter } from "@/lib/auth/sso";
import { AUSWAHL_OHNE, PORTFOLIO_COOKIE } from "@/lib/auth/auswahl";
import { fuelle, texte } from "@/i18n";
import { restMinuten } from "@/lib/sicherheit/login-sperre";
import { setzeFavorit } from "@/lib/daten/lesezeichen";
import { BEREICH_JE_ART, pfadPasst } from "@/lib/lesezeichen";
import { speichereNavigationswahl } from "@/lib/daten/navigationswahl";
import { speichereDesignwahl, speichereFarbschemawahl } from "@/lib/daten/designwahl";
import { alsDesign, alsFarbschema, FARBSCHEMA_COOKIE, farbschemaAttribut } from "@/lib/farben";
import { NAVIGATIONSARTEN, type Navigationsart } from "@/lib/navigation";

export type AnmeldeStatus = { fehler?: string };

export async function anmelden(_vorher: AnmeldeStatus, formular: FormData): Promise<AnmeldeStatus> {
  try {
    await signIn("credentials", {
      email: formular.get("email"),
      passwort: formular.get("passwort"),
      redirectTo: "/",
    });
  } catch (fehler) {
    if (fehler instanceof CredentialsSignin && fehler.code.startsWith("gesperrt_")) {
      return { fehler: fuelle(texte().login.gesperrt, { minuten: restMinuten(new Date(Number(fehler.code.slice(9))), new Date()) }) };
    }
    if (fehler instanceof AuthError) return { fehler: texte().login.fehler };
    throw fehler; // Umleitung nach erfolgreicher Anmeldung
  }
  return {};
}

/** Anmeldung über das Firmenkonto; nur konfigurierte Anbieter. */
export async function ssoAnmelden(anbieter: string) {
  if (!konfigurierteAnbieter().some((a) => a.id === anbieter)) redirect("/login?error=Configuration");
  await signIn(anbieter, { redirectTo: "/" });
}

export async function abmelden() {
  (await cookies()).delete(MANDANT_COOKIE);
  (await cookies()).delete(ANSICHT_COOKIE);
  (await cookies()).delete(STAND_COOKIE);
  await signOut({ redirectTo: "/login" });
}

export async function mandantWechseln(formular: FormData) {
  const mandantId = String(formular.get("mandantId") ?? "");
  const kontext = await getKontext();
  const ziel = kontext.mandanten.find((m) => m.id === mandantId);
  if (!ziel) throw new Error("Kein Zugriff auf diesen Mandanten");

  (await cookies()).delete(ANSICHT_COOKIE);
  (await cookies()).set(MANDANT_COOKIE, mandantId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  });
  redirect(startseite(ziel.rolle));
}

/** Setzt die Portfolio-Auswahl (Generalübersicht, ein Portfolio oder "ohne") und kehrt zur Seite zurück. */
export async function portfolioWaehlen(formular: FormData) {
  const kontext = await getKontext();
  const wert = String(formular.get("portfolio") ?? "");
  const zurueck = String(formular.get("zurueck") ?? "/");
  const gueltig =
    wert === "" || wert === AUSWAHL_OHNE || (await kontext.db.portfolio.findFirst({ where: { id: wert }, select: { id: true } })) !== null;
  const speicher = await cookies();
  if (!gueltig || wert === "") speicher.delete(PORTFOLIO_COOKIE);
  else {
    speicher.set(PORTFOLIO_COOKIE, `${kontext.mandant.id}|${wert}`, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
    });
  }
  // Nur Pfade innerhalb der App, keine fremden Ziele.
  redirect(zurueck.startsWith("/") && !zurueck.startsWith("//") ? zurueck : "/");
}

/**
 * Stichtags-Ansicht „Stand zum“: merkt den gewählten Tag (nur Vergangenheit) und kehrt zur Seite zurück.
 * Heute, die Zukunft oder eine ungültige Eingabe beenden die Stichtags-Ansicht. Ändert keine Daten.
 */
export async function standWaehlen(formular: FormData) {
  await getKontext();
  const roh = String(formular.get("schnell") ?? formular.get("stand") ?? "");
  const zurueck = String(formular.get("zurueck") ?? "/");
  const stand = gueltigerStand(roh, heute());
  const speicher = await cookies();
  if (!stand) speicher.delete(STAND_COOKIE);
  else speicher.set(STAND_COOKIE, stand, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" });
  redirect(zurueck.startsWith("/") && !zurueck.startsWith("//") ? zurueck : "/");
}

/** Favorit einer Detailseite setzen oder entfernen. Prüft das Leserecht für die Art der Seite. */
export async function favoritSetzen(art: string, pfad: string, titel: string, favorit: boolean): Promise<void> {
  if (!pfadPasst(art, pfad)) return;
  const kontext = await pruefeZugriff(BEREICH_JE_ART[art]);
  await setzeFavorit(kontext, { art, pfad, titel: titel.slice(0, 200) }, favorit);
}

/**
 * Schalter „Navigation: Reiter / Seitenleiste / Arbeitsbereiche“: merkt die Wahl je Benutzer und zeigt die Seite sofort neu an.
 * Ändert keine Daten und keine Adressen; jeder angemeldete Benutzer darf für sich umschalten.
 */
export async function navigationWaehlen(art: string): Promise<void> {
  const kontext = await getKontext();
  if (!NAVIGATIONSARTEN.includes(art as Navigationsart)) return;
  await speichereNavigationswahl(kontext, art as Navigationsart);
  refresh();
}

/**
 * Design (Klassisch, Modern, Warm) im Menü „Theme“ oben rechts: merkt die Wahl je Benutzer und zeigt die Seite
 * sofort neu an. Ändert nur das Aussehen, keine Daten, Zahlen oder Adressen; jeder angemeldete Benutzer darf für sich umschalten.
 */
export async function designWaehlen(art: string): Promise<void> {
  const kontext = await getKontext();
  const design = alsDesign(art);
  if (!design) return;
  await speichereDesignwahl(kontext, design);
  refresh();
}

/**
 * Farbschema (hell, dunkel, automatisch) im Menü „Theme“ oben rechts: merkt die Wahl je Benutzer und spiegelt
 * sie im Cookie `farbschema` (damit <html> und die Anmeldeseite ohne Datenbank passend erscheinen).
 * Ändert nur das Aussehen, keine Daten oder Zahlen; jeder angemeldete Benutzer darf für sich umschalten.
 */
export async function farbschemaWaehlen(art: string): Promise<void> {
  const kontext = await getKontext();
  const farbschema = alsFarbschema(art);
  if (!farbschema) return;
  await speichereFarbschemawahl(kontext, farbschema);
  (await cookies()).set(FARBSCHEMA_COOKIE, farbschemaAttribut(farbschema), { sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 400 });
  refresh();
}
