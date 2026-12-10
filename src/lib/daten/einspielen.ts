import "server-only";
import { fuelle, type Texte } from "@/i18n";
import type { Kontext } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { DOKUMENT_TYPEN, MAX_DOKUMENT_MB, dokumentTypAusInhalt, lese, pfadAufDisk, speichere } from "@/lib/dateispeicher";
import { alsDbDatum, heute, istIsoDatum, type IsoDatum } from "@/lib/datum";
import { erkenneText } from "@/lib/dokument-text";
import type { FassungEntscheidung } from "@/lib/einspielen/aktualitaet";
import { automatikWahl, type AutomatikErgebnis } from "@/lib/einspielen/automatik";
import { ART_INFO, ART_SEITE, istEinspielArt, type EinspielArt, type ZielArt } from "@/lib/einspielen/arten";
import { erkenneArt, kombiniereArt, kombiniereObjekt, ordneZu, type ArtErkennung, type GelernteRegel, type Kandidat, type ObjektBezug, type ObjektErkennung, type TabellenBlatt } from "@/lib/einspielen/erkennung";
import { erkenneFormat, type DateiFormat } from "@/lib/einspielen/format";
import { findeStichtag } from "@/lib/einspielen/stichtag";
import { hindernisAus, zaehle, type Erkennung, type Hindernis, type Vorschlag } from "@/lib/einspielen/vorschlag";
import type { Formatierer } from "@/lib/format";
import { EingabeFehler } from "@/lib/eingabe-fehler";
import { KiFehler, fuehreEinspielErkennungDurch, kiModus } from "@/lib/ki-claude";
import { eingangsText, ladeRegeln, lerneAusBestaetigung } from "./eingang";
import { ADAPTER, type EingangDaten, type Herkunft, type PlanEingabe, type Wahl } from "./einspielen-arten";
import { FORMAT_TYP, MAX_DATEIEN_JE_ABLAGE, leseTabellenText, packeAus, textSeite, type EinspielDatei } from "./einspielen-lesen";
import { IMPORT_KATEGORIE, frueherEingespielt, fuehreImportDurch, protokolliereAblehnung, pruefsummeVon } from "./importvorgang";
import { erlaubt } from "./portfolio";
import { versicherungFilter } from "./versicherungen";

/**
 * Die Einspiel-Pipeline (einmal für Fenster, Import-Adresse und Team-Postfach): Jede Datei wird zuerst ein
 * `Eingang` (Quelle FENSTER), dann Lesen → Erkennen → Zuordnen → Auslesen → Abgleichen → Vorschlag. Übernommen
 * wird nur nach Bestätigung, als ein Importvorgang. Die KI liest nur und schreibt nie in die Datenbank.
 */

const zahlAus = (roh: string | undefined, standard: number) => (roh && /^\d+$/.test(roh) ? Number(roh) : standard);
/** Kostenbremse: höchstens so viele KI-Aufrufe je Lauf (eine Ablage im Fenster) und je Tag und Mandant. */
export const kiGrenzen = (env: Record<string, string | undefined> = process.env) => ({ lauf: zahlAus(env.KI_EINSPIELEN_MAX_LAUF, 25), tag: zahlAus(env.KI_EINSPIELEN_MAX_TAG, 200) });

const ZWECK = "einspielen";

/** Zählt die KI-Aufrufe eines Laufs und des Tages; über der Grenze bleiben Dateien als „wartet“ liegen. */
export class KiBremse {
  private lauf = 0;
  constructor(
    private readonly kontext: Kontext,
    private readonly grenzen = kiGrenzen(),
  ) {}

  async lage(): Promise<"ja" | "nichtVerfuegbar" | "grenze"> {
    const modus = kiModus();
    if (modus === "aus" || !darf(this.kontext.rechte, "kiAssistent", "schreiben")) return "nichtVerfuegbar";
    if (modus === "demo") return "ja";
    if (this.lauf >= this.grenzen.lauf) return "grenze";
    const v = await this.kontext.db.kiVerbrauch.findFirst({ where: { tag: alsDbDatum(heute()), zweck: ZWECK }, select: { anzahl: true } });
    return (v?.anzahl ?? 0) >= this.grenzen.tag ? "grenze" : "ja";
  }

  async zaehle(): Promise<void> {
    this.lauf++;
    const tag = alsDbDatum(heute());
    const v = await this.kontext.db.kiVerbrauch.findFirst({ where: { tag, zweck: ZWECK }, select: { id: true } });
    if (v) await this.kontext.db.kiVerbrauch.update({ where: { id: v.id }, data: { anzahl: { increment: 1 } } });
    else await this.kontext.db.kiVerbrauch.create({ data: { tag, zweck: ZWECK, anzahl: 1 } as never });
  }
}

// ---------------------------------------------------------------------------
// Kandidaten für die Zuordnung (nur sichtbare Objekte)

export async function ladeKandidaten(kontext: Kontext): Promise<Kandidat[]> {
  const { db } = kontext;
  const sicht = await sichtbarkeit(kontext);
  const tag = alsDbDatum(heute());
  const [gesellschaften, haeuser, kredite, versicherungen, vertraege] = await Promise.all([
    db.gesellschaft.findMany({ where: { id: erlaubt(sicht.gesellschaftIds) }, select: { id: true, name: true } }),
    db.haus.findMany({ where: { id: erlaubt(sicht.hausIds) }, select: { id: true, bezeichnung: true, strasse: true, ort: true, hvKonten: { select: { iban: true } } } }),
    db.kredit.findMany({ where: { gesellschaftId: erlaubt(sicht.gesellschaftIds) }, select: { id: true, bezeichnung: true, iban: true, kreditnummer: true, gesellschaft: { select: { name: true } } } }),
    db.versicherung.findMany({ where: versicherungFilter(sicht), select: { id: true, versicherer: true, policennummer: true, haus: { select: { bezeichnung: true } }, gesellschaft: { select: { name: true } } } }),
    db.mietverhaeltnis.findMany({
      where: { einheit: { hausId: erlaubt(sicht.hausIds) }, OR: [{ ende: null }, { ende: { gte: tag } }] },
      select: { id: true, mieter: { select: { name: true } }, einheit: { select: { bezeichnung: true, haus: { select: { bezeichnung: true } } } } },
      take: 20000,
    }),
  ]);
  const leer = { ibans: [] as string[], kennungen: [] as string[], adressen: [] as string[], namen: [] as string[] };
  return [
    ...gesellschaften.map((g): Kandidat => ({ ...leer, art: "gesellschaft", id: g.id, name: g.name, namen: [g.name] })),
    ...haeuser.map((h): Kandidat => ({ ...leer, art: "haus", id: h.id, name: h.bezeichnung, ibans: h.hvKonten.flatMap((k) => (k.iban ? [k.iban] : [])), adressen: [h.strasse ?? ""].filter(Boolean), namen: [h.bezeichnung] })),
    ...kredite.map((k): Kandidat => ({ ...leer, art: "kredit", id: k.id, name: `${k.bezeichnung} (${k.gesellschaft.name})`, ibans: [k.iban ?? ""].filter(Boolean), kennungen: [k.kreditnummer ?? ""].filter(Boolean) })),
    ...versicherungen.map((v): Kandidat => ({ ...leer, art: "versicherung", id: v.id, name: [v.haus?.bezeichnung ?? v.gesellschaft.name, v.versicherer, v.policennummer].filter(Boolean).join(" · "), kennungen: [v.policennummer ?? ""].filter(Boolean) })),
    ...vertraege.map((m): Kandidat => ({ ...leer, art: "mietverhaeltnis", id: m.id, name: `${m.einheit.haus.bezeichnung} · ${m.einheit.bezeichnung} · ${m.mieter.name}`, namen: [m.mieter.name] })),
  ];
}

