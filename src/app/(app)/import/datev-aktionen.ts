"use server";

import { refresh } from "next/cache";
import { fuelle, texte, type Texte } from "@/i18n";
import { pruefeZugriff, type Kontext } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { alsDbDatum, istIsoDatum, type IsoDatum } from "@/lib/datum";
import { erlaubt } from "@/lib/daten/portfolio";
import { EingabeFehler, fuehreAus } from "@/lib/formular";
import { dateiAngaben, holeVorschau, importDatei, leseImportTabelle, merkeZuordnung, pruefeDoppeltBestaetigt, rueckfrage, type DateiAngaben, type ImportTabelle, type TabellenRueckfrage } from "@/lib/daten/import-datei";
import { fuehreImportDurch } from "@/lib/daten/importvorgang";
import { leseSusa, POSTEN, standardZiel, summiere, type Kontenrahmen, type Posten, type Ziel } from "@/lib/import/datev";

const RAHMEN = ["SKR03", "SKR04"] as const;
const ZIELE = new Set<string>([...POSTEN, "ignorieren"]);

export interface DatevVorschau {
  dateiname: string;
  datei: DateiAngaben;
  gesellschaftId: string;
  gesellschaft: string;
  jahr: number;
  beginn: IsoDatum;
  ende: IsoDatum;
  rahmen: Kontenrahmen;
  kopf: string | null;
  unlesbar: number[];
  konten: Array<{ konto: string; bezeichnung: string; saldo: string; vorschlag: Ziel; ziel: Ziel }>;
  werte: Partial<Record<Posten, string>>;
  jahresergebnis: string | null;
  eigenkapital: string | null;
  aktiva: string;
  passiva: string;
  /** Aktiva − Passiva; null, solange das Jahresergebnis unbekannt ist */
  differenz: string | null;
  offen: number;
  vorhanden: "ENTWURF" | "ENDGUELTIG" | null;
}
export type DatevErgebnis = { fehler?: string; vorschau?: DatevVorschau; rueckfrage?: TabellenRueckfrage };

/** Eingaben der Vorschau; die Datei liegt in der Vorschau-Ablage (`ablage`), `spalten` ist die Spaltenzuordnung als JSON. */
type Eingabe = {
  ablage: string;
  dateiname: string;
  blatt: string;
  spalten: string;
  gesellschaftId: string;
  jahr: string;
  beginn: string;
  ende: string;
  rahmen: string;
  /** Konto → Posten */
  zuordnung: Record<string, string>;
};

/** Liest die Datei der Vorschau-Ablage als Tabelle (Blatt und Spaltenzuordnung wie gewählt). */
async function leseDatei(kontext: Kontext, t: Texte, e: Eingabe): Promise<{ it: ImportTabelle; fd: FormData }> {
  const datei = await holeVorschau(kontext.db, kontext.mandant.id, e.ablage, e.dateiname, t);
  const fd = new FormData();
  if (e.blatt) fd.set("blatt", e.blatt);
  if (e.spalten) fd.set("zuordnung", e.spalten);
  return { it: await leseImportTabelle(kontext.db, datei, "DATEV", fd, t), fd };
}

async function datevKontext() {
  const kontext = await pruefeZugriff("import", "schreiben");
  const t = texte(kontext.mandant.sprache);
  if (!darf(kontext.rechte, "gesellschaften", "schreiben")) throw new EingabeFehler(t.fehler.unbekannt);
  return { kontext, t };
}

