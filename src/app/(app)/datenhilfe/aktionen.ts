"use server";

import { createHash } from "node:crypto";
import { refresh } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { fuelle, texte, type Texte } from "@/i18n";
import { pruefeZugriff, type Kontext } from "@/lib/auth/kontext";
import { fuehreImportDurch } from "@/lib/daten/importvorgang";
import { darf } from "@/lib/auth/rechte";
import { eingabeQuelle } from "@/lib/bearbeiten";
import { DOKUMENT_TYPEN, MAX_DOKUMENT_MB, dokumentTypAusInhalt, pfadAufDisk, speichere } from "@/lib/dateispeicher";
import { ladeHilfeZiel, saldoBelegAus, speichereNachtrag, type HilfeZielObjekt, type SaldoBeleg } from "@/lib/daten/datenhilfe";
import { hilfeEintrag, istHilfeFeld, type HilfeFeld } from "@/lib/datenhilfe";
import { alsDbDatum, heute, type IsoDatum } from "@/lib/datum";
import { erkenneText } from "@/lib/dokument-text";
import { formatierer } from "@/lib/format";
import { EingabeFehler, formularLeser, fuehreAus, type AktionsErgebnis } from "@/lib/formular";
import { dezimal, type Decimal } from "@/lib/geld";
import { KI_MODELL, KiFehler, fuehreZahlausleseDurch, kiModus } from "@/lib/ki-claude";
import { demoZahl, pruefeZahl, type GepruefteZahl } from "@/lib/zahlauslese";

const BELEGE: readonly SaldoBeleg[] = ["KONTOAUSZUG", "BANKBESTAETIGUNG", "JAHRESABSCHLUSS", "SONSTIGE"];

/** Recht „schreiben“ im Bereich des Felds und Objekt im Datenumfang. */
async function schreibZiel(feld: string, id: string) {
  if (!istHilfeFeld(feld)) notFound();
  const kontext = await pruefeZugriff(hilfeEintrag(feld).bereich, "schreiben");
  const ziel = await ladeHilfeZiel(kontext, feld, id);
  return { kontext, ziel, t: texte(kontext.mandant.sprache), f: formatierer(kontext.mandant) };
}

/** Liest einen eingegebenen Wert im Typ des Felds. */
function leseWert(feld: HilfeFeld, fd: FormData, sprache: string, t: Texte): Decimal | IsoDatum {
  const e = hilfeEintrag(feld);
  const lies = formularLeser(fd, sprache);
  const label = t.datenhilfe.felder[feld];
  if (e.typ === "datum") return lies.datum("wert", label);
  const d = e.typ === "prozent" ? lies.prozent("wert", label) : lies.betrag("wert", label);
  if (d.isNegative() && e.typ !== "prozent") throw new EingabeFehler(fuelle(t.bearbeiten.negativ, { feld: label }));
  if (e.typ !== "prozent" && d.isZero()) throw new EingabeFehler(fuelle(t.fehler.pflichtfeld, { feld: label }));
  return d;
}

/** „Selbst eingeben“: Wert mit Quelle „Eingabe am … durch …“ an der Quelle speichern. */
export async function selbstEingeben(feld: string, id: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, ziel, t, f } = await schreibZiel(feld, id);
    const e = hilfeEintrag(ziel.feld);
    if (e.ziel.art === "erfassung") throw new EingabeFehler(t.datenhilfe.zurErfassung);
    const lies = formularLeser(fd, kontext.mandant.sprache);
    const wert = leseWert(ziel.feld, fd, kontext.mandant.sprache, t);
    const stichtag = e.mitStichtag ? lies.datum("stichtag", t.datenhilfe.stichtag) : null;
    if (stichtag && stichtag > heute()) throw new EingabeFehler(fuelle(t.fehler.datum, { feld: t.datenhilfe.stichtag }));
    const beleg = e.ziel.art === "saldo" ? lies.auswahl("beleg", t.datenhilfe.belegart, BELEGE) : undefined;
    const quelle = eingabeQuelle(t, f.datumZeit(new Date()), kontext.benutzer.name);
    await speichereNachtrag(kontext, ziel, { wert, stichtag, quelle, beleg });
    refresh();
    return { ok: t.datenhilfe.gespeichert };
  });
}