async function ladeGelernteRegeln(kontext: Kontext): Promise<GelernteRegel[]> {
  const regeln = await ladeRegeln(kontext.db);
  return regeln.flatMap((r) => (r.objekt && (r.merkmal === "IBAN" || r.merkmal === "KENNUNG") ? [{ merkmal: r.merkmal, wert: r.wert, objekt: r.objekt as ObjektBezug, geaendertAm: r.geaendertAm }] : []));
}

export type Grundlage = { kandidaten: Kandidat[]; regeln: GelernteRegel[] };
export const ladeGrundlage = async (kontext: Kontext): Promise<Grundlage> => ({ kandidaten: await ladeKandidaten(kontext), regeln: await ladeGelernteRegeln(kontext) });

// ---------------------------------------------------------------------------
// Schritt 1: Aufnahme als Eingang

type Aufgenommen = { eingang: EingangDaten; format: DateiFormat; blaetter: TabellenBlatt[]; mailtext: string | null };

/** Herkunft einer Datei, die nicht aus dem Fenster kommt (Import-Adresse, Team-Postfach). */
export type MailHerkunft = { quelle: "IMPORT_ADRESSE" | "TEAM_POSTFACH"; eingangMailId: string | null; absenderAdresse: string | null; betreff: string | null; /** fremder oder verdächtiger Absender: nur aufbewahren */ quarantaene?: boolean };

async function nimmAuf(kontext: Kontext, d: EinspielDatei, mail: MailHerkunft | null = null): Promise<Aufgenommen> {
  const format = d.format as Exclude<DateiFormat, "heic" | "xls" | "eml" | "msg" | "zip">;
  const bild = format === "pdf" || format === "bild";
  const mime = bild ? dokumentTypAusInhalt(d.daten) : FORMAT_TYP[format]!.mimeType;
  if (!mime) throw new EingabeFehler("typ");
  const endung = bild ? DOKUMENT_TYPEN[mime] : FORMAT_TYP[format]!.endung;
  const speicherPfad = await speichere(kontext.mandant.id, "eingang", endung, d.daten);
  let seiten: string[] = [];
  let blaetter: TabellenBlatt[] = [];
  let textQuelle: "PDF_TEXT" | "OCR" | "KEINE" = "KEINE";
  let textHinweis: string | null = null;
  let seitenAnzahl: number | null = null;
  try {
    if (bild) {
      const text = await erkenneText(pfadAufDisk(speicherPfad), mime);
      seiten = text.seiten.map((s) => s.replace(/\u0000/g, ""));
      textQuelle = text.quelle;
      textHinweis = text.hinweis;
      seitenAnzahl = text.seitenAnzahl;
    } else if (format === "csv" || format === "xlsx") {
      const tab = await leseTabellenText(d.daten, format);
      seiten = tab.seiten;
      blaetter = tab.blaetter;
    } else seiten = textSeite(d.daten);
  } catch (fehler) {
    console.error("Text der eingespielten Datei nicht lesbar", fehler);
  }
  const pruefsumme = pruefsummeVon(d.daten);
  const dateiname = (d.dateiname || "Datei").slice(0, 255);
  const neu = await kontext.db.eingang.create({
    data: {
      quelle: mail?.quelle ?? "FENSTER",
      status: mail?.quarantaene ? "QUARANTAENE" : "ZU_PRUEFEN",
      dateiname,
      mimeType: mime,
      groesseBytes: d.daten.length,
      speicherPfad,
      pruefsumme,
      seiten,
      textQuelle,
      textHinweis,
      seitenAnzahl,
      absenderHinweis: d.aus?.slice(0, 200) ?? null,
      mailtext: d.mailtext,
      hochgeladenVonId: kontext.benutzer.id,
      ...(mail ? { eingangMailId: mail.eingangMailId, absenderAdresse: mail.absenderAdresse, betreff: mail.betreff } : {}),
    } as never,
    select: { id: true },
  });
  return { eingang: { id: neu.id, dateiname, seiten, daten: d.daten, pruefsumme }, format, blaetter, mailtext: d.mailtext };
}

// ---------------------------------------------------------------------------
// Schritte 2 und 3: Erkennen und Zuordnen (erst ohne KI, dann mit festem Schema)

const KI_KANDIDATEN = 40;

/** Kandidatenliste für die KI: Treffer zuerst, dann Häuser, Gesellschaften und Kredite; Mieter nur, wenn ihr Name in der Datei steht. */
function kiKandidaten(ziel: ZielArt[], ohne: ObjektErkennung, g: Grundlage) {
  const treffer = [ohne.objekt, ...ohne.konkurrenz].filter((x): x is ObjektBezug => !!x);
  const rest = g.kandidaten.filter((k) => ziel.includes(k.art) && k.art !== "mietverhaeltnis" && !treffer.some((x) => x.id === k.id));
  const liste = [...treffer.map((x) => g.kandidaten.find((k) => k.id === x.id && k.art === x.art)).filter((k): k is Kandidat => !!k), ...rest].slice(0, KI_KANDIDATEN);
  const kuerzel = new Map<string, ObjektBezug>();
  const zeilen = liste.map((k, i) => {
    const code = `O${String(i + 1).padStart(2, "0")}`;
    kuerzel.set(code, { art: k.art, id: k.id, name: k.name });
    return { kuerzel: code, art: k.art, name: k.name, merkmale: [...k.adressen, ...k.kennungen].slice(0, 3) };
  });
  return { zeilen, kuerzel };
}

type Vorgabe = { art?: EinspielArt; objekt?: ObjektBezug | null; stichtag?: IsoDatum | null };

