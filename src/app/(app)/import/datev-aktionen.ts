"use server";

import { refresh } from "next/cache";
import { fuelle, texte, type Texte } from "@/i18n";
import { pruefeZugriff, type Kontext } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { alsDbDatum, istIsoDatum, type IsoDatum } from "@/lib/datum";
import { erlaubt } from "@/lib/daten/portfolio";
import { EingabeFehler, fuehreAus } from "@/lib/formular";
import { dekodiere } from "@/lib/import/csv";
import { leseSusa, POSTEN, standardZiel, summiere, type Kontenrahmen, type Posten, type Ziel } from "@/lib/import/datev";

const MAX_MB = 5;
const RAHMEN = ["SKR03", "SKR04"] as const;
const ZIELE = new Set<string>([...POSTEN, "ignorieren"]);

export interface DatevVorschau {
  dateiname: string;
  text: string;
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
export type DatevErgebnis = { fehler?: string; vorschau?: DatevVorschau };

type Eingabe = { dateiname: string; text: string; gesellschaftId: string; jahr: string; beginn: string; ende: string; rahmen: string; zuordnung: Record<string, string> };

async function datevKontext() {
  const kontext = await pruefeZugriff("import", "schreiben");
  const t = texte(kontext.mandant.sprache);
  if (!darf(kontext.rechte, "gesellschaften", "schreiben")) throw new EingabeFehler(t.fehler.unbekannt);
  return { kontext, t };
}

async function plane(kontext: Kontext, t: Texte, e: Eingabe): Promise<DatevVorschau> {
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
  const susa = leseSusa(e.text);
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
    dateiname: e.dateiname,
    text: e.text,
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
    if (!x || typeof x.text !== "string") return null;
    return { ...x, zuordnung: typeof x.zuordnung === "object" && x.zuordnung ? x.zuordnung : {} };
  } catch {
    return null;
  }
}

export async function datevVorschau(_v: DatevErgebnis, fd: FormData): Promise<DatevErgebnis> {
  let vorschau: DatevVorschau | undefined;
  const ergebnis = await fuehreAus(async () => {
    const { kontext, t } = await datevKontext();
    let e = leseEingabe(fd);
    if (!e) {
      const datei = fd.get("datei");
      if (!(datei instanceof File) || datei.size === 0) throw new EingabeFehler(t.importe.keineDatei);
      if (datei.size > MAX_MB * 1024 * 1024) throw new EingabeFehler(fuelle(t.importe.dateiZuGross, { mb: MAX_MB }));
      e = {
        dateiname: datei.name.slice(0, 200),
        text: dekodiere(new Uint8Array(await datei.arrayBuffer())),
        gesellschaftId: String(fd.get("gesellschaftId") ?? ""),
        jahr: String(fd.get("jahr") ?? "").trim(),
        beginn: String(fd.get("beginn") ?? ""),
        ende: String(fd.get("ende") ?? ""),
        rahmen: String(fd.get("rahmen") ?? ""),
        zuordnung: {},
      };
    }
    vorschau = await plane(kontext, t, e);
  });
  return ergebnis.fehler ? { fehler: ergebnis.fehler } : { vorschau };
}

/** Legt das Geschäftsjahr als Entwurf an oder aktualisiert einen Entwurf; endgültige Jahre bleiben unverändert. */
export async function datevUebernehmen(_v: { fehler?: string; ok?: string }, fd: FormData) {
  return fuehreAus(async () => {
    const { kontext, t } = await datevKontext();
    const td = t.datev;
    const e = leseEingabe(fd);
    if (!e) throw new EingabeFehler(t.importe.keineDatei);
    const v = await plane(kontext, t, e);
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
    const bisher = await kontext.db.geschaeftsjahr.findFirst({ where: { gesellschaftId: v.gesellschaftId, jahr: v.jahr }, select: { id: true } });
    if (bisher) await kontext.db.geschaeftsjahr.update({ where: { id: bisher.id }, data: daten as never });
    else await kontext.db.geschaeftsjahr.create({ data: { ...daten, gesellschaftId: v.gesellschaftId, jahr: v.jahr } as never });
    await kontext.db.importvorgang.create({
      data: {
        art: "DATEV",
        stand: alsDbDatum(v.ende),
        dateiname: v.dateiname,
        benutzerId: kontext.benutzer.id,
        ergebnis: { konten: v.konten.length, offenKonten: v.offen, entwurfNeu: bisher ? 0 : 1, entwurfAktualisiert: bisher ? 1 : 0 },
      } as never,
    });
    refresh();
    return { ok: fuelle(bisher ? td.aktualisiert : td.angelegt, { jahr: v.jahr, gesellschaft: v.gesellschaft }) };
  });
}
