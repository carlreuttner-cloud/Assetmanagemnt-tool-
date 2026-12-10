"use server";

import { notFound } from "next/navigation";
import { refresh } from "next/cache";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import type { Kontext } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { fordereAbgleichAn, loeschePostfach, setzePostfachAktiv, speicherePostfach, testeVerbindung } from "@/lib/daten/team-postfach";
import { EingabeFehler, fuehreAus, type AktionsErgebnis } from "@/lib/formular";
import { GeheimnisFehler, geheimnisEingerichtet } from "@/lib/geheimnis";
import { ordnerAusnahmenAus } from "@/lib/team-postfach/ordner";
import { PostfachFehler, type Zugang } from "@/lib/team-postfach/typen";
import { istUhrzeit } from "@/lib/tagesbericht";

/** Postfach einrichten: eigenes Einzelrecht und zusätzlich nur für die Grundrolle Admin. */
async function adminKontext() {
  const kontext = await pruefeZugriff("teamPostfach", "schreiben");
  if (kontext.rolle !== "ADMIN") notFound();
  return kontext;
}

/** Das Postfach muss zum Mandanten gehören (`kontext.db` sieht nur dessen Zeilen); es hat keinen Bezug zu Haus oder Gesellschaft. */
async function eigenes(kontext: Kontext, id: string) {
  if (!(await kontext.db.teamPostfach.findFirst({ where: { id }, select: { id: true } }))) notFound();
}

const text = (fd: FormData, name: string) => String(fd.get(name) ?? "").trim();

/** Zugangsdaten aus dem Formular; null, wenn alle Felder des Anbieters leer sind (gespeicherte behalten). */
function zugangAus(fd: FormData, anbieter: Zugang["anbieter"], fehlt: string): Zugang | null {
  const felder = anbieter === "MICROSOFT" ? ["verzeichnisId", "anwendungId", "geheimnis"] : anbieter === "GOOGLE" ? ["clientId", "clientGeheimnis", "erneuerungsToken"] : ["host", "benutzer", "passwort"];
  const werte = felder.map((f) => text(fd, f));
  if (werte.every((w) => !w)) return null;
  if (werte.some((w) => !w)) throw new EingabeFehler(fehlt);
  if (anbieter === "MICROSOFT") return { anbieter, daten: { verzeichnisId: werte[0], anwendungId: werte[1], geheimnis: werte[2] } };
  if (anbieter === "GOOGLE") return { anbieter, daten: { clientId: werte[0], clientGeheimnis: werte[1], erneuerungsToken: werte[2] } };
  const port = Number(text(fd, "port") || 993);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new EingabeFehler(fehlt);
  return { anbieter, daten: { host: werte[0], port, tls: fd.get("ohneTls") !== "on", benutzer: werte[1], passwort: werte[2] } };
}

export async function postfachSpeichern(id: string | null, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const kontext = await adminKontext();
    const t = texte(kontext.mandant.sprache).teamPostfach;
    if (id) await eigenes(kontext, id);
    if (!geheimnisEingerichtet()) throw new EingabeFehler(t.schluesselFehlt);
    const anbieter = text(fd, "anbieter");
    if (anbieter !== "MICROSOFT" && anbieter !== "GOOGLE" && anbieter !== "IMAP") throw new EingabeFehler(t.zugangFehlt);
    const adresse = text(fd, "adresse");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adresse) && !(anbieter === "IMAP" && adresse.includes("@"))) throw new EingabeFehler(t.adresseFehler);
    const uhrzeit = text(fd, "uhrzeit");
    if (!istUhrzeit(uhrzeit)) throw new EingabeFehler(t.uhrzeitFehler);
    // Automatik einschalten ist ein eigenes Einzelrecht; ohne es bleibt es bei „Nur vorschlagen“ bzw. beim bisherigen Wert
    const gewuenscht = text(fd, "modus") === "AUTOMATISCH" ? "AUTOMATISCH" : "NUR_VORSCHLAGEN";
    const bisher = id ? (await kontext.db.teamPostfach.findFirstOrThrow({ where: { id }, select: { modus: true } })).modus : "NUR_VORSCHLAGEN";
    const modus = darf(kontext.rechte, "importAutomatik", "schreiben") ? gewuenscht : gewuenscht === "NUR_VORSCHLAGEN" ? gewuenscht : bisher;
    const zugang = zugangAus(fd, anbieter, t.zugangFehlt);
    if (!id && !zugang) throw new EingabeFehler(t.zugangFehlt);
    await speicherePostfach(kontext, id, { anbieter, adresse, uhrzeit, modus, ordnerAusnahmen: ordnerAusnahmenAus(text(fd, "ausnahmen")), zugang });
    refresh();
    return { ok: t.gespeichert };
  });
}

export async function postfachTesten(id: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const kontext = await adminKontext();
    const t = texte(kontext.mandant.sprache).teamPostfach;
    await eigenes(kontext, id);
    try {
      const ordner = await testeVerbindung(kontext, id);
      const an = ordner.filter((o) => !o.ausgenommen).map((o) => o.name);
      const aus = ordner.filter((o) => o.ausgenommen).map((o) => o.name);
      return { ok: fuelle(t.testOk, { anzahl: an.length, ordner: an.slice(0, 40).join(", ") || t.keineOrdner, aus: aus.slice(0, 40).join(", ") || t.keineOrdner }) };
    } catch (e) {
      // Fehlertexte ohne Zugangsdaten
      if (e instanceof PostfachFehler) throw new EingabeFehler(t.fehler[e.grund]);
      if (e instanceof GeheimnisFehler) throw new EingabeFehler(t.fehler[e.grund]);
      throw new EingabeFehler(t.fehler.sonst);
    }
  });
}

export async function postfachJetzt(id: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const kontext = await adminKontext();
    await eigenes(kontext, id);
    await fordereAbgleichAn(kontext, id);
    refresh();
    return { ok: texte(kontext.mandant.sprache).teamPostfach.jetztOk };
  });
}

export async function postfachAktiv(id: string, aktiv: boolean): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const kontext = await adminKontext();
    await eigenes(kontext, id);
    await setzePostfachAktiv(kontext, id, aktiv);
    refresh();
    return { ok: texte(kontext.mandant.sprache).teamPostfach.gespeichert };
  });
}

export async function postfachLoeschen(id: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const kontext = await adminKontext();
    await eigenes(kontext, id);
    await loeschePostfach(kontext, id);
    refresh();
    return { ok: texte(kontext.mandant.sprache).teamPostfach.geloescht };
  });
}