export async function erkenne(
  kontext: Kontext,
  t: Texte,
  e: { format: DateiFormat; dateiname: string; seiten: string[]; blaetter?: TabellenBlatt[]; hinweis: string | null; mailtext: string | null; vorbelegung: ObjektBezug | null; nurMailtext?: boolean },
  g: Grundlage,
  bremse: KiBremse,
  vorgabe: Vorgabe = {},
): Promise<Erkennung> {
  const text = e.seiten.join("\n");
  const hinweis = [e.hinweis, e.mailtext].filter(Boolean).join("\n") || null;
  const benutzer = { schluessel: "benutzer" as const, werte: {} };
  let art: ArtErkennung = vorgabe.art ? { art: vorgabe.art, sicherheit: "hoch", gruende: [benutzer], alternativen: [], ueber: "benutzer" } : erkenneArt({ format: e.format, dateiname: e.dateiname, hinweis, blaetter: e.blaetter, text });
  const ordne = (a: EinspielArt): ObjektErkennung =>
    vorgabe.objekt ? { objekt: vorgabe.objekt, sicherheit: "hoch", gruende: [benutzer], konkurrenz: [], ueber: "benutzer" } : ordneZu({ text: `${e.dateiname}\n${text}`, ziel: ART_INFO[a].ziel, kandidaten: g.kandidaten, regeln: g.regeln, vorbelegung: e.vorbelegung });
  let objekt = ordne(art.art);
  // Ein Stichtag in der Zukunft ist kein Stand der Datei (z. B. „Zinsbindung bis …“): dann lieber nachfragen.
  const gefunden = vorgabe.stichtag ? null : findeStichtag({ hinweis: e.hinweis, text, dateiname: e.dateiname });
  const fund = gefunden && gefunden.datum <= heute() ? gefunden : null;
  let stichtag: Erkennung["stichtag"] = vorgabe.stichtag ? { datum: vorgabe.stichtag, quelle: "benutzer", beleg: "" } : fund;

  const info = ART_INFO[art.art];
  const noetig = art.sicherheit !== "hoch" || (info.ziel.length > 0 && objekt.sicherheit !== "hoch") || (info.stichtagNoetig && !stichtag);
  let ki: Erkennung["ki"] = "nichtNoetig";
  let kiModell: string | null = null;
  // Mailtexte ohne Anhang gehen nicht an die KI; ohne lesbaren Text gibt es nichts zu erkennen.
  if (noetig && !e.nurMailtext && text.trim()) {
    const modus = kiModus();
    const lage = modus === "demo" ? "demo" : await bremse.lage();
    if (lage === "demo") ki = "demo";
    else if (lage !== "ja") ki = lage;
    else {
      const k = kiKandidaten(ART_INFO[art.art].ziel.length ? ART_INFO[art.art].ziel : ["haus", "gesellschaft", "kredit"], objekt, g);
      try {
        await bremse.zaehle();
        const a = await fuehreEinspielErkennungDurch({ dateiname: e.dateiname, text, hinweis, kandidaten: k.zeilen }, t);
        ki = "genutzt";
        kiModell = a.modell;
        if (!vorgabe.art) {
          const vorher = art.art;
          art = kombiniereArt(art, a.erkennung);
          if (art.art !== vorher && !vorgabe.objekt) objekt = ordne(art.art);
        }
        if (!vorgabe.objekt && ART_INFO[art.art].ziel.length > 0) {
          const passend = new Map([...k.kuerzel].filter(([, o]) => ART_INFO[art.art].ziel.includes(o.art)));
          objekt = kombiniereObjekt(objekt, a.erkennung, passend);
        }
        if (!stichtag && a.erkennung.stichtag && a.erkennung.stichtag.datum <= heute()) stichtag = { datum: a.erkennung.stichtag.datum, quelle: "ki", beleg: a.erkennung.stichtag.beleg };
      } catch (fehler) {
        if (!(fehler instanceof KiFehler)) console.error(fehler);
        ki = "fehler";
      }
    }
  }
  return { format: e.format, art, objekt, stichtag, ki, kiModell, hinweis: e.hinweis };
}

// ---------------------------------------------------------------------------
// Schritte 4 bis 6: Auslesen, Abgleichen, Vorschlag

const RUECKFRAGE: ReadonlySet<Hindernis> = new Set(["artUnklar", "objektFehlt", "stichtagFehlt", "kiNichtVerfuegbar", "kiGrenze", "nichtLesbar", "spaltenFehlen", "keinRecht", "zielFehlt"]);
export const statusAus = (v: Vorschlag): "OFFEN" | "RUECKFRAGE" => (v.hindernis && RUECKFRAGE.has(v.hindernis) ? "RUECKFRAGE" : "OFFEN");

export async function baueVorschlag(
  kontext: Kontext,
  t: Texte,
  f: Formatierer,
  eingang: EingangDaten,
  erkennung: Erkennung,
  bisher: Vorschlag | null,
  bremse: KiBremse,
): Promise<Vorschlag> {
  const art = erkennung.art.art;
  const leer = { zeilen: [], angaben: {}, hindernisWerte: {}, seite: null };
  const frueher = await frueherEingespielt(kontext.db, eingang.pruefsumme);
  const doppelt = frueher ? { importId: frueher.id, am: frueher.erstelltAm.toISOString() } : null;
  let hindernis = hindernisAus({ art, artSicherheit: erkennung.art.sicherheit, hatObjekt: !!erkennung.objekt.objekt, hatStichtag: !!erkennung.stichtag });
  if (hindernis === "seite") {
    const o = erkennung.objekt.objekt;
    const seite = ART_SEITE[art] ?? (art === "GUTACHTEN" && o ? `/haeuser/${o.id}` : "/import");
    return { ...leer, erkennung, hindernis, seite, doppelt };
  }
  if (hindernis) return { ...leer, erkennung, hindernis, doppelt };
  const adapter = ADAPTER[art];
  if (!adapter) return { ...leer, erkennung, hindernis: "nurAblage", doppelt };
  if (!darf(kontext.rechte, adapter.recht, "schreiben")) return { ...leer, erkennung, hindernis: "keinRecht", hindernisWerte: { bereich: t.rechte.bereiche[adapter.recht] }, doppelt };
  const eingabe: PlanEingabe = { kontext, t, f, eingang, erkennung, bisher: bisher ? { angaben: bisher.angaben, auslese: bisher.auslese } : null, ki: await bremse.lage() };
  let plan;
  try {
    plan = await adapter.plane(eingabe);
  } catch (fehler) {
    if (!(fehler instanceof EingabeFehler)) throw fehler;
    return { ...leer, erkennung, hindernis: "nichtLesbar", hindernisWerte: { grund: fehler.message }, doppelt };
  }
  if (plan.kiGenutzt) await bremse.zaehle();
  const mitStichtag: Erkennung = plan.stichtag ? { ...erkennung, stichtag: { datum: plan.stichtag.datum, quelle: "datei", beleg: plan.stichtag.beleg.slice(0, 160) } } : erkennung;
  hindernis = plan.hindernis ?? null;
  if (!hindernis) {
    const z = zaehle(plan.zeilen);
    if (z.neu + z.geaendert + z.aelter + z.konflikt + z.ohneStichtag === 0) hindernis = "nichtsNeues";
  }
  return { erkennung: mitStichtag, zeilen: plan.zeilen, angaben: plan.angaben, hindernis, hindernisWerte: plan.hindernisWerte ?? {}, doppelt, seite: null, auslese: plan.auslese };
}

// ---------------------------------------------------------------------------
// Sitzungen und Nachrichten

export type Vorbelegung = ObjektBezug | null;

/**
 * Sitzungen, die ein Benutzer sieht: die eigenen und, mit ganzem Datenbestand, die gemeinsamen Sitzungen der
 * Import-Adresse und des Team-Postfachs (ohne Benutzer; dort liegt, was auf Prüfung wartet).
 */
export async function sitzungSicht(kontext: Kontext) {
  const sicht = await sichtbarkeit(kontext);
  const ganz = sicht.hausIds === "alle" && sicht.gesellschaftIds === "alle";
  return ganz ? { OR: [{ benutzerId: kontext.benutzer.id }, { benutzerId: null }] } : { benutzerId: kontext.benutzer.id };
}

