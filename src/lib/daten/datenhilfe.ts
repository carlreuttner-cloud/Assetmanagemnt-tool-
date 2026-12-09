import "server-only";
import { notFound } from "next/navigation";
import type { Kontext } from "@/lib/auth/kontext";
import { pruefeSichtbar } from "@/lib/auth/datensatz";
import { hilfeEintrag, type HilfeFeld } from "@/lib/datenhilfe";
import { alsDbDatum, isoDatum, type IsoDatum } from "@/lib/datum";
import { dezimal, zuText, type Decimal } from "@/lib/geld";

/** Objekt, an dem ein fehlender Wert nachgetragen wird. */
export interface HilfeZielObjekt {
  feld: HilfeFeld;
  id: string;
  /** Anzeigename, z. B. „Lindenhof 3“ oder „Darlehen 4711 (Sparkasse)“ */
  name: string;
  /** Wo das Objekt in der App steht */
  pfad: string;
  /** Aktueller Wert in Rohform (Dezimalzahl mit Punkt bzw. JJJJ-MM-TT), null = unbekannt */
  aktuell: string | null;
  /** Stichtag des aktuellen Werts (Verkehrswert, Saldo) */
  aktuellStichtag: IsoDatum | null;
  /** Bezug für hier hochgeladene Dokumente */
  dokumentBezug: { hausId: string } | { kreditId: string };
}

const roh = (w: unknown): string | null =>
  w === null || w === undefined ? null : w instanceof Date ? isoDatum(w) : typeof w === "object" && "toFixed" in (w as object) ? (w as { toFixed(): string }).toFixed() : String(w);

/** Lädt das Objekt im Datenumfang des Benutzers (sonst „nicht gefunden“). */
export async function ladeHilfeZiel(kontext: Kontext, feld: HilfeFeld, id: string): Promise<HilfeZielObjekt> {
  const e = hilfeEintrag(feld);
  const db = kontext.db;
  if (e.bezug === "haus") {
    await pruefeSichtbar(kontext, "haus", id);
    const h = await db.haus.findFirst({
      where: { id },
      select: { bezeichnung: true, kaufpreis: true, kaufdatum: true, verkehrswerte: { orderBy: { stichtag: "desc" }, take: 1, select: { wert: true, stichtag: true } }, gutachten: { orderBy: { stichtag: "desc" }, take: 1, select: { bodenwert: true, stichtag: true } } },
    });
    if (!h) notFound();
    const vw = h.verkehrswerte[0];
    const gut = h.gutachten[0];
    const mindest = feld === "mindestbestandHv" ? await db.hvKonto.findFirst({ where: { hausId: id, aufgeloestAm: null, mindestbestand: { not: null } }, select: { mindestbestand: true } }) : null;
    const aktuell = feld === "verkehrswert" ? roh(vw?.wert) : feld === "kaufpreis" ? roh(h.kaufpreis) : feld === "kaufdatum" ? roh(h.kaufdatum) : feld === "bodenwert" ? roh(gut?.bodenwert) : feld === "mindestbestandHv" ? roh(mindest?.mindestbestand) : null;
    const stichtag = feld === "verkehrswert" && vw ? isoDatum(vw.stichtag) : feld === "bodenwert" && gut?.bodenwert ? isoDatum(gut.stichtag) : null;
    return { feld, id, name: h.bezeichnung, pfad: `/haeuser/${id}`, aktuell, aktuellStichtag: stichtag, dokumentBezug: { hausId: id } };
  }
  if (e.bezug === "kredit") {
    await pruefeSichtbar(kontext, "kredit", id);
    const k = await db.kredit.findFirst({
      where: { id },
      select: {
        bezeichnung: true,
        bank: true,
        kreditnummer: true,
        sollzins: true,
        zinsbindungBis: true,
        laufzeitBis: true,
        ratenbetrag: true,
        salden: { where: { status: "BELEGT", art: "DARLEHEN", stichtag: { not: null } }, orderBy: { stichtag: "desc" }, take: 1, select: { betrag: true, stichtag: true } },
      },
    });
    if (!k) notFound();
    const s = k.salden[0];
    const aktuell =
      feld === "restschuld"
        ? roh(s?.betrag)
        : feld === "sollzins"
          ? roh(k.sollzins)
          : feld === "zinsbindung"
            ? roh(k.zinsbindungBis)
            : feld === "laufzeit"
              ? roh(k.laufzeitBis)
              : feld === "kapitaldienst"
                ? roh(k.ratenbetrag)
                : null;
    const name = [k.bezeichnung, k.kreditnummer, k.bank].filter(Boolean).join(" · ");
    return { feld, id, name, pfad: `/gesellschaften/kredite/${id}`, aktuell, aktuellStichtag: feld === "restschuld" && s?.stichtag ? isoDatum(s.stichtag) : null, dokumentBezug: { kreditId: id } };
  }
  await pruefeSichtbar(kontext, "einheit", id);
  const u = await db.einheit.findFirst({ where: { id }, select: { bezeichnung: true, flaeche: true, erwarteteMiete: true, hausId: true, haus: { select: { bezeichnung: true } } } });
  if (!u) notFound();
  return {
    feld,
    id,
    name: `${u.haus.bezeichnung} · ${u.bezeichnung}`,
    pfad: `/haeuser/${u.hausId}#einheiten`,
    aktuell: feld === "flaeche" ? roh(u.flaeche) : feld === "erwarteteMiete" ? roh(u.erwarteteMiete) : null,
    aktuellStichtag: null,
    // Dokumente zur Einheit am Haus ablegen: sonst blendet „ohne Hausverwaltungsdetails“ sie aus, obwohl Flächen keine Mieterdaten sind.
    dokumentBezug: { hausId: u.hausId },
  };
}