/** Legt eine hochgeladene Datei als bestätigtes Dokument am Objekt ab (oder nimmt das vorhandene gleiche Dokument). */
async function legeDokumentAn(kontext: Kontext, ziel: HilfeZielObjekt, datei: File, t: Texte): Promise<string> {
  const e = hilfeEintrag(ziel.feld);
  const daten = new Uint8Array(await datei.arrayBuffer());
  if (daten.length > MAX_DOKUMENT_MB * 1024 * 1024) throw new EingabeFehler(t.dateien.zuGross.replace("{mb}", String(MAX_DOKUMENT_MB)));
  const mimeType = dokumentTypAusInhalt(daten);
  if (!mimeType) throw new EingabeFehler(t.dateien.falscherTyp);
  const pruefsumme = createHash("sha256").update(daten).digest("hex");
  const db = kontext.db;
  const gleich = await db.dokument.findFirst({ where: { pruefsumme, ...ziel.dokumentBezug }, select: { id: true } });
  if (gleich) return gleich.id;
  const speicherPfad = await speichere(kontext.mandant.id, "dokumente", DOKUMENT_TYPEN[mimeType], daten);
  let text = { quelle: "KEINE" as "PDF_TEXT" | "OCR" | "KEINE", seiten: [] as string[], seitenAnzahl: null as number | null, hinweis: null as string | null };
  try {
    text = await erkenneText(pfadAufDisk(speicherPfad), mimeType);
  } catch (fehler) {
    console.error("Texterkennung beim Nachtragen fehlgeschlagen", fehler);
  }
  const dok = await db.dokument.create({
    data: {
      titel: fuelle(t.datenhilfe.dokumentTitel, { kategorie: e.kategorie, objekt: ziel.name }).slice(0, 300),
      kategorie: e.kategorie,
      speicherPfad,
      dateiname: (datei.name || "Dokument").slice(0, 255),
      mimeType,
      groesseBytes: daten.length,
      pruefsumme,
      bestaetigt: true,
      textQuelle: text.quelle,
      textHinweis: text.hinweis,
      seitenAnzahl: text.seitenAnzahl,
      hochgeladenVonId: kontext.benutzer.id,
      absenderArt: e.inhaber[0],
      ...ziel.dokumentBezug,
    } as never,
    select: { id: true },
  });
  if (text.seiten.length)
    await db.dokumentSeite.createMany({ data: text.seiten.map((s, i) => ({ dokumentId: dok.id, nummer: i + 1, text: s.replace(/\u0000/g, "") })) as never });
  return dok.id;
}

/**
 * „Dokument hochladen“: legt das Dokument am Objekt ab und liest (nur auf Knopfdruck) genau diesen
 * Wert mit Fundstelle aus. Gespeichert wird nur der geprüfte Vorschlag; übernommen wird nichts.
 */
export async function hochladenUndAuslesen(feld: string, id: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  let weiter: string | null = null;
  const ergebnis = await fuehreAus(async () => {
    const { kontext, ziel, t } = await schreibZiel(feld, id);
    if (!darf(kontext.rechte, "dokumente", "schreiben")) notFound();
    const th = t.datenhilfe;
    const e = hilfeEintrag(ziel.feld);
    const datei = fd.get("datei");
    const vorhandenId = formularLeser(fd).text("dokumentId");
    let dokumentId: string;
    if (datei instanceof File && datei.size > 0) dokumentId = await legeDokumentAn(kontext, ziel, datei, t);
    else if (vorhandenId) {
      const d = await kontext.db.dokument.findFirst({ where: { id: vorhandenId, ...ziel.dokumentBezug }, select: { id: true } });
      if (!d) notFound();
      dokumentId = d.id;
    } else throw new EingabeFehler(t.dateien.keineDatei);

    // Werte, die in einer eigenen Erfassung stehen (z. B. Gutachten): Dokument ablegen und dorthin weiter.
    if (e.ziel.art === "erfassung") {
      weiter = e.ziel.pfad(ziel.id);
      return;
    }
    if (!darf(kontext.rechte, "kiAssistent", "schreiben")) return { ok: th.gespeichert };
    const modus = kiModus();
    if (modus === "aus") throw new EingabeFehler(th.nichtKonfiguriert);
    const zeilen = await kontext.db.dokumentSeite.findMany({ where: { dokumentId }, orderBy: { nummer: "asc" }, select: { nummer: true, text: true } });
    if (zeilen.length === 0 || zeilen.every((z) => !z.text.trim())) throw new EingabeFehler(th.ohneText);
    const seiten: string[] = [];
    for (const z of zeilen) seiten[z.nummer - 1] = z.text;
    for (let i = 0; i < seiten.length; i++) seiten[i] ??= "";

    const bezug = e.bezug === "haus" ? { hausId: ziel.id } : e.bezug === "kredit" ? { kreditId: ziel.id } : { einheitId: ziel.id };
    const basis = { dokumentId, feld: ziel.feld, ...bezug, benutzerId: kontext.benutzer.id };
    const speichern = (daten: Record<string, unknown>) => kontext.db.zahlauslese.create({ data: { ...basis, ...daten } as never, select: { id: true } });
    if (modus === "demo") {
      await speichern({ modell: th.demoModell, status: "ERFOLGREICH", ergebnis: pruefeZahl(demoZahl(ziel.feld, seiten), ziel.feld, seiten, false) });
    } else {
      try {
        const a = await fuehreZahlausleseDurch(ziel.feld, fuelle(th.beschreibung[ziel.feld], { objekt: ziel.name }), seiten, t);
        await speichern({ modell: a.modell, status: "ERFOLGREICH", ergebnis: a.ergebnis, tokensEingabe: a.tokensEingabe, tokensAusgabe: a.tokensAusgabe });
      } catch (fehler) {
        if (!(fehler instanceof KiFehler)) console.error(fehler);
        await speichern({ modell: KI_MODELL, status: "FEHLER", fehler: fehler instanceof KiFehler ? fehler.message : fuelle(t.ki.fehlerVerbindung, { status: "–" }) });
      }
    }
    refresh();
  });
  if (weiter && !ergebnis.fehler) redirect(weiter);
  return ergebnis;
}

