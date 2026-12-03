"use server";

import { refresh } from "next/cache";
import { fuelle, texte, type Texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { alsDbDatum } from "@/lib/datum";
import { erlaubt } from "@/lib/daten/portfolio";
import { importTexte, leseExcelTabelle } from "@/lib/excel/versicherungen";
import { EingabeFehler, fuehreAus } from "@/lib/formular";
import { formatierer } from "@/lib/format";
import { leseVersicherungsImport, type ImportFehler, type ImportTexte } from "@/lib/import/versicherungen";

const MAX_MB = 5;

export interface ImportVorschau {
  dateiname: string;
  /** Datei als Base64, damit „Übernehmen“ dieselbe Datei erneut prüft (nichts wird zwischengespeichert) */
  daten: string;
  zeilen: Array<{ zeile: number; haus: string | null; gesellschaft: string | null; art: string | null; versicherer: string | null; ablauf: string | null; praemie: string | null; fehler: string[] }>;
  gueltig: number;
}
export type ImportErgebnis = { fehler?: string; ok?: string; vorschau?: ImportVorschau };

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

    let dateiname = String(fd.get("dateiname") ?? "");
    let bytes: Uint8Array | null = null;
    const datei = fd.get("datei");
    if (datei instanceof File && datei.size > 0) {
      if (datei.size > MAX_MB * 1024 * 1024) throw new EingabeFehler(fuelle(t.importe.dateiZuGross, { mb: MAX_MB }));
      dateiname = datei.name.slice(0, 200);
      bytes = new Uint8Array(await datei.arrayBuffer());
    } else if (fd.get("daten")) {
      bytes = new Uint8Array(Buffer.from(String(fd.get("daten")), "base64"));
    }
    if (!bytes || !dateiname.toLowerCase().endsWith(".xlsx")) throw new EingabeFehler(ti.dateiFehlt);
    let tabelle;
    try {
      tabelle = await leseExcelTabelle(bytes);
    } catch {
      throw new EingabeFehler(ti.dateiFehlt);
    }
    const { zeilen, fehlendeSpalten } = leseVersicherungsImport(tabelle, { haeuser, gesellschaften }, it);
    if (fehlendeSpalten.length) throw new EingabeFehler(fuelle(ti.spaltenFehlen, { spalten: fehlendeSpalten.map((s) => it.spalten[s]).join(", ") }));
    if (zeilen.length === 0) throw new EingabeFehler(ti.keineZeilen);
    const gueltig = zeilen.filter((z) => z.police);

    if (fd.get("modus") === "uebernehmen") {
      const quelle = fuelle(ti.quelle, { datei: dateiname }).slice(0, 300);
      await kontext.db.$transaction(
        gueltig.map(({ police: p }) =>
          kontext.db.versicherung.create({
            data: {
              hausId: p!.hausId,
              gesellschaftId: p!.gesellschaftId,
              art: p!.art,
              bezeichnung: p!.bezeichnung?.slice(0, 200) ?? null,
              versicherer: p!.versicherer.slice(0, 200),
              makler: p!.makler?.slice(0, 200) ?? null,
              policennummer: p!.policennummer?.slice(0, 100) ?? null,
              versicherungsnehmer: p!.versicherungsnehmer?.slice(0, 200) ?? null,
              beginn: p!.beginn ? alsDbDatum(p!.beginn) : null,
              ablauf: p!.ablauf ? alsDbDatum(p!.ablauf) : null,
              kuendigungsfristMonate: p!.kuendigungsfristMonate,
              automatischeVerlaengerung: p!.automatischeVerlaengerung,
              versicherungssumme: p!.versicherungssumme?.toFixed(2) ?? null,
              wert1914: p!.wert1914?.toFixed(2) ?? null,
              anpassungsfaktor: p!.anpassungsfaktor?.toFixed(4) ?? null,
              selbstbehalt: p!.selbstbehalt?.toFixed(2) ?? null,
              jahrespraemie: p!.jahrespraemie?.toFixed(2) ?? null,
              zahlweise: p!.zahlweise,
              mietausfallMonate: p!.mietausfallMonate,
              ...p!.risiken,
              quelle: p!.quelle?.slice(0, 300) ?? quelle,
              stand: p!.stand ? alsDbDatum(p!.stand) : null,
            } as never,
          }),
        ),
      );
      refresh();
      return { ok: fuelle(ti.uebernommen, { anzahl: gueltig.length }) };
    }

    vorschau = {
      dateiname,
      daten: Buffer.from(bytes).toString("base64"),
      gueltig: gueltig.length,
      zeilen: zeilen.map((z) => ({
        zeile: z.zeile,
        haus: z.haus,
        gesellschaft: z.gesellschaft,
        art: z.police ? t.versicherungen.arten[z.police.art] : null,
        versicherer: z.police?.versicherer ?? null,
        ablauf: z.police?.ablauf ? f.datum(z.police.ablauf) : null,
        praemie: z.police?.jahrespraemie ? f.betrag(z.police.jahrespraemie) : null,
        fehler: z.fehler.map((x) => fehlerText(x, t, it)),
      })),
    };
  });
  return vorschau ? { vorschau } : ergebnis;
}
