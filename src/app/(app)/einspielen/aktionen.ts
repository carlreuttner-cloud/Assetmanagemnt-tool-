"use server";

import { refresh } from "next/cache";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { aendereKarte, ladeOffeneKarten, ladeVorbelegung, legeKarteAb, merkeFrage, neueSitzung, spieleEin, uebernimmKarte, verwirfKarte, type Ablage } from "@/lib/daten/einspielen";
import { stelleKiFrage } from "@/lib/daten/ki-fragen";
import type { FassungEntscheidung } from "@/lib/einspielen/aktualitaet";
import { istBereit } from "@/lib/einspielen/vorschlag";
import { formatierer } from "@/lib/format";
import { EingabeFehler, fuehreAus, type AktionsErgebnis } from "@/lib/formular";
import { KI_FRAGE_MAX } from "@/lib/ki-antwort";
import { kiModus } from "@/lib/ki-claude";

async function einspielKontext() {
  const kontext = await pruefeZugriff("einspielen", "schreiben");
  return { kontext, t: texte(kontext.mandant.sprache), f: formatierer(kontext.mandant) };
}

const text = (fd: FormData, name: string) => {
  const w = fd.get(name);
  return typeof w === "string" && w.trim() ? w.trim() : null;
};

export type EinspielErgebnis = AktionsErgebnis & { sitzungId?: string };

/**
 * Nimmt abgelegte Dateien auf und legt je Datei einen Vorschlag an. Gespeichert wird dabei nichts außer dem
 * Eingang; ein Text ohne Datei ist eine Frage an den KI-Assistenten. Der Hinweistext ist nie ein Befehl.
 */
export async function dateienEinspielen(_v: EinspielErgebnis, fd: FormData): Promise<EinspielErgebnis> {
  let sitzungId: string | undefined;
  const ergebnis = await fuehreAus(async () => {
    const { kontext, t, f } = await einspielKontext();
    const te = t.einspielen;
    const vorbelegung = await ladeVorbelegung(kontext, text(fd, "objektArt"), text(fd, "objektId"));
    const hinweis = text(fd, "hinweis")?.slice(0, 4000) ?? null;
    const dateien: Ablage[] = [];
    for (const d of fd.getAll("dateien")) {
      if (d instanceof File && d.size > 0) dateien.push({ daten: new Uint8Array(await d.arrayBuffer()), dateiname: d.name });
    }
    const sitzung = text(fd, "sitzung");
    if (dateien.length > 0) {
      sitzungId = (await spieleEin(kontext, t, f, { sitzungId: sitzung, dateien, hinweis, vorbelegung })).sitzungId;
    } else {
      if (!hinweis) throw new EingabeFehler(te.eingabe.leer);
      // Frage ohne Datei: der vorhandene KI-Assistent antwortet (nur lesend, mit geprüften Zahlen aus der App).
      const frage = hinweis.slice(0, KI_FRAGE_MAX);
      if (!darf(kontext.rechte, "kiAssistent", "schreiben")) sitzungId = await merkeFrage(kontext, { sitzungId: sitzung, frage, vorbelegung, kiFrageId: null, text: te.frage.keinRecht });
      else if (kiModus() === "aus") sitzungId = await merkeFrage(kontext, { sitzungId: sitzung, frage, vorbelegung, kiFrageId: null, text: te.frage.nichtKonfiguriert });
      else {
        let kiFrageId: string | null = null;
        let antwort: string | null = null;
        try {
          kiFrageId = await stelleKiFrage(kontext, t, f, frage);
        } catch (fehler) {
          if (!(fehler instanceof EingabeFehler)) throw fehler;
          antwort = fuelle(te.frage.fehler, { grund: fehler.message });
        }
        sitzungId = await merkeFrage(kontext, { sitzungId: sitzung, frage, vorbelegung, kiFrageId, text: antwort });
      }
    }
    refresh();
  });
  return { ...ergebnis, sitzungId };
}

/** Beginnt eine neue Sitzung (der Verlauf der bisherigen bleibt erhalten). */
export async function sitzungBeginnen(objektArt: string | null, objektId: string | null): Promise<EinspielErgebnis> {
  let sitzungId: string | undefined;
  const ergebnis = await fuehreAus(async () => {
    const { kontext } = await einspielKontext();
    sitzungId = await neueSitzung(kontext, await ladeVorbelegung(kontext, objektArt, objektId));
    refresh();
  });
  return { ...ergebnis, sitzungId };
}