/**
 * Übernimmt einen geprüften Vorschlag. Der Wert kommt nie aus dem Formular, sondern aus dem
 * gespeicherten Ergebnis; Quelle ist das Dokument mit Seite, dazu wer wann übernommen hat.
 */
export async function vorschlagUebernehmen(ausleseId: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const vorab = await pruefeZugriff("kiAssistent", "schreiben");
    const a = await vorab.db.zahlauslese.findFirst({ where: { id: ausleseId }, include: { dokument: { select: { titel: true, kategorie: true } } } });
    if (!a || !istHilfeFeld(a.feld)) notFound();
    const objektId = a.hausId ?? a.kreditId ?? a.einheitId;
    if (!objektId) notFound();
    const { kontext, ziel, t, f } = await schreibZiel(a.feld, objektId);
    const th = t.datenhilfe;
    if (a.uebernommenAm) throw new EingabeFehler(fuelle(th.uebernommen, { datum: f.datumZeit(a.uebernommenAm), name: a.uebernommenVon ?? "–" }));
    const e = a.ergebnis as GepruefteZahl | null;
    if (a.status !== "ERFOLGREICH" || !e || e.status !== "vorschlag" || e.feld !== a.feld) throw new EingabeFehler(th.verworfen);
    const eintrag = hilfeEintrag(ziel.feld);
    const wert = eintrag.typ === "datum" ? (e.wert as IsoDatum) : dezimal(e.wert);
    const laut = fuelle(th.quelleDokument, { titel: a.dokument.titel, seite: e.seite });
    const jetzt = new Date();
    const quelle = fuelle(th.quelleDokumentUebernommen, { titel: a.dokument.titel, seite: e.seite, zeit: f.datumZeit(jetzt), name: kontext.benutzer.name });
    // Ein Vorgang, alles oder nichts; steht im Importprotokoll und lässt sich rückgängig machen.
    await fuehreImportDurch(
      kontext,
      { art: "EINZELWERT", dateiname: a.dokument.titel, hausId: a.hausId, kreditId: a.kreditId, stand: e.stichtag, original: { dokumentId: a.dokumentId } },
      t,
      async (db, h) => {
        h.fundstelle(fuelle(t.importprotokoll.fundstelleSeite, { seite: e.seite }));
        await speichereNachtrag(kontext, ziel, { wert, stichtag: e.stichtag, quelle, quelleDokument: laut, dokumentId: a.dokumentId, beleg: saldoBelegAus(a.dokument.kategorie) });
        h.fundstelle(null);
        await db.zahlauslese.update({ where: { id: a.id }, data: { uebernommenAm: jetzt, uebernommenVon: kontext.benutzer.name } });
        // Dokumentdatum aus dem Stichtag, falls noch leer (für Checkliste und Archiv)
        if (e.stichtag) await db.dokument.updateMany({ where: { id: a.dokumentId, dokumentDatum: null }, data: { dokumentDatum: alsDbDatum(e.stichtag) } });
        return { zahlen: { werte: 1 } };
      },
    );
    refresh();
    return { ok: th.gespeichert };
  });
}
