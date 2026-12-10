"use server";

import { refresh } from "next/cache";
import { fuelle, texte, type Texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { alsDbDatum } from "@/lib/datum";
import { importDatei, pruefeDoppeltBestaetigt } from "@/lib/daten/import-datei";
import { fuehreImportDurch, fundstelleZeile } from "@/lib/daten/importvorgang";
import { erlaubt } from "@/lib/daten/portfolio";
import { importTexte, leseExcelTabelle } from "@/lib/excel/versicherungen";
import { EingabeFehler, fuehreAus } from "@/lib/formular";
import { formatierer } from "@/lib/format";
import { policeDaten, policenAenderung, policenSchluessel, type PoliceDaten } from "@/lib/import/versicherung-abgleich";
import { leseVersicherungsImport, type ImportFehler, type ImportTexte } from "@/lib/import/versicherungen";

/** neu: wird angelegt; geaendert: vorhandene Police (gleicher Versicherer + Policennummer) wird aktualisiert; unveraendert: nichts zu tun. */
export type PolicenStatus = "neu" | "geaendert" | "unveraendert";

export interface ImportVorschau {
  dateiname: string;
  /** Name der Vorschau-Ablage: „Übernehmen“ liest dieselbe Datei erneut vom Server und prüft sie neu */
  ablage: string;
  /** Gleiche Datei schon eingespielt (Zeitpunkt als Text) */
  doppelt: { importId: string; am: string } | null;
  zeilen: Array<{
    zeile: number;
    haus: string | null;
    gesellschaft: string | null;
    art: string | null;
    versicherer: string | null;
    ablauf: string | null;
    praemie: string | null;
    fehler: string[];
    status: PolicenStatus | null;
    /** Namen der Felder, die sich ändern */
    aenderungen: string[];
  }>;
  gueltig: number;
  neu: number;
  geaendert: number;
  unveraendert: number;
}
export type ImportErgebnis = { fehler?: string; ok?: string; importId?: string; vorschau?: ImportVorschau };

const DATUMSFELDER = new Set(["beginn", "ablauf", "stand"]);
/** Speicherform → Prisma (Datum als Date). */
function fuerDb(daten: PoliceDaten): Record<string, unknown> {
  return Object.fromEntries(Object.entries(daten).map(([k, v]) => [k, DATUMSFELDER.has(k) && typeof v === "string" ? alsDbDatum(v) : v]));
}

function fehlerText(x: ImportFehler, t: Texte, it: ImportTexte): string {
  const ti = t.versicherungen.import;
  switch (x.art) {
    case "hausUnbekannt":
      return fuelle(ti.hausUnbekannt, { name: x.name });
    case "gesellschaftUnbekannt":
      return fuelle(ti.gesellschaftUnbekannt, { name: x.name });
    case "bezugFehlt":
      return ti.bezugFehlt;
    case "artUnbekannt":
      return fuelle(ti.artUnbekannt, { art: x.wert });
    case "versichererFehlt":
      return ti.versichererFehlt;
    case "wertFalsch":
      return fuelle(ti.wertFalsch, { feld: it.spalten[x.spalte], wert: x.wert });
  }
}

/** Prüft die Excel-Datei (Vorschau) bzw. übernimmt die fehlerfreien Zeilen nach Bestätigung. */
export async function versicherungImport(_v: ImportErgebnis, fd: FormData): Promise<ImportErgebnis> {
  let vorschau: ImportVorschau | undefined;
  const ergebnis = await fuehreAus(async () => {
    const kontext = await pruefeZugriff("haeuser", "schreiben");
    const t = texte(kontext.mandant.sprache);
    const ti = t.versicherungen.import;
    const it = importTexte(t);
    const f = formatierer(kontext.mandant);
    const sicht = await sichtbarkeit(kontext);
    const [haeuser, gesellschaften] = await Promise.all([
      kontext.db.haus.findMany({ where: { id: erlaubt(sicht.hausIds), gesellschaftId: erlaubt(sicht.gesellschaftIds) }, select: { id: true, bezeichnung: true, gesellschaftId: true } }),
      kontext.db.gesellschaft.findMany({ where: { id: erlaubt(sicht.gesellschaftIds) }, select: { id: true, name: true } }),
    ]);

    const datei = await importDatei(kontext.db, kontext.mandant.id, fd, t);
    const dateiname = datei.dateiname;
    if (!dateiname.toLowerCase().endsWith(".xlsx")) throw new EingabeFehler(ti.dateiFehlt);
    let tabelle;
    try {
      tabelle = await leseExcelTabelle(datei.daten);
    } catch {
      throw new EingabeFehler(ti.dateiFehlt);
    }
    const { zeilen, fehlendeSpalten } = leseVersicherungsImport(tabelle, { haeuser, gesellschaften }, it);
    if (fehlendeSpalten.length) throw new EingabeFehler(fuelle(ti.spaltenFehlen, { spalten: fehlendeSpalten.map((s) => it.spalten[s]).join(", ") }));
    if (zeilen.length === 0) throw new EingabeFehler(ti.keineZeilen);
    const quelle = fuelle(ti.quelle, { datei: dateiname }).slice(0, 300);
    // Bestand in einem Zug laden: dieselbe Police (Versicherer + Policennummer + Bezug) wird aktualisiert, nicht doppelt angelegt.
    const bestand = await kontext.db.versicherung.findMany({ where: { gesellschaftId: erlaubt(sicht.gesellschaftIds), policennummer: { not: null } } });
    const nachSchluessel = new Map<string, (typeof bestand)[number]>();
    for (const b of bestand) {
      const k = policenSchluessel(b);
      if (k && !nachSchluessel.has(k)) nachSchluessel.set(k, b);
    }
    const inDatei = new Set<string>();
    const plan = zeilen.map((z) => {
      if (!z.police) return { z, status: null, daten: null, vorhandenId: null, aenderung: null, zusatzFehler: [] as string[] };
      const daten = policeDaten(z.police, quelle);
      const k = policenSchluessel(z.police);
      if (k && inDatei.has(k)) return { z, status: null, daten: null, vorhandenId: null, aenderung: null, zusatzFehler: [ti.doppeltInDatei] };
      if (k) inDatei.add(k);
      const vorhanden = k ? nachSchluessel.get(k) : undefined;
      if (!vorhanden) return { z, status: "neu" as PolicenStatus, daten, vorhandenId: null, aenderung: null, zusatzFehler: [] };
      const aenderung = policenAenderung(daten, vorhanden as unknown as Record<string, unknown>);
      const status: PolicenStatus = Object.keys(aenderung).length > 0 ? "geaendert" : "unveraendert";
      return { z, status, daten, vorhandenId: vorhanden.id, aenderung, zusatzFehler: [] };
    });
    const gueltig = plan.filter((p) => p.status);
    const anzahl = (s: PolicenStatus) => plan.filter((p) => p.status === s).length;

    if (fd.get("modus") === "uebernehmen") {
      pruefeDoppeltBestaetigt(datei, fd, t);
      const fehlerZeilen = plan.length - gueltig.length;
      const vorgang = await fuehreImportDurch(
        kontext,
        { art: "VERSICHERUNGEN", dateiname, original: { daten: datei.daten, dateiname, titel: `${t.importprotokoll.arten.VERSICHERUNGEN} ${dateiname}` } },
        t,
        async (db, h) => {
          for (const p of gueltig) {
            h.fundstelle(fundstelleZeile(t, ti.blattPolicen, p.z.zeile));
            if (p.status === "neu") await db.versicherung.create({ data: fuerDb(p.daten!) as never });
            else if (p.status === "geaendert") await db.versicherung.update({ where: { id: p.vorhandenId! }, data: fuerDb(p.aenderung!) as never });
          }
          return {
            zahlen: { neu: anzahl("neu"), geaendert: anzahl("geaendert"), unveraendert: anzahl("unveraendert"), fehler: fehlerZeilen },
            status: fehlerZeilen > 0 ? "TEILWEISE_ABGELEHNT" : "UEBERNOMMEN",
          };
        },
      );
      refresh();
      return { ok: fuelle(ti.uebernommenAbgleich, { neu: anzahl("neu"), geaendert: anzahl("geaendert"), unveraendert: anzahl("unveraendert") }), importId: vorgang.vorgangId };
    }

    const spaltenName = (feld: string) => (it.spalten as Record<string, string>)[feld] ?? feld;
    vorschau = {
      dateiname,
      ablage: datei.ablage,
      doppelt: datei.doppelt ? { importId: datei.doppelt.importId, am: f.datum(datei.doppelt.erstelltAm.slice(0, 10)) } : null,
      gueltig: anzahl("neu") + anzahl("geaendert"),
      neu: anzahl("neu"),
      geaendert: anzahl("geaendert"),
      unveraendert: anzahl("unveraendert"),
      zeilen: plan.map(({ z, status, aenderung, zusatzFehler }) => ({
        zeile: z.zeile,
        haus: z.haus,
        gesellschaft: z.gesellschaft,
        art: z.police ? t.versicherungen.arten[z.police.art] : null,
        versicherer: z.police?.versicherer ?? null,
        ablauf: z.police?.ablauf ? f.datum(z.police.ablauf) : null,
        praemie: z.police?.jahrespraemie ? f.betrag(z.police.jahrespraemie) : null,
        fehler: [...z.fehler.map((x) => fehlerText(x, t, it)), ...zusatzFehler],
        status,
        aenderungen: aenderung ? Object.keys(aenderung).filter((k) => k !== "quelle").map(spaltenName) : [],
      })),
    };
  });
  return vorschau ? { vorschau } : ergebnis;
}
