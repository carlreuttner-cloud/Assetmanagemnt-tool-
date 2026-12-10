"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { fuelle, texte } from "@/i18n";
import { pruefeBezug } from "@/lib/auth/datensatz";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { ladeLieferungen, speichereErwartungen } from "@/lib/daten/lieferungen";
import { EingabeFehler, fuehreAus, type AktionsErgebnis } from "@/lib/formular";
import { formatierer } from "@/lib/format";
import { datumFormat } from "@/lib/intl";
import { LIEFER_ARTEN, erinnerungsMail, monatsAnfang } from "@/lib/lieferungen";
import { neuerSchluessel } from "@/lib/upload-link";

/** Upload-Link der Erinnerung: 30 Tage gültig */
const UPLOAD_TAGE = 30;

/** Erwartungen je Haus und Art für eine Hausverwaltung speichern (Haken = wird erwartet). */
export async function erwartungenSpeichern(hausverwaltungId: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const kontext = await pruefeZugriff("einspielen", "schreiben");
    const t = texte(kontext.mandant.sprache).lieferungen;
    // Nur Häuser, die der Benutzer bei dieser Hausverwaltung sieht
    const hv = (await ladeLieferungen(kontext, { nurHv: hausverwaltungId })).hausverwaltungen[0];
    if (!hv) throw new EingabeFehler(t.nichtGefunden);
    for (const h of hv.haeuser) await pruefeBezug(kontext, { hausId: h.id });
    const wahl = hv.haeuser.flatMap((h) => LIEFER_ARTEN.map((art) => ({ hausId: h.id, art, noetig: fd.get(`${h.id}:${art}`) === "on" })));
    await speichereErwartungen(kontext, hv.id, wahl);
    refresh();
    return { ok: t.erwartungGespeichert };
  });
}

/**
 * „Erinnerung schreiben“: legt einen Mail-Entwurf an die Hausverwaltung an (fehlende Lieferungen, Upload-Link)
 * und öffnet ihn. Verschickt wird hier nichts; das geschieht erst mit „Senden“ im Entwurf.
 */
export async function erinnerungSchreiben(hausverwaltungId: string): Promise<AktionsErgebnis> {
  let ziel = "";
  const ergebnis = await fuehreAus(async () => {
    const kontext = await pruefeZugriff("einspielen");
    const t = texte(kontext.mandant.sprache);
    const tl = t.lieferungen;
    const sicht = await sichtbarkeit(kontext);
    // Wie der Mailversand: Mieter bearbeiten + Hausverwaltungsdetails; Entwürfe ohne Mietverhältnis sieht nur, wer den ganzen Bestand sieht
    if (!darf(kontext.rechte, "mieter", "schreiben") || !kontext.rechte.hausverwaltungsdetails || sicht.hausIds !== "alle") throw new EingabeFehler(tl.erinnerungKeinRecht);
    const hv = (await ladeLieferungen(kontext, { nurHv: hausverwaltungId })).hausverwaltungen[0];
    if (!hv) throw new EingabeFehler(tl.nichtGefunden);
    if (hv.fehlend.length === 0) throw new EingabeFehler(tl.erinnerungNichtsFehlt);

    // Upload-Link nur mit dem Recht, Dokumente anzunehmen; sonst bittet der Entwurf um Antwort per E-Mail
    let uploadUrl: string | null = null;
    const gueltigBis = new Date();
    gueltigBis.setDate(gueltigBis.getDate() + UPLOAD_TAGE);
    gueltigBis.setHours(23, 59, 59, 0);
    if (darf(kontext.rechte, "dokumente", "schreiben")) {
      const s = neuerSchluessel();
      await kontext.db.uploadLink.create({ data: { name: fuelle(tl.uploadName, { hausverwaltung: hv.name }).slice(0, 120), absenderArt: "HAUSVERWALTUNG", schluesselHash: s.hash, schluesselEnde: s.ende, gueltigBis, erstelltVonId: kontext.benutzer.id } as never });
      let basis = process.env.APP_URL?.replace(/\/+$/, "");
      if (!basis) {
        const h = await headers();
        const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
        basis = `${h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")}://${host}`;
      }
      uploadUrl = `${basis}/hochladen/${s.schluessel}`;
    }
    const f = formatierer(kontext.mandant);
    const monat = datumFormat(kontext.mandant.sprache, { month: "long", year: "numeric", timeZone: "UTC" });
    const mail = erinnerungsMail(
      { hausverwaltung: hv.name, ansprechpartner: hv.ansprechpartner, fehlend: hv.fehlend, uploadUrl, gueltigBis: f.datum(gueltigBis), absender: kontext.benutzer.name, mandant: kontext.mandant.name, monatText: (m) => monat.format(new Date(`${monatsAnfang(m)}T00:00:00Z`)) },
      { ...tl.mail, arten: tl.arten },
    );
    const m = await kontext.db.mailversand.create({
      data: { anlass: "LIEFERUNG", an: hv.email ?? "", betreff: mail.betreff.slice(0, 300), text: mail.text.slice(0, 20_000), hausverwaltungId: hv.id, mietverhaeltnisIds: [], erstelltVon: kontext.benutzer.name } as never,
      select: { id: true },
    });
    ziel = `/mailversand/${m.id}`;
  });
  if (ergebnis.fehler || !ziel) return ergebnis;
  redirect(ziel);
}