const ENTSCHEIDUNGEN: readonly FassungEntscheidung[] = ["uebernehmen", "ablegen", "verwerfen"];

/**
 * Knöpfe einer Karte: „Übernehmen“ (angehakte Zeilen, Entscheidung je Konflikt), „Nur ablegen“, „Verwerfen“.
 * Aus dem Formular kommt nur die Auswahl; die Werte werden aus der Datei neu gelesen.
 */
export async function karteAktion(nachrichtId: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, t, f } = await einspielKontext();
    const te = t.einspielen;
    const aktion = text(fd, "aktion");
    if (aktion === "ablegen") {
      await legeKarteAb(kontext, t, nachrichtId);
      refresh();
      return { ok: te.ergebnis.abgelegt };
    }
    if (aktion === "verwerfen") {
      await verwirfKarte(kontext, t, nachrichtId);
      refresh();
      return { ok: te.ergebnis.verworfen };
    }
    const konflikt: Record<string, FassungEntscheidung> = {};
    for (const [name, wert] of fd.entries()) {
      if (name.startsWith("k:") && typeof wert === "string" && (ENTSCHEIDUNGEN as readonly string[]).includes(wert)) konflikt[name.slice(2)] = wert as FassungEntscheidung;
    }
    const gewaehlt = fd.getAll("z").filter((x): x is string => typeof x === "string");
    const v = await uebernimmKarte(kontext, t, f, nachrichtId, { gewaehlt, konflikt, doppeltBestaetigt: fd.get("doppelt") === "ja" });
    refresh();
    return { ok: fuelle(te.ergebnis.uebernommen, { zusammenfassung: v.zusammenfassung }) };
  });
}

/** „Zuordnung ändern“ und Antworten auf Rückfragen (Art, Objekt, Stichtag, Blatt); danach wird der Vorschlag neu berechnet. */
export async function karteAendern(nachrichtId: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, t, f } = await einspielKontext();
    const objekt = text(fd, "objekt");
    const [objektArt, objektId] = objekt?.includes(":") ? objekt.split(":") : [null, null];
    const stammWahl: Record<string, string> = {};
    for (const [name, wert] of fd.entries()) if (name.startsWith("sw:") && typeof wert === "string" && wert) stammWahl[name.slice(3)] = wert;
    await aendereKarte(kontext, t, f, nachrichtId, { art: text(fd, "artSchnell") ?? text(fd, "art"), objektArt, objektId, stichtag: text(fd, "stichtag"), blatt: text(fd, "blatt"), stammWahl });
    refresh();
  });
}

/**
 * „Alle bereiten übernehmen“: übernimmt jede Karte der Sitzung, die ohne Rückfrage und ohne Konflikt bereit ist,
 * mit ihrer Vorauswahl. Je Datei ein Importvorgang; Karten mit Konflikt oder Rückfrage bleiben liegen.
 */
export async function alleBereitenUebernehmen(sitzungId: string, _v: AktionsErgebnis, _fd: FormData): Promise<AktionsErgebnis> {
  void _fd;
  return fuehreAus(async () => {
    const { kontext, t, f } = await einspielKontext();
    const te = t.einspielen;
    const karten = (await ladeOffeneKarten(kontext, sitzungId)).filter((k) => istBereit(k.vorschlag));
    let fertig = 0;
    const fehler: string[] = [];
    for (const k of karten) {
      try {
        await uebernimmKarte(kontext, t, f, k.id, { gewaehlt: k.vorschlag.zeilen.filter((z) => z.gewaehlt).map((z) => z.schluessel), konflikt: {}, doppeltBestaetigt: false });
        fertig++;
      } catch (e) {
        if (!(e instanceof EingabeFehler)) throw e;
        fehler.push(e.message);
      }
    }
    refresh();
    if (fehler.length > 0) return { fehler: fuelle(te.ergebnis.alleTeil, { anzahl: fertig, fehler: fehler.length, grund: fehler[0] }) };
    return { ok: fuelle(te.ergebnis.alle, { anzahl: fertig }) };
  });
}