/** Löst die Vorbelegung („Du bist bei Haus Lindenhof“) im Datenumfang des Benutzers auf. */
export async function ladeVorbelegung(kontext: Kontext, art: string | null | undefined, id: string | null | undefined): Promise<Vorbelegung> {
  if (!id || (art !== "haus" && art !== "gesellschaft" && art !== "kredit")) return null;
  const sicht = await sichtbarkeit(kontext);
  if (art === "haus") {
    const h = await kontext.db.haus.findFirst({ where: { id: erlaubt(sicht.hausIds, id) }, select: { id: true, bezeichnung: true } });
    return h ? { art, id: h.id, name: h.bezeichnung } : null;
  }
  if (art === "gesellschaft") {
    const g = await kontext.db.gesellschaft.findFirst({ where: { id: erlaubt(sicht.gesellschaftIds, id) }, select: { id: true, name: true } });
    return g ? { art, id: g.id, name: g.name } : null;
  }
  const k = await kontext.db.kredit.findFirst({ where: { id, gesellschaftId: erlaubt(sicht.gesellschaftIds) }, select: { id: true, bezeichnung: true } });
  return k ? { art, id: k.id, name: k.bezeichnung } : null;
}

/** Jüngste eigene Sitzung zum selben Objekt (bzw. ohne Objekt), sonst null. */
export async function findeSitzung(kontext: Kontext, vorbelegung: Vorbelegung, id?: string | null) {
  const eigene = { benutzerId: kontext.benutzer.id };
  const wahl = { id: true, objektArt: true, objektId: true, quelle: true, benutzerId: true } as const;
  if (id) return kontext.db.einspielsitzung.findFirst({ where: { id, ...(await sitzungSicht(kontext)) }, select: wahl });
  return kontext.db.einspielsitzung.findFirst({ where: { ...eigene, objektArt: vorbelegung?.art ?? null, objektId: vorbelegung?.id ?? null }, orderBy: { geaendertAm: "desc" }, select: wahl });
}

async function sitzungFuer(kontext: Kontext, sitzungId: string | null, vorbelegung: Vorbelegung, neu: boolean): Promise<string> {
  if (sitzungId) {
    const s = await kontext.db.einspielsitzung.findFirst({ where: { id: sitzungId, benutzerId: kontext.benutzer.id }, select: { id: true } });
    if (s) return s.id;
  }
  if (!neu) {
    const s = await findeSitzung(kontext, vorbelegung);
    if (s) return s.id;
  }
  const s = await kontext.db.einspielsitzung.create({ data: { benutzerId: kontext.benutzer.id, objektArt: vorbelegung?.art ?? null, objektId: vorbelegung?.id ?? null } as never, select: { id: true } });
  return s.id;
}

export const neueSitzung = (kontext: Kontext, vorbelegung: Vorbelegung) => sitzungFuer(kontext, null, vorbelegung, true);

const ohneAuslese = (v: Vorschlag): Vorschlag => {
  const { auslese: _weg, ...rest } = v;
  void _weg;
  return rest;
};

export type NachrichtAnsicht = {
  id: string;
  rolle: "BENUTZER" | "KI";
  text: string | null;
  dateiname: string | null;
  eingangId: string | null;
  status: "OFFEN" | "RUECKFRAGE" | "UEBERNOMMEN" | "ABGELEGT" | "VERWORFEN" | "FEHLER" | null;
  vorschlag: Vorschlag | null;
  importvorgang: { id: string; status: string; zusammenfassung: string | null; automatisch: boolean } | null;
  dokumentId: string | null;
  kiFrageId: string | null;
  erstelltAm: Date;
};

export async function ladeNachrichten(kontext: Kontext, sitzungId: string): Promise<NachrichtAnsicht[]> {
  const liste = await kontext.db.einspielnachricht.findMany({
    where: { sitzungId, sitzung: await sitzungSicht(kontext) },
    orderBy: { erstelltAm: "asc" },
    select: { id: true, rolle: true, text: true, dateiname: true, eingangId: true, status: true, vorschlag: true, kiFrageId: true, erstelltAm: true, importvorgang: { select: { id: true, status: true, zusammenfassung: true, automatisch: true } }, eingang: { select: { dokumentId: true } } },
  });
  return liste.map(({ eingang, vorschlag, ...n }) => ({ ...n, vorschlag: vorschlag ? ohneAuslese(vorschlag as unknown as Vorschlag) : null, dokumentId: eingang?.dokumentId ?? null }));
}

export async function ladeSitzungen(kontext: Kontext, limit = 15) {
  const liste = await kontext.db.einspielsitzung.findMany({
    where: { benutzerId: kontext.benutzer.id },
    orderBy: { geaendertAm: "desc" },
    take: limit,
    select: { id: true, geaendertAm: true, objektArt: true, objektId: true, _count: { select: { nachrichten: true } }, nachrichten: { where: { dateiname: { not: null } }, orderBy: { erstelltAm: "asc" }, take: 3, select: { dateiname: true } } },
  });
  return liste.map((s) => ({ id: s.id, geaendertAm: s.geaendertAm, anzahl: s._count.nachrichten, dateien: s.nachrichten.map((n) => n.dateiname!) }));
}

// ---------------------------------------------------------------------------
// Einspielen: Dateien aufnehmen und je Datei einen Vorschlag anlegen

export type Ablage = { daten: Uint8Array; dateiname: string };

export async function spieleEin(
  kontext: Kontext,
  t: Texte,
  f: Formatierer,
  e: { sitzungId: string | null; dateien: Ablage[]; hinweis: string | null; vorbelegung: Vorbelegung },
): Promise<{ sitzungId: string; nachrichtIds: string[] }> {
  const te = t.einspielen;
  const sitzungId = await sitzungFuer(kontext, e.sitzungId, e.vorbelegung, false);
  const db = kontext.db;
  const namen = e.dateien.map((d) => d.dateiname).join(", ");
  await db.einspielnachricht.create({ data: { sitzungId, rolle: "BENUTZER", text: e.hinweis?.slice(0, 4000) ?? null, dateiname: namen.slice(0, 500) || null } as never });
  const nachrichtIds: string[] = [];
  const melde = async (dateiname: string, text: string) => {
    const n = await db.einspielnachricht.create({ data: { sitzungId, rolle: "KI", dateiname: dateiname.slice(0, 255), text, status: "FEHLER" } as never, select: { id: true } });
    nachrichtIds.push(n.id);
  };
  const dateien: EinspielDatei[] = [];
  for (const d of e.dateien) {
    if (d.daten.length > MAX_DOKUMENT_MB * 1024 * 1024) {
      await melde(d.dateiname, fuelle(te.abgelehnt.zuGross, { mb: MAX_DOKUMENT_MB }));
      continue;
    }
    const r = await packeAus(d.daten, d.dateiname);
    for (const a of r.abgelehnt) await melde(a.dateiname, te.abgelehnt[a.grund]);
    dateien.push(...r.dateien);
  }
  const g = await ladeGrundlage(kontext);
  const bremse = new KiBremse(kontext);
  for (const [i, d] of dateien.entries()) {
    if (i >= MAX_DATEIEN_JE_ABLAGE) {
      await melde(d.dateiname, fuelle(te.abgelehnt.zuViele, { max: MAX_DATEIEN_JE_ABLAGE }));
      continue;
    }
    let a: Aufgenommen;
    try {
      a = await nimmAuf(kontext, d);
    } catch (fehler) {
      if (!(fehler instanceof EingabeFehler)) console.error(fehler);
      await melde(d.dateiname, te.abgelehnt.nichtLesbar);
      continue;
    }
    const erkennung = await erkenne(kontext, t, { format: a.format, dateiname: a.eingang.dateiname, seiten: a.eingang.seiten, blaetter: a.blaetter, hinweis: e.hinweis, mailtext: a.mailtext, vorbelegung: e.vorbelegung, nurMailtext: d.format === "text" && !!d.aus && !d.mailtext }, g, bremse);
    const vorschlag = await baueVorschlag(kontext, t, f, a.eingang, erkennung, null, bremse);
    await db.eingang.update({ where: { id: a.eingang.id }, data: { einspielung: vorschlag.erkennung as never, status: vorschlag.erkennung.art.sicherheit === "niedrig" ? "UNSICHER" : "ZU_PRUEFEN" } });
    const n = await db.einspielnachricht.create({ data: { sitzungId, rolle: "KI", eingangId: a.eingang.id, dateiname: a.eingang.dateiname, vorschlag: vorschlag as never, status: statusAus(vorschlag) } as never, select: { id: true } });
    nachrichtIds.push(n.id);
  }
  await db.einspielsitzung.update({ where: { id: sitzungId }, data: { geaendertAm: new Date() } });
  return { sitzungId, nachrichtIds };
}