async function plane(kontext: Kontext, t: Texte, e: Eingabe, gelesen: { it: ImportTabelle; fd: FormData }): Promise<DatevVorschau> {
  const td = t.datev;
  const sicht = await sichtbarkeit(kontext);
  const g = await kontext.db.gesellschaft.findFirst({ where: { id: erlaubt(sicht.gesellschaftIds, e.gesellschaftId) }, select: { id: true, name: true } });
  if (!g || g.id !== e.gesellschaftId) throw new EingabeFehler(fuelle(t.fehler.pflichtfeld, { feld: td.gesellschaft }));
  if (!/^\d{4}$/.test(e.jahr)) throw new EingabeFehler(fuelle(t.fehler.zahl, { feld: td.jahr }));
  const jahr = Number(e.jahr);
  const beginn = istIsoDatum(e.beginn) ? e.beginn : `${jahr}-01-01`;
  const ende = istIsoDatum(e.ende) ? e.ende : `${jahr}-12-31`;
  if (ende <= beginn) throw new EingabeFehler(fuelle(t.fehler.datum, { feld: td.ende }));
  if (!RAHMEN.includes(e.rahmen as Kontenrahmen)) throw new EingabeFehler(fuelle(t.fehler.pflichtfeld, { feld: td.rahmen }));
  const rahmen = e.rahmen as Kontenrahmen;
  const susa = leseSusa(gelesen.it.csv);
  if (susa.fehler) throw new EingabeFehler(td.keineTabelle);
  if (susa.konten.length === 0) throw new EingabeFehler(td.keineKonten);
  const ziel = (konto: string): Ziel => {
    const w = e.zuordnung[konto];
    if (w === "") return null;
    if (w !== undefined && ZIELE.has(w)) return w as Ziel;
    return standardZiel(konto, rahmen);
  };
  const summen = summiere(susa.konten, (k) => ziel(k.konto));
  const ek = summen.werte.eigenkapital;
  const vorhanden = await kontext.db.geschaeftsjahr.findFirst({ where: { gesellschaftId: g.id, jahr }, select: { status: true } });
  return {
    dateiname: gelesen.it.datei.dateiname,
    datei: dateiAngaben(gelesen.it, gelesen.fd),
    gesellschaftId: g.id,
    gesellschaft: g.name,
    jahr,
    beginn,
    ende,
    rahmen,
    kopf: susa.kopf,
    unlesbar: susa.unlesbar,
    konten: susa.konten.map((k) => ({ konto: k.konto, bezeichnung: k.bezeichnung, saldo: k.saldo.toFixed(2), vorschlag: standardZiel(k.konto, rahmen), ziel: ziel(k.konto) })),
    werte: Object.fromEntries(Object.entries(summen.werte).map(([p, w]) => [p, w!.toFixed(2)])),
    jahresergebnis: summen.jahresergebnis?.toFixed(2) ?? null,
    // Vor dem Abschluss enthalten die Kapitalkonten das laufende Ergebnis noch nicht.
    eigenkapital: ek && summen.jahresergebnis ? ek.plus(summen.jahresergebnis).toFixed(2) : null,
    aktiva: summen.aktiva.toFixed(2),
    passiva: summen.passiva.toFixed(2),
    differenz: summen.jahresergebnis ? summen.aktiva.minus(summen.passiva).toFixed(2) : null,
    offen: summen.offen.length,
    vorhanden: vorhanden?.status ?? null,
  };
}

function leseEingabe(fd: FormData): Eingabe | null {
  try {
    const x = JSON.parse(String(fd.get("eingabeJson") ?? "null")) as Eingabe | null;
    if (!x || typeof x.ablage !== "string") return null;
    return {
      ...x,
      blatt: typeof x.blatt === "string" ? x.blatt : "",
      spalten: typeof x.spalten === "string" ? x.spalten : "",
      zuordnung: typeof x.zuordnung === "object" && x.zuordnung ? x.zuordnung : {},
    };
  } catch {
    return null;
  }
}

