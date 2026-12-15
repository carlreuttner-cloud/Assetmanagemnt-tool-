"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { fuelle, texte } from "@/i18n";
import { pruefeBezug, pruefeSichtbar } from "@/lib/auth/datensatz";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { ANALYSE_ARTEN, BERICHT_FORMEN, EMPFAENGER, kompaktSeiten, mitForm, standardGliederung, VERGLEICHE } from "@/lib/analyse/arten";
import { vergleicheEndfassung } from "@/lib/analyse/endfassung";
import { bearbeiteterText } from "@/lib/analyse/ki";
import type { BerichtInhalt } from "@/lib/bericht";
import { speichere } from "@/lib/dateispeicher";
import { baueAnalyse, schreibeAbschnittText } from "@/lib/daten/analyse";
import { alsDbDatum, heute, istIsoDatum } from "@/lib/datum";
import { EingabeFehler, formularLeser, fuehreAus, type AktionsErgebnis } from "@/lib/formular";
import { docxZeilen } from "@/lib/vorlagen";
import { entpackeZip } from "@/lib/zip";

const MAX_ENDFASSUNG_MB = 30;

async function schreibKontext() {
  const kontext = await pruefeZugriff("berichte", "schreiben");
  await sichtbarkeit(kontext);
  return { kontext, db: kontext.db, t: texte(kontext.mandant.sprache) };
}

/** Analyse im Entwurf, sichtbar für den Benutzer, mit allen Gesellschaften im Datenumfang. */
async function analyseEntwurf(id: string) {
  const { kontext, db, t } = await schreibKontext();
  const b = await db.bericht.findFirst({ where: { id }, select: { id: true, status: true, inhalt: true } });
  if (!b) throw new EingabeFehler(t.berichtswesen.nichtGefunden);
  await pruefeSichtbar(kontext, "bericht", id);
  const inhalt = b.inhalt as unknown as BerichtInhalt;
  if (inhalt.version !== 2 || !inhalt.analyse || !inhalt.fakten) throw new EingabeFehler(t.fehler.unbekannt);
  for (const g of inhalt.analyse.gesellschaften) await pruefeBezug(kontext, { gesellschaftId: g.id });
  if (b.status !== "ENTWURF") throw new EingabeFehler(t.berichtswesen.nurEntwurf);
  return { kontext, db, t, bericht: { id: b.id, inhalt } };
}

/**
 * Erstellt eine Analyse: prüft die Auswahl, merkt die Gliederung je Art, rechnet und friert den Inhalt
 * ein und öffnet die Vorschau, die dort die Texte je Abschnitt schreiben lässt.
 */
export async function analyseErstellen(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  let neu: string | null = null;
  const ergebnis = await fuehreAus(async () => {
    const { kontext, db, t } = await schreibKontext();
    const tf = t.analysen.fenster;
    const f = formularLeser(fd, kontext.mandant.sprache);
    const art = f.auswahl("art", tf.art, ANALYSE_ARTEN);
    const gesellschaftIds = [...new Set(f.alle("gesellschaft").filter(Boolean))];
    if (gesellschaftIds.length === 0) throw new EingabeFehler(tf.keineGesellschaft);
    for (const gesellschaftId of gesellschaftIds) await pruefeBezug(kontext, { gesellschaftId });
    const von = f.pflicht("von", tf.zeitraumVon);
    const bis = f.pflicht("bis", tf.zeitraumBis);
    if (!istIsoDatum(von) || !istIsoDatum(bis) || von > bis || bis > heute()) throw new EingabeFehler(tf.zeitraumFalsch);
    const vergleich = f.auswahl("vergleich", tf.vergleich, VERGLEICHE);
    const empfaenger = f.auswahl("empfaenger", tf.empfaenger, EMPFAENGER);
    // Jahres- und Halbjahresbericht: Form wählbar, ohne Angabe Kompakt (Standard)
    const form = mitForm(art) ? (BERICHT_FORMEN.find((x) => x === f.text("form")) ?? "KOMPAKT") : "AUSFUEHRLICH";
    const erlaubt = new Set<string>(form === "KOMPAKT" ? kompaktSeiten(art) : standardGliederung(art));
    const gliederung = [...new Set(f.alle("gliederung").filter((x) => erlaubt.has(x)))];
    if (gliederung.length === 0 && form !== "KOMPAKT") throw new EingabeFehler(tf.keinAbschnitt);
    const wordVorlageId = f.text("wordVorlageId");
    if (wordVorlageId) {
      const v = await db.berichtsvorlage.findFirst({ where: { id: wordVorlageId, format: "DOCX", status: "AKTIV" }, select: { id: true } });
      if (!v) throw new EingabeFehler(t.vorlagen.fehler.nichtGefunden);
      await pruefeSichtbar(kontext, "berichtsvorlage", v.id);
    }
    // Gewählte Abschnitte und ihre Reihenfolge je Mandant und Art merken (nur die ausführliche Form; die Kompaktform hat einen festen Seitenplan)
    if (form !== "KOMPAKT")
      await db.analysevorgabe.upsert({
        where: { mandantId_art: { mandantId: kontext.mandant.id, art } },
        create: { art, gliederung } as never,
        update: { gliederung },
      });

    const inhalt = await baueAnalyse(kontext, {
      art,
      gesellschaftIds,
      zeitraum: { von, bis },
      vergleich,
      empfaenger,
      gliederung,
      wuensche: (f.text("wuensche") ?? "").slice(0, 2000) || null,
      mieternamen: f.text("mieternamen") === "ja",
      wordVorlageId,
      form,
      herleitungAnhang: form === "KOMPAKT" && f.text("herleitungAnhang") === "ja",
    });
    const b = await db.bericht.create({
      data: {
        art,
        gesellschaftId: gesellschaftIds.length === 1 ? gesellschaftIds[0] : null,
        geschaeftsjahr: inhalt.geschaeftsjahr,
        stichtag: alsDbDatum(inhalt.stichtag),
        titel: `${inhalt.titel} ${inhalt.umfang}`,
        inhalt: inhalt as never,
        erstelltVonId: kontext.benutzer.id,
        erstelltVonName: kontext.benutzer.name,
      } as never,
      select: { id: true },
    });
    neu = b.id;
  });
  if (neu) redirect(`/berichte/archiv/${neu}?texte=neu`);
  return ergebnis;
}