/** Frage oder Hinweis ohne Datei: geht an den vorhandenen KI-Assistenten (keine zweite Logik). */
export async function merkeFrage(kontext: Kontext, e: { sitzungId: string | null; frage: string; vorbelegung: Vorbelegung; kiFrageId: string | null; text: string | null }): Promise<string> {
  const sitzungId = await sitzungFuer(kontext, e.sitzungId, e.vorbelegung, false);
  await kontext.db.einspielnachricht.create({ data: { sitzungId, rolle: "BENUTZER", text: e.frage.slice(0, 4000) } as never });
  await kontext.db.einspielnachricht.create({ data: { sitzungId, rolle: "KI", kiFrageId: e.kiFrageId, text: e.text } as never });
  await kontext.db.einspielsitzung.update({ where: { id: sitzungId }, data: { geaendertAm: new Date() } });
  return sitzungId;
}

// ---------------------------------------------------------------------------
// Aktionen auf einer Karte

type Geladen = { nachricht: { id: string; sitzungId: string; vorschlag: Vorschlag; quelle: Herkunft["quelle"] }; eingang: EingangDaten & { mimeType: string; speicherPfad: string; groesseBytes: number; textQuelle: string | null; textHinweis: string | null; seitenAnzahl: number | null; mailtext: string | null } };

async function ladeKarte(kontext: Kontext, t: Texte, nachrichtId: string): Promise<Geladen> {
  const n = await kontext.db.einspielnachricht.findFirst({
    where: { id: nachrichtId, sitzung: await sitzungSicht(kontext) },
    select: { id: true, sitzungId: true, status: true, vorschlag: true, eingang: true, sitzung: { select: { quelle: true } } },
  });
  if (!n || !n.eingang || !n.vorschlag) throw new EingabeFehler(t.einspielen.fehler.nichtGefunden);
  if (n.status !== "OFFEN" && n.status !== "RUECKFRAGE") throw new EingabeFehler(t.einspielen.fehler.schonErledigt);
  const e = n.eingang;
  if (e.status === "UEBERNOMMEN" || e.status === "ABGELEHNT") throw new EingabeFehler(t.einspielen.fehler.schonErledigt);
  const daten = new Uint8Array(await lese(e.speicherPfad));
  const seiten = Array.isArray(e.seiten) ? (e.seiten as unknown[]).map((s) => String(s ?? "")) : [];
  return {
    nachricht: { id: n.id, sitzungId: n.sitzungId, vorschlag: n.vorschlag as unknown as Vorschlag, quelle: n.sitzung.quelle },
    eingang: { id: e.id, dateiname: e.dateiname, seiten, daten, pruefsumme: e.pruefsumme, mimeType: e.mimeType, speicherPfad: e.speicherPfad, groesseBytes: e.groesseBytes, textQuelle: e.textQuelle, textHinweis: e.textHinweis, seitenAnzahl: e.seitenAnzahl, mailtext: e.mailtext },
  };
}

const objektBezug = (o: ObjektBezug | null) => ({
  gesellschaftId: o?.art === "gesellschaft" ? o.id : null,
  hausId: o?.art === "haus" ? o.id : null,
  kreditId: o?.art === "kredit" ? o.id : null,
  mietverhaeltnisId: o?.art === "mietverhaeltnis" ? o.id : null,
  versicherungId: o?.art === "versicherung" ? o.id : null,
});

function dokumentTitel(t: Texte, v: Vorschlag, dateiname: string) {
  const art = v.erkennung.art.art;
  if (art === "SONSTIGES") return dateiname;
  const stand = v.erkennung.stichtag ? `, ${t.einspielen.kopf.stichtag} ${v.erkennung.stichtag.datum.split("-").reverse().join(".")}` : "";
  return `${t.einspielen.arten[art]} ${v.erkennung.objekt.objekt?.name ?? dateiname}${stand}`.slice(0, 300);
}

/** Legt die Datei des Eingangs als bestätigtes Dokument ab (mit Text je Seite); die Datei selbst bleibt, wo sie ist. */
async function dokumentAusEingang(kontext: Kontext, t: Texte, k: Geladen, v: Vorschlag): Promise<string> {
  const e = k.eingang;
  const info = ART_INFO[v.erkennung.art.art];
  const stichtag = v.erkennung.stichtag?.datum ?? null;
  const dokument = await kontext.db.dokument.create({
    data: {
      titel: dokumentTitel(t, v, e.dateiname),
      kategorie: info.kategorie ?? (info.form === "dokument" ? null : IMPORT_KATEGORIE),
      jahr: stichtag ? Number(stichtag.slice(0, 4)) : null,
      dokumentDatum: stichtag ? alsDbDatum(stichtag) : null,
      speicherPfad: e.speicherPfad,
      dateiname: e.dateiname,
      mimeType: e.mimeType,
      groesseBytes: e.groesseBytes,
      pruefsumme: e.pruefsumme,
      bestaetigt: true,
      textQuelle: e.textQuelle,
      textHinweis: e.textHinweis,
      seitenAnzahl: e.seitenAnzahl,
      hochgeladenVonId: kontext.benutzer.id,
      ...objektBezug(v.erkennung.objekt.objekt),
    } as never,
    select: { id: true },
  });
  if (info.form === "dokument" && e.seiten.length) await kontext.db.dokumentSeite.createMany({ data: e.seiten.map((text, i) => ({ dokumentId: dokument.id, nummer: i + 1, text })) as never });
  return dokument.id;
}

async function schliesseAb(kontext: Kontext, k: Geladen, v: Vorschlag, daten: { status: "UEBERNOMMEN" | "ABGELEGT" | "VERWORFEN"; importvorgangId: string | null; dokumentId?: string | null }) {
  await kontext.db.eingang.update({
    where: { id: k.eingang.id },
    data: { status: daten.status === "VERWORFEN" ? "ABGELEHNT" : "UEBERNOMMEN", ...(daten.dokumentId ? { dokumentId: daten.dokumentId } : {}), bearbeitetVonId: kontext.benutzer.id, bearbeitetAm: new Date(), einspielung: v.erkennung as never },
  });
  await kontext.db.einspielnachricht.update({ where: { id: k.nachricht.id }, data: { status: daten.status, importvorgangId: daten.importvorgangId, vorschlag: v as never } });
}