export async function datevVorschau(_v: DatevErgebnis, fd: FormData): Promise<DatevErgebnis> {
  let vorschau: DatevVorschau | undefined;
  let frage: TabellenRueckfrage | undefined;
  const ergebnis = await fuehreAus(async () => {
    const { kontext, t } = await datevKontext();
    let e = leseEingabe(fd);
    if (!e) {
      const datei = await importDatei(kontext.db, kontext.mandant.id, fd, t);
      e = {
        ablage: datei.ablage,
        dateiname: datei.dateiname,
        blatt: String(fd.get("blatt") ?? ""),
        spalten: String(fd.get("zuordnung") ?? ""),
        gesellschaftId: String(fd.get("gesellschaftId") ?? ""),
        jahr: String(fd.get("jahr") ?? "").trim(),
        beginn: String(fd.get("beginn") ?? ""),
        ende: String(fd.get("ende") ?? ""),
        rahmen: String(fd.get("rahmen") ?? ""),
        zuordnung: {},
      };
    }
    const gelesen = await leseDatei(kontext, t, e);
    if (leseSusa(gelesen.it.csv).fehler) {
      frage = rueckfrage(gelesen.it, "DATEV", t.datev.spaltenNamen);
      return;
    }
    vorschau = await plane(kontext, t, e, gelesen);
  });
  return ergebnis.fehler ? { fehler: ergebnis.fehler } : frage ? { rueckfrage: frage } : { vorschau };
}

/** Legt das Geschäftsjahr als Entwurf an oder aktualisiert einen Entwurf; endgültige Jahre bleiben unverändert. */
export async function datevUebernehmen(_v: { fehler?: string; ok?: string; importId?: string }, fd: FormData) {
  let importId: string | undefined;
  const ergebnis = await fuehreAus(async () => {
    const { kontext, t } = await datevKontext();
    const td = t.datev;
    const e = leseEingabe(fd);
    if (!e) throw new EingabeFehler(t.importe.keineDatei);
    const gelesen = await leseDatei(kontext, t, e);
    const v = await plane(kontext, t, e, gelesen);
    pruefeDoppeltBestaetigt(gelesen.it.datei, fd, t);
    if (v.vorhanden === "ENDGUELTIG") throw new EingabeFehler(td.endgueltigVorhanden);
    const daten: Record<string, unknown> = {
      beginn: alsDbDatum(v.beginn),
      ende: alsDbDatum(v.ende),
      quelle: "SONSTIGE",
      quelleText: fuelle(td.quelleText, { datei: v.dateiname, rahmen: v.rahmen }).slice(0, 300),
      status: "ENTWURF",
      notiz: v.offen > 0 ? fuelle(td.notizOffen, { anzahl: v.offen }) : null,
      jahresergebnis: v.jahresergebnis,
      eigenkapital: v.eigenkapital,
    };
    for (const p of POSTEN) if (p !== "eigenkapital") daten[p] = v.werte[p] ?? null;
    let bisher: { id: string } | null = null;
    const vorgang = await fuehreImportDurch(
      kontext,
      {
        art: "DATEV",
        dateiname: v.dateiname,
        gesellschaftId: v.gesellschaftId,
        stand: v.ende,
        original: { daten: gelesen.it.datei.daten, dateiname: v.dateiname, titel: `${t.importprotokoll.arten.DATEV} ${v.gesellschaft} ${v.jahr}`, datum: v.ende, bezug: { gesellschaftId: v.gesellschaftId } },
      },
      t,
      async (db) => {
        bisher = await db.geschaeftsjahr.findFirst({ where: { gesellschaftId: v.gesellschaftId, jahr: v.jahr }, select: { id: true } });
        if (bisher) await db.geschaeftsjahr.update({ where: { id: bisher.id }, data: daten as never });
        else await db.geschaeftsjahr.create({ data: { ...daten, gesellschaftId: v.gesellschaftId, jahr: v.jahr } as never });
        return { zahlen: { konten: v.konten.length, offenKonten: v.offen, entwurfNeu: bisher ? 0 : 1, entwurfAktualisiert: bisher ? 1 : 0 } };
      },
    );
    await merkeZuordnung(kontext.db, gelesen.it, "DATEV");
    importId = vorgang.vorgangId;
    refresh();
    return { ok: fuelle(bisher ? td.aktualisiert : td.angelegt, { jahr: v.jahr, gesellschaft: v.gesellschaft }) };
  });
  return { ...ergebnis, importId };
}