/** Schreibt den Text eines Abschnitts (KI bzw. Beispieltext ohne KI); optional mit Wunsch. */
export async function analyseTextSchreiben(id: string, abschnitt: string, wunsch: string | null): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, t, bericht } = await analyseEntwurf(id);
    await schreibeAbschnittText(kontext, bericht, abschnitt, wunsch?.trim().slice(0, 500) || null);
    return { ok: t.allgemein.gespeichert };
  });
}

/** Formular „Neu schreiben“ mit Wunsch. */
export async function analyseTextNeu(id: string, abschnitt: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  const ergebnis = await analyseTextSchreiben(id, abschnitt, formularLeser(fd).text("wunsch"));
  if (ergebnis.ok) refresh();
  return ergebnis;
}

/** „Selbst bearbeiten“: Text mit Verweisen speichern; die Prüfung läuft erneut. */
export async function analyseTextSpeichern(id: string, abschnitt: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db, t, bericht } = await analyseEntwurf(id);
    if (!bericht.inhalt.abschnitte.some((a) => a.id === abschnitt)) throw new EingabeFehler(t.fehler.unbekannt);
    const roh = formularLeser(fd, kontext.mandant.sprache).text("text") ?? "";
    const { text, geprueft } = bearbeiteterText(roh, bericht.inhalt.fakten!);
    if (!text) throw new EingabeFehler(t.analysen.vorschau.leer);
    const vorher = await db.analysetext.findFirst({ where: { berichtId: id, abschnitt }, select: { bestaetigt: true, modell: true, demo: true } });
    const daten = {
      text,
      geprueft: geprueft as never,
      // Bestätigungen gelten nur für Zahlen, die noch im Text stehen
      bestaetigt: (vorher?.bestaetigt ?? []).filter((z) => geprueft.fremdeZahlen.includes(z)),
      bearbeitetVonName: kontext.benutzer.name,
      bearbeitetAm: new Date(),
    };
    await db.analysetext.upsert({
      where: { berichtId_abschnitt: { berichtId: id, abschnitt } },
      create: { berichtId: id, abschnitt, modell: kontext.benutzer.name, demo: false, ...daten } as never,
      update: daten,
    });
    refresh();
    return { ok: t.allgemein.gespeichert };
  });
}

/** Bestätigt eine fremde Zahl im Text eines Abschnitts (bewusst so gewollt). */
export async function analyseZahlBestaetigen(id: string, abschnitt: string, zahl: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { db, t } = await analyseEntwurf(id);
    const text = await db.analysetext.findFirst({ where: { berichtId: id, abschnitt }, select: { id: true, geprueft: true, bestaetigt: true } });
    const fremd = ((text?.geprueft ?? {}) as { fremdeZahlen?: string[] }).fremdeZahlen ?? [];
    if (!text || !fremd.includes(zahl)) throw new EingabeFehler(t.fehler.unbekannt);
    await db.analysetext.update({ where: { id: text.id }, data: { bestaetigt: [...new Set([...text.bestaetigt, zahl])] } });
    refresh();
    return { ok: t.allgemein.gespeichert };
  });
}

/** Lädt die in Word überarbeitete Endfassung als neue Version hoch und vergleicht ihre Zahlen. */
export async function endfassungHochladen(id: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db, t, bericht } = await analyseEntwurf(id);
    const tv = t.analysen.vorschau;
    const datei = fd.get("datei");
    if (!(datei instanceof File) || datei.size === 0) throw new EingabeFehler(tv.endfassungNurDocx);
    if (datei.size > MAX_ENDFASSUNG_MB * 1024 * 1024) throw new EingabeFehler(fuelle(tv.endfassungZuGross, { mb: MAX_ENDFASSUNG_MB }));
    const daten = new Uint8Array(await datei.arrayBuffer());
    let dateien: Map<string, Uint8Array>;
    try {
      dateien = entpackeZip(daten);
    } catch {
      throw new EingabeFehler(tv.endfassungNurDocx);
    }
    if (!dateien.has("word/document.xml")) throw new EingabeFehler(tv.endfassungNurDocx);
    const vergleich = vergleicheEndfassung(docxZeilen(dateien), bericht.inhalt);
    const pfad = await speichere(kontext.mandant.id, "endfassungen", "docx", daten);
    const letzte = await db.berichtsfassung.findFirst({ where: { berichtId: id }, orderBy: { version: "desc" }, select: { version: true } });
    await db.berichtsfassung.create({
      data: {
        berichtId: id,
        version: (letzte?.version ?? 0) + 1,
        dateiname: datei.name.replace(/[\\/:*?"<>|]/g, " ").slice(0, 200) || "endfassung.docx",
        speicherPfad: pfad,
        groesse: datei.size,
        vergleich: vergleich as never,
        hochgeladenVon: kontext.benutzer.name,
      } as never,
    });
    refresh();
    return { ok: vergleich.fremd.length || vergleich.fehlend.length ? t.allgemein.gespeichert : tv.endfassungGleich };
  });
}