export type UebernahmeWahl = { gewaehlt: string[]; konflikt: Record<string, FassungEntscheidung>; doppeltBestaetigt: boolean };

/**
 * Schritt 7: Übernimmt die angehakten Werte einer Karte als einen Importvorgang (alles oder nichts, rückgängig
 * machbar). Der Vorschlag wird aus der Datei neu berechnet; aus dem Browser kommt nur die Auswahl.
 */
export async function uebernimmKarte(kontext: Kontext, t: Texte, f: Formatierer, nachrichtId: string, wahl: UebernahmeWahl): Promise<{ vorgangId: string; zusammenfassung: string }> {
  const k = await ladeKarte(kontext, t, nachrichtId);
  return uebernimmGeladen(kontext, t, f, k, wahl, { quelle: k.nachricht.quelle, automatisch: false });
}

async function uebernimmGeladen(kontext: Kontext, t: Texte, f: Formatierer, k: Geladen, wahl: UebernahmeWahl, herkunft: Herkunft): Promise<{ vorgangId: string; zusammenfassung: string }> {
  const te = t.einspielen;
  const bremse = new KiBremse(kontext);
  const v = await baueVorschlag(kontext, t, f, k.eingang, k.nachricht.vorschlag.erkennung, k.nachricht.vorschlag, bremse);
  if (k.nachricht.vorschlag.automatik) v.automatik = k.nachricht.vorschlag.automatik;
  const adapter = ADAPTER[v.erkennung.art.art];
  if (v.hindernis || !adapter) throw new EingabeFehler(te.fehler.vorschlagVeraltet);
  if (v.doppelt && !wahl.doppeltBestaetigt) throw new EingabeFehler(t.importprotokoll.doppeltBestaetigen);
  const waehlbar = new Set(v.zeilen.filter((z) => z.waehlbar).map((z) => z.schluessel));
  const gewaehlt = new Set(wahl.gewaehlt.filter((s) => waehlbar.has(s)));
  const konflikt: Record<string, FassungEntscheidung> = {};
  // Konflikte nie automatisch: Jede Konfliktzeile braucht eine ausdrückliche Entscheidung.
  for (const z of v.zeilen.filter((x) => x.gruppe === "konflikt")) {
    const e = wahl.konflikt[z.schluessel];
    if (e !== "uebernehmen" && e !== "ablegen" && e !== "verwerfen") throw new EingabeFehler(te.fehler.konfliktOffen);
    konflikt[z.schluessel] = e;
  }
  const etwas = v.zeilen.some((z) => (z.gruppe === "konflikt" ? konflikt[z.schluessel] !== "verwerfen" : z.gruppe !== "unveraendert" && z.gruppe !== "fehler" && gewaehlt.has(z.schluessel)));
  if (!etwas) throw new EingabeFehler(te.fehler.nichtsGewaehlt);
  const w: Wahl = { gewaehlt, konflikt };
  const dokumentId = await dokumentAusEingang(kontext, t, k, v);
  let ergebnis;
  try {
    ergebnis = await adapter.uebernimm({ kontext, t, f, eingang: k.eingang, erkennung: v.erkennung, bisher: { angaben: v.angaben, auslese: v.auslese }, ki: "nichtVerfuegbar", wahl: w, dokumentId, plan: v, herkunft });
  } catch (fehler) {
    await kontext.db.dokument.delete({ where: { id: dokumentId } }).catch(() => undefined);
    throw fehler;
  }
  await schliesseAb(kontext, k, v, { status: "UEBERNOMMEN", importvorgangId: ergebnis.vorgangId, dokumentId });
  // Bestätigte Korrekturen werden zur Regel: Hat der Benutzer das Objekt selbst gewählt, merkt sich die App IBAN und Kennungen.
  const o = v.erkennung.objekt;
  if (o.ueber === "benutzer" && o.objekt && (o.objekt.art === "gesellschaft" || o.objekt.art === "haus" || o.objekt.art === "kredit") && !istNeuAnlage(v.erkennung.art.art, o.objekt.art)) {
    await lerneAusBestaetigung(kontext.db, { text: eingangsText({ betreff: null, mailtext: k.eingang.mailtext, seiten: k.eingang.seiten }), absenderAdresse: null, objekt: { art: o.objekt.art, id: o.objekt.id, name: o.objekt.name }, absenderArt: null, absenderName: null }, kontext.benutzer.id);
  }
  return ergebnis;
}

/** „Nur ablegen“: Die Datei wird als Dokument am erkannten Objekt abgelegt; Werte werden nicht übernommen. */
export async function legeKarteAb(kontext: Kontext, t: Texte, nachrichtId: string): Promise<{ vorgangId: string; dokumentId: string }> {
  if (!darf(kontext.rechte, "dokumente", "schreiben")) throw new EingabeFehler(fuelle(t.einspielen.hindernisse.keinRecht, { bereich: t.rechte.bereiche.dokumente }));
  const k = await ladeKarte(kontext, t, nachrichtId);
  const v = k.nachricht.vorschlag;
  const o = v.erkennung.objekt.objekt;
  const r = await fuehreImportDurch<string>(
    kontext,
    { art: "DOKUMENT", quelle: k.nachricht.quelle, dateiname: k.eingang.dateiname, eingangId: k.eingang.id, stand: v.erkennung.stichtag?.datum ?? null, gesellschaftId: o?.art === "gesellschaft" ? o.id : null, hausId: o?.art === "haus" ? o.id : null, kreditId: o?.art === "kredit" ? o.id : null },
    t,
    async () => {
      const dokumentId = await dokumentAusEingang(kontext, t, k, v);
      return { zahlen: { dokumente: 1 }, wert: dokumentId, dokumentId };
    },
  );
  await schliesseAb(kontext, k, v, { status: "ABGELEGT", importvorgangId: r.vorgangId, dokumentId: r.wert! });
  return { vorgangId: r.vorgangId, dokumentId: r.wert! };
}

/** „Verwerfen“: nichts wird übernommen; die Ablehnung steht im Importprotokoll. */
export async function verwirfKarte(kontext: Kontext, t: Texte, nachrichtId: string): Promise<void> {
  const k = await ladeKarte(kontext, t, nachrichtId);
  const v = k.nachricht.vorschlag;
  const o = v.erkennung.objekt.objekt;
  const vorgangId = await protokolliereAblehnung(
    kontext,
    { art: ART_INFO[v.erkennung.art.art].importArt, quelle: k.nachricht.quelle, dateiname: k.eingang.dateiname, eingangId: k.eingang.id, gesellschaftId: o?.art === "gesellschaft" ? o.id : null, hausId: o?.art === "haus" ? o.id : null, kreditId: o?.art === "kredit" ? o.id : null },
    t.importprotokoll.verworfenVonHand,
  );
  await schliesseAb(kontext, k, v, { status: "VERWORFEN", importvorgangId: vorgangId });
}

export type Aenderung = { art?: string | null; objektArt?: string | null; objektId?: string | null; stichtag?: string | null; blatt?: string | null; /** Antworten auf Rückfragen der Stammdaten (mehrdeutige Verweise): Schlüssel der Frage → gewählter Kandidat */ stammWahl?: Record<string, string> };