export type SaldoBeleg = "KONTOAUSZUG" | "BANKBESTAETIGUNG" | "JAHRESABSCHLUSS" | "SONSTIGE";

/** Beleg eines Saldos aus der Dokumentkategorie. */
export function saldoBelegAus(kategorie: string | null): SaldoBeleg {
  if (kategorie === "Saldenbestätigung") return "BANKBESTAETIGUNG";
  if (kategorie === "Kontoauszug") return "KONTOAUSZUG";
  if (kategorie === "Jahresabschluss") return "JAHRESABSCHLUSS";
  return "SONSTIGE";
}

export interface NeuerWert {
  /** Dezimalzahl (Betrag, Prozent, Fläche) oder Datum */
  wert: Decimal | IsoDatum;
  stichtag: IsoDatum | null;
  /** Quelle als Text, z. B. „laut Saldenbestätigung …, Seite 2; übernommen am … durch …“ oder „Eingabe am … durch …“ */
  quelle: string;
  /** nur Quellenangabe aus dem Dokument (für Wertquelle) */
  quelleDokument?: string | null;
  dokumentId?: string | null;
  beleg?: SaldoBeleg;
}

/**
 * Speichert einen nachgetragenen Wert an seiner Quelle: Feld des Datensatzes (mit Wertquelle für
 * „Eingabe am … durch …“ bzw. „laut Dokument …“), neuer Verkehrswert mit Stichtag oder belegter
 * Saldo. Das Änderungsprotokoll schreibt `kontext.db` selbst. Rechte prüft der Aufrufer.
 */
export async function speichereNachtrag(kontext: Kontext, ziel: HilfeZielObjekt, n: NeuerWert): Promise<void> {
  const e = hilfeEintrag(ziel.feld);
  const db = kontext.db;
  const z = e.ziel;
  if (z.art === "verkehrswert") {
    if (!n.stichtag) throw new Error("Stichtag fehlt");
    await db.verkehrswert.create({ data: { hausId: ziel.id, wert: zuText(n.wert as Decimal)!, stichtag: alsDbDatum(n.stichtag), quelle: n.quelle.slice(0, 500) } as never });
    return;
  }
  if (z.art === "saldo") {
    if (!n.stichtag) throw new Error("Stichtag fehlt");
    await db.kreditsaldo.create({
      data: { kreditId: ziel.id, stichtag: alsDbDatum(n.stichtag), art: "DARLEHEN", betrag: zuText(n.wert as Decimal)!, quelle: n.beleg ?? "SONSTIGE", quelleText: n.quelle.slice(0, 500), status: "BELEGT" } as never,
    });
    return;
  }
  if (z.art !== "feld") throw new Error("Wert wird in der Erfassung nachgetragen");
  const neu = typeof n.wert === "string" ? n.wert : n.wert.toFixed();
  const dbWert = typeof n.wert === "string" ? alsDbDatum(n.wert) : zuText(n.wert);
  const delegate = (db as unknown as Record<string, { update(a: unknown): Promise<unknown> }>)[z.tabelle.charAt(0).toLowerCase() + z.tabelle.slice(1)];
  await delegate.update({ where: { id: ziel.id }, data: { [z.feld]: dbWert } });
  await db.wertquelle.create({
    data: {
      tabelle: z.tabelle,
      datensatzId: ziel.id,
      feld: z.feld,
      alterWert: ziel.aktuell,
      neuerWert: typeof n.wert === "string" ? neu : dezimal(neu).toFixed(),
      benutzerId: kontext.benutzer.id,
      benutzerName: kontext.benutzer.name,
      quelleText: n.quelleDokument ?? null,
      dokumentId: n.dokumentId ?? null,
    } as never,
  });
}