/** Kreditvertrag ohne bekannten Kredit: Als Ziel darf eine Gesellschaft gewählt werden („Neuen Kredit anlegen bei …“). */
export const istNeuAnlage = (art: EinspielArt, objektArt: string | null | undefined) => art === "KREDITVERTRAG" && objektArt === "gesellschaft";

/**
 * „Zuordnung ändern“ und Antworten auf Rückfragen: Art, Objekt oder Stichtag vom Benutzer; danach wird der
 * Vorschlag neu berechnet. Eine schon geprüfte Auslese derselben Art bleibt erhalten (kein zweiter KI-Aufruf).
 */
function stammWahlAus(roh: unknown): Record<string, string> {
  if (typeof roh !== "string" || !roh) return {};
  try {
    const w = JSON.parse(roh) as unknown;
    return w && typeof w === "object" ? (w as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export async function aendereKarte(kontext: Kontext, t: Texte, f: Formatierer, nachrichtId: string, a: Aenderung): Promise<void> {
  const te = t.einspielen;
  const k = await ladeKarte(kontext, t, nachrichtId);
  const alt = k.nachricht.vorschlag;
  const g = await ladeGrundlage(kontext);
  const e = alt.erkennung;
  const benutzer = { schluessel: "benutzer" as const, werte: {} };
  // Hier wird die KI nicht erneut gefragt: Der Benutzer entscheidet, der Rest bleibt bzw. kommt aus der Erkennung ohne KI.
  if (a.art && !istEinspielArt(a.art)) throw new EingabeFehler(te.fehler.artUnbekannt);
  const artE: ArtErkennung = a.art && istEinspielArt(a.art) ? { art: a.art, sicherheit: "hoch", gruende: [benutzer], alternativen: [], ueber: "benutzer" } : e.art;
  const art = artE.art;
  const text = k.eingang.seiten.join("\n");
  let objektE: ObjektErkennung;
  if (a.objektId) {
    const kandidat = g.kandidaten.find((x) => x.id === a.objektId && x.art === a.objektArt);
    if (!kandidat) throw new EingabeFehler(te.fehler.objektNichtSichtbar);
    if (!ART_INFO[art].ziel.includes(kandidat.art) && !(art === "KONTOAUSZUG" && kandidat.art === "kredit") && !istNeuAnlage(art, kandidat.art)) throw new EingabeFehler(te.fehler.objektPasstNicht);
    objektE = { objekt: { art: kandidat.art, id: kandidat.id, name: kandidat.name }, sicherheit: "hoch", gruende: [benutzer], konkurrenz: [], ueber: "benutzer" };
  } else objektE = art === e.art.art ? e.objekt : ordneZu({ text: `${k.eingang.dateiname}\n${text}`, ziel: ART_INFO[art].ziel, kandidaten: g.kandidaten, regeln: g.regeln });
  let stichtagE = e.stichtag;
  if (a.stichtag) {
    if (!istIsoDatum(a.stichtag) || a.stichtag > heute()) throw new EingabeFehler(te.fehler.stichtagUngueltig);
    stichtagE = { datum: a.stichtag as IsoDatum, quelle: "benutzer", beleg: "" };
  } else if (e.stichtag?.quelle === "datei") {
    const fund = findeStichtag({ hinweis: e.hinweis, text, dateiname: k.eingang.dateiname });
    stichtagE = fund && fund.datum <= heute() ? fund : null;
  }
  const neu: Erkennung = { ...e, art: artE, objekt: objektE, stichtag: stichtagE };
  const bremse = new KiBremse(kontext);
  const stammWahl = a.stammWahl && Object.keys(a.stammWahl).length > 0 ? JSON.stringify({ ...stammWahlAus(alt.angaben.stammWahl), ...a.stammWahl }) : null;
  const bisher: Vorschlag = { ...alt, angaben: { ...alt.angaben, ...(a.blatt ? { blatt: a.blatt, zuordnung: null } : {}), ...(stammWahl ? { stammWahl } : {}) } };
  const v = await baueVorschlag(kontext, t, f, k.eingang, neu, bisher, bremse);
  await kontext.db.eingang.update({ where: { id: k.eingang.id }, data: { einspielung: v.erkennung as never, status: "ZU_PRUEFEN" } });
  await kontext.db.einspielnachricht.update({ where: { id: k.nachricht.id }, data: { vorschlag: v as never, status: statusAus(v) } });
}

/** Karten einer Sitzung, die „Alle bereiten übernehmen“ mitnimmt (keine Konflikte, keine Rückfrage, nicht doppelt). */
export async function ladeOffeneKarten(kontext: Kontext, sitzungId: string): Promise<Array<{ id: string; vorschlag: Vorschlag }>> {
  const liste = await kontext.db.einspielnachricht.findMany({ where: { sitzungId, sitzung: await sitzungSicht(kontext), status: "OFFEN" }, orderBy: { erstelltAm: "asc" }, select: { id: true, vorschlag: true } });
  return liste.flatMap((n) => (n.vorschlag ? [{ id: n.id, vorschlag: n.vorschlag as unknown as Vorschlag }] : []));
}

// ---------------------------------------------------------------------------
// Import-Adresse und Team-Postfach: dieselbe Pipeline, gemeinsame Sitzung ohne Benutzer

/** Gemeinsame Sitzung des Tages je Quelle („Wartet auf Prüfung“); wird bei Bedarf angelegt. */
async function gemeinsameSitzung(kontext: Kontext, quelle: MailHerkunft["quelle"]): Promise<string> {
  const seit = new Date(Date.now() - 20 * 60 * 60 * 1000);
  const s = await kontext.db.einspielsitzung.findFirst({ where: { benutzerId: null, quelle, erstelltAm: { gte: seit } }, orderBy: { erstelltAm: "desc" }, select: { id: true } });
  if (s) return s.id;
  return (await kontext.db.einspielsitzung.create({ data: { benutzerId: null, quelle } as never, select: { id: true } })).id;
}

export type MailEinspielErgebnis = { karten: number; automatisch: number; abgelehnt: number; fehler: string[] };

/**
 * Schickt die Anhänge einer Mail durch die Pipeline (Lesen, Erkennen, Zuordnen, Auslesen, Abgleichen, Vorschlag).
 * `pruefe` entscheidet je Vorschlag, ob er ohne Klick übernommen werden darf (siehe src/lib/einspielen/automatik.ts);
 * alles andere bleibt als Karte in der gemeinsamen Sitzung liegen. `kontext` ist der Automatik-Kontext ohne Benutzer.
 * Links im Mailtext werden nie abgerufen; der Mailtext ist nur ein Hinweis für die Erkennung.
 */
export async function spieleMailEin(
  kontext: Kontext,
  t: Texte,
  f: Formatierer,
  e: { dateien: EinspielDatei[]; abgelehnt: Array<{ dateiname: string; text: string }>; mail: MailHerkunft; pruefe: (v: Vorschlag) => AutomatikErgebnis },
): Promise<MailEinspielErgebnis> {
  const te = t.einspielen;
  const db = kontext.db;
  const ergebnis: MailEinspielErgebnis = { karten: 0, automatisch: 0, abgelehnt: 0, fehler: [] };
  if (e.dateien.length === 0 && e.abgelehnt.length === 0) return ergebnis;
  const sitzungId = await gemeinsameSitzung(kontext, e.mail.quelle);
  const melde = async (dateiname: string, text: string) => {
    await db.einspielnachricht.create({ data: { sitzungId, rolle: "KI", dateiname: dateiname.slice(0, 255), text, status: "FEHLER" } as never });
    ergebnis.abgelehnt++;
  };
  for (const a of e.abgelehnt) await melde(a.dateiname, a.text);
  const g = await ladeGrundlage(kontext);
  const bremse = new KiBremse(kontext);
  for (const d of e.dateien) {
    if (d.daten.length > MAX_DOKUMENT_MB * 1024 * 1024) {
      await melde(d.dateiname, fuelle(te.abgelehnt.zuGross, { mb: MAX_DOKUMENT_MB }));
      continue;
    }
    let a: Aufgenommen;
    try {
      a = await nimmAuf(kontext, d, e.mail);
    } catch (fehler) {
      if (!(fehler instanceof EingabeFehler)) console.error(fehler);
      await melde(d.dateiname, te.abgelehnt.nichtLesbar);
      continue;
    }
    try {
      if (await schlageVor(kontext, t, f, { sitzungId, a, nurText: d.format === "text", mail: e.mail, pruefe: e.pruefe, g, bremse })) ergebnis.automatisch++;
      ergebnis.karten++;
    } catch (fehler) {
      console.error("Mail-Anhang konnte nicht eingespielt werden", fehler);
      ergebnis.fehler.push(d.dateiname);
      await melde(d.dateiname, te.abgelehnt.nichtLesbar);
    }
  }
  await db.einspielsitzung.update({ where: { id: sitzungId }, data: { geaendertAm: new Date() } });
  return ergebnis;
}

/** Erkennen, Vorschlag und, wenn `pruefe` es erlaubt, Übernahme ohne Klick für eine aufgenommene Datei. true = automatisch übernommen. */
async function schlageVor(
  kontext: Kontext,
  t: Texte,
  f: Formatierer,
  e: { sitzungId: string; a: Aufgenommen; nurText: boolean; mail: MailHerkunft; pruefe: (v: Vorschlag) => AutomatikErgebnis; g: Grundlage; bremse: KiBremse },
): Promise<boolean> {
  const { a, sitzungId } = e;
  const db = kontext.db;
  const erkennung = await erkenne(kontext, t, { format: a.format, dateiname: a.eingang.dateiname, seiten: a.eingang.seiten, blaetter: a.blaetter, hinweis: e.mail.betreff, mailtext: a.mailtext, vorbelegung: null, nurMailtext: e.nurText }, e.g, e.bremse);
  const vorschlag = await baueVorschlag(kontext, t, f, a.eingang, erkennung, null, e.bremse);
  const automatik = e.pruefe(vorschlag);
  vorschlag.automatik = automatik;
  await db.eingang.update({ where: { id: a.eingang.id }, data: { einspielung: vorschlag.erkennung as never, status: vorschlag.erkennung.art.sicherheit === "niedrig" ? "UNSICHER" : "ZU_PRUEFEN" } });
  const n = await db.einspielnachricht.create({ data: { sitzungId, rolle: "KI", eingangId: a.eingang.id, dateiname: a.eingang.dateiname, vorschlag: vorschlag as never, status: statusAus(vorschlag) } as never, select: { id: true } });
  if (!automatik.sicher) return false;
  try {
    const k = await ladeKarte(kontext, t, n.id);
    await uebernimmGeladen(kontext, t, f, k, { gewaehlt: automatikWahl(vorschlag), konflikt: {}, doppeltBestaetigt: false }, { quelle: e.mail.quelle, automatisch: true });
    return true;
  } catch (fehler) {
    // Die Automatik darf scheitern (z. B. Bestand hat sich geändert): Dann bleibt die Karte zur Prüfung liegen.
    if (!(fehler instanceof EingabeFehler)) console.error("Automatische Übernahme fehlgeschlagen", fehler);
    await db.einspielnachricht.update({ where: { id: n.id }, data: { vorschlag: { ...vorschlag, automatik: { sicher: false, gruende: ["hindernis"] } } as never } });
    return false;
  }
}

/** Fremde oder verdächtige Absender: Dateien nur aufbewahren (Status Quarantäne), nichts erkennen und nichts vorschlagen. */
export async function nimmInQuarantaene(kontext: Kontext, dateien: EinspielDatei[], mail: MailHerkunft): Promise<{ aufgenommen: number; fehler: string[] }> {
  let aufgenommen = 0;
  const fehler: string[] = [];
  for (const d of dateien) {
    try {
      if (d.daten.length > MAX_DOKUMENT_MB * 1024 * 1024) throw new EingabeFehler("zuGross");
      await nimmAuf(kontext, d, { ...mail, quarantaene: true });
      aufgenommen++;
    } catch (fehlerFall) {
      if (!(fehlerFall instanceof EingabeFehler)) console.error(fehlerFall);
      fehler.push(d.dateiname);
    }
  }
  return { aufgenommen, fehler };
}

/**
 * Gibt eine Datei aus der Quarantäne frei: Sie läuft jetzt durch die Pipeline und wartet als Vorschlag auf Prüfung.
 * Automatisch übernommen wird sie nie (der Absender war nicht bekannt). Liefert die gemeinsame Sitzung der Karte.
 */
export async function gibAusQuarantaeneFrei(kontext: Kontext, t: Texte, f: Formatierer, eingangId: string): Promise<{ sitzungId: string } | null> {
  const e = await kontext.db.eingang.findFirst({ where: { id: eingangId, status: "QUARANTAENE", quelle: { in: ["IMPORT_ADRESSE", "TEAM_POSTFACH"] } } });
  if (!e) return null;
  const daten = new Uint8Array(await lese(e.speicherPfad));
  const erkannt = erkenneFormat(daten, e.dateiname);
  const format = (erkannt.ok ? erkannt.format : "text") as Aufgenommen["format"];
  const seiten = Array.isArray(e.seiten) ? (e.seiten as unknown[]).map((x) => String(x ?? "")) : [];
  let blaetter: TabellenBlatt[] = [];
  if (format === "csv" || format === "xlsx") {
    try {
      blaetter = (await leseTabellenText(daten, format)).blaetter;
    } catch (fehler) {
      console.error("Tabelle der freigegebenen Datei nicht lesbar", fehler);
    }
  }
  const quelle = e.quelle as MailHerkunft["quelle"];
  const sitzungId = await gemeinsameSitzung(kontext, quelle);
  const a: Aufgenommen = { eingang: { id: e.id, dateiname: e.dateiname, seiten, daten, pruefsumme: e.pruefsumme }, format, blaetter, mailtext: e.mailtext };
  await schlageVor(kontext, t, f, { sitzungId, a, nurText: format === "text", mail: { quelle, eingangMailId: e.eingangMailId, absenderAdresse: e.absenderAdresse, betreff: e.betreff }, pruefe: () => ({ sicher: false, gruende: ["absender"] }), g: await ladeGrundlage(kontext), bremse: new KiBremse(kontext) });
  await kontext.db.einspielsitzung.update({ where: { id: sitzungId }, data: { geaendertAm: new Date() } });
  return { sitzungId };
}
