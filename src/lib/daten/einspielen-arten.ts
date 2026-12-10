import "server-only";
import { fuelle, type Texte } from "@/i18n";
import type { Kontext } from "@/lib/auth/kontext";
import { darf, type Bereich } from "@/lib/auth/rechte";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { alsDbDatum, isoDatum, type IsoDatum } from "@/lib/datum";
import { beurteile, wendeAn, type Beurteilung, type FassungEntscheidung, type FassungFall } from "@/lib/einspielen/aktualitaet";
import type { EinspielArt } from "@/lib/einspielen/arten";
import { entscheidungFuer, type Erkennung, type Hindernis, type VorschlagZeile, type ZeilenGruppe } from "@/lib/einspielen/vorschlag";
import type { Formatierer } from "@/lib/format";
import { EingabeFehler } from "@/lib/eingabe-fehler";
import { dezimal, zuText } from "@/lib/geld";
import { dekodiere } from "@/lib/import/csv";
import { zinsArtAus } from "@/lib/import/stammdaten";
import { gruppiere, leseLeerstandsliste, planeLeerstandImport, type HausKandidat } from "@/lib/import/leerstandsliste";
import { leseKontoauszuege, ordneZu as ordneAuszugZu, saldoArt, type KreditKennung } from "@/lib/import/kontoauszug";
import { buchungsSchluessel, leseKreditbuchungen } from "@/lib/import/kreditbuchungen";
import { leseMieterliste, planeMieterImport, type Aenderung } from "@/lib/import/mieterliste";
import { KiFehler, fuehreVertragsausleseDurch, fuehreZahlausleseDurch, kiModus } from "@/lib/ki-claude";
import type { GeprufterHvBericht } from "@/lib/hv-bericht";
import { demoAuslese, feldDefinition, pruefeAuslese, spaltenWert, type GepruefteAuslese, type VertragsArt } from "@/lib/vertragsauslese";
import { demoZahl, pruefeZahl, type GepruefteZahl } from "@/lib/zahlauslese";
import { ladeHilfeZiel, speichereNachtrag } from "./datenhilfe";
import { leseHvBerichtAus, uebernehmeHvBericht } from "./hv-konten";
import { ladeMieterBestand } from "./import";
import { hausverwaltungZum, leseImportTabelle, merkeZuordnung, type ImportDatei } from "./import-datei";
import { fuehreImportDurch, fundstelleZeile } from "./importvorgang";
import { uebernehmeMieterliste } from "./mieterliste-import";
import { legeStandAn, type NeueStandZeile } from "./mieterstand";
import type { Nutzungsart } from "@/lib/nutzungsart";
import { erlaubt } from "./portfolio";
import { bezugFeld, ladeVertrag } from "./vertragsauslese";
import { stammdaten } from "./einspielen-stammdaten";
import { aktuelleStichtage, speichereFassung } from "./wertfassung";

/**
 * Schritte 4 bis 7 der Einspiel-Pipeline je Art: Auslesen (Tabellen über die Fachparser, Dokumente über die
 * vorhandene Auslese mit Seite und Zitat), Abgleichen mit dem Bestand, Vorschlag und Übernahme als ein
 * Importvorgang. Die KI liest nur; gespeichert wird ausschließlich aus dem geprüften Ergebnis.
 */

export type EingangDaten = { id: string; dateiname: string; seiten: string[]; daten: Uint8Array; pruefsumme: string };

export type Teilvorschlag = {
  zeilen: VorschlagZeile[];
  angaben: Record<string, string | number | boolean | null>;
  hindernis?: Hindernis | null;
  hindernisWerte?: Record<string, string>;
  /** Geprüftes Ergebnis einer KI-Auslese (bleibt auf dem Server am Vorschlag, wird beim Übernehmen wieder verwendet) */
  auslese?: unknown;
  /** Stichtag aus der Auslese selbst (z. B. HV-Bericht, Saldenbestätigung) */
  stichtag?: { datum: IsoDatum; beleg: string } | null;
  /** Die Auslese hat die KI benutzt (zählt für die Kostenbremse) */
  kiGenutzt?: boolean;
};

export type PlanEingabe = {
  kontext: Kontext;
  t: Texte;
  f: Formatierer;
  eingang: EingangDaten;
  erkennung: Erkennung;
  /** Angaben und Auslese des bisherigen Vorschlags (z. B. Blatt, Auslese-ID) */
  bisher: { angaben: Record<string, string | number | boolean | null>; auslese?: unknown } | null;
  /** Darf für diesen Schritt die KI benutzt werden (Schlüssel, AVV, Recht, Tagesgrenze)? */
  ki: "ja" | "nichtVerfuegbar" | "grenze";
  /** Woher die Datei kam und ob sie ohne Klick übernommen wird (Standard: Fenster, mit Klick) */
  herkunft?: Herkunft;
};

export type Herkunft = { quelle: "FENSTER" | "HOCHLADEN" | "UPLOAD_LINK" | "IMPORT_ADRESSE" | "TEAM_POSTFACH" | "API"; automatisch: boolean };
/** Quelle und Kennzeichen „automatisch“ für den Kopf des Importvorgangs. */
export const herkunftVon = (e: { herkunft?: Herkunft }): Herkunft => e.herkunft ?? { quelle: "FENSTER", automatisch: false };

export type Wahl = { gewaehlt: ReadonlySet<string>; konflikt: Readonly<Record<string, FassungEntscheidung>> };

export type UebernahmeEingabe = PlanEingabe & { wahl: Wahl; dokumentId: string; plan: Teilvorschlag };

export type Adapter = {
  /** Zusätzlich nötiges Schreibrecht (neben „Daten einspielen“) */
  recht: Bereich;
  plane: (e: PlanEingabe) => Promise<Teilvorschlag>;
  uebernimm: (e: UebernahmeEingabe) => Promise<{ vorgangId: string; zusammenfassung: string }>;
};

const GRUPPE: Record<FassungFall, ZeilenGruppe> = { NEU: "neu", GLEICH: "unveraendert", NEUER: "geaendert", AELTER: "aelter", KONFLIKT: "konflikt", OHNE_STICHTAG: "ohneStichtag", ZEITREIHE: "neu" };

export const zeile = (z: Partial<VorschlagZeile> & Pick<VorschlagZeile, "schluessel" | "gruppe" | "bezeichnung" | "feld">): VorschlagZeile => {
  const waehlbar = z.waehlbar ?? (z.gruppe !== "unveraendert" && z.gruppe !== "fehler");
  return { typ: "text", alt: null, neu: null, fundstelle: null, zitat: null, ...z, waehlbar, gewaehlt: z.gewaehlt ?? (waehlbar && z.gruppe !== "konflikt") };
};

const seiteText = (t: Texte, seite: number) => fuelle(t.importprotokoll.fundstelleSeite, { seite });
export const kiHindernis = (ki: PlanEingabe["ki"]): Hindernis => (ki === "grenze" ? "kiGrenze" : "kiNichtVerfuegbar");
const kiFehlerText = (fehler: unknown, t: Texte) => (fehler instanceof KiFehler ? fehler.message : fuelle(t.ki.fehlerVerbindung, { status: "–" }));

/** Datei des Eingangs in der Form, die der gemeinsame Tabellenleser erwartet (ohne Vorschau-Ablage). */
const alsImportDatei = (e: EingangDaten): ImportDatei => ({ ablage: "", dateiname: e.dateiname, daten: e.daten, pruefsumme: e.pruefsumme, doppelt: null });

function tabellenFormular(angaben: Record<string, unknown> | undefined) {
  const fd = new FormData();
  if (typeof angaben?.blatt === "string" && angaben.blatt) fd.set("blatt", angaben.blatt);
  if (typeof angaben?.zuordnung === "string" && angaben.zuordnung) fd.set("zuordnung", angaben.zuordnung);
  return fd;
}

const zeilenZitat = (zeilen: string[][], nr: number) => (zeilen[nr - 1] ?? []).filter((c) => c !== "").join(" | ").slice(0, 300) || null;

// ---------------------------------------------------------------------------
// Mieterliste

async function leseMieterlisteVor(e: PlanEingabe) {
  const { kontext, t, erkennung } = e;
  const hausId = erkennung.objekt.objekt!.id;
  const stand = erkennung.stichtag!.datum;
  const sicht = await sichtbarkeit(kontext);
  const haus = await kontext.db.haus.findFirst({ where: { id: erlaubt(sicht.hausIds, hausId) }, select: { id: true, bezeichnung: true } });
  if (!haus) throw new EingabeFehler(t.einspielen.fehler.objektNichtSichtbar);
  const hvId = await hausverwaltungZum(kontext.db, haus.id, stand);
  const it = await leseImportTabelle(kontext.db, alsImportDatei(e.eingang), "MIETERLISTE", tabellenFormular(e.bisher?.angaben), t, { hausverwaltungId: hvId });
  const liste = leseMieterliste(it.csv);
  if (liste.fehler) return { haus, stand, it, liste, plan: null, hvId, neuester: null };
  const bestand = await ladeMieterBestand(kontext.db, haus.id);
  const plan = planeMieterImport(bestand, liste, { stand, darfEinheitenPflegen: darf(kontext.rechte, "haeuser", "schreiben") });
  const letzter = await kontext.db.mieterstand.findFirst({ where: { hausId: haus.id }, orderBy: { stichtag: "desc" }, select: { stichtag: true } });
  return { haus, stand, it, liste, plan, hvId, neuester: letzter ? isoDatum(letzter.stichtag) : null };
}

const mieterliste: Adapter = {
  recht: "mieter",
  async plane(e): Promise<Teilvorschlag> {
    const { t, f } = e;
    const ti = t.importe;
    const g = await leseMieterlisteVor(e);
    const angaben = { blatt: g.it.tabelle.blatt, zuordnung: Object.keys(g.it.zuordnung).length ? JSON.stringify(g.it.zuordnung) : null };
    if (!g.plan) return { zeilen: [], angaben, hindernis: "spaltenFehlen", hindernisWerte: { spalten: [ti.spalten.einheit, ti.spalten.mieter, ti.spalten.sollMiete].join(", ") } };
    // Aktualitätsregel für die ganze Liste: Ein Stand vor dem jüngsten gespeicherten Stand ändert die laufenden
    // Mietverhältnisse nicht, er wird nur als weiterer Punkt der Reihe abgelegt. Gleicher Stichtag: Konflikt.
    const aelter = g.neuester !== null && g.stand < g.neuester;
    const gleicherTag = g.neuester !== null && g.stand === g.neuester;
    const wert = (a: Aenderung, w: string | null) =>
      w === null || w === "" ? t.allgemein.unbekannt : a.feld === "beginn" || a.feld === "ende" || a.feld === "letzteMieterhoehung" ? f.datum(w as IsoDatum) : a.feld === "art" ? w : a.feld === "flaeche" ? f.zahl(w, 2) : f.betrag(w);
    const liste = (as: Aenderung[], seite: "alt" | "neu") => as.map((a) => `${(ti.spalten as Record<string, string>)[a.feld] ?? a.feld}: ${wert(a, a[seite])}`).join("; ");
    const zeilen = g.plan.zeilen.map((z): VorschlagZeile => {
      const basis = { schluessel: `z${z.zeile}`, bezeichnung: [z.einheit, z.mieter].filter(Boolean).join(" · "), fundstelle: fundstelleZeile(t, g.it.tabelle.blatt, z.zeile), zitat: zeilenZitat(g.it.tabelle.zeilen, z.zeile) };
      if (z.aktion === "fehler") return zeile({ ...basis, gruppe: "fehler", feld: ti.aktionen.fehler, hinweis: z.fehler ? fuelle(ti.planFehler[z.fehler], { feld: z.fehlerFeld ? ti.spalten[z.fehlerFeld] : "" }) : null });
      if (z.aktion === "unveraendert") return zeile({ ...basis, gruppe: "unveraendert", feld: ti.aktionen.unveraendert });
      const aenderungen = [...z.einheitAenderungen, ...(z.aktualisieren?.aenderungen ?? [])];
      const neuText = z.anlegen
        ? `${ti.spalten.sollMiete}: ${f.betrag(z.anlegen.sollMiete)}; ${ti.spalten.beginn}: ${f.datum(z.anlegen.beginn)}`
        : z.aktion === "auszug" && z.beenden
          ? `${ti.spalten.ende}: ${f.datum(z.beenden.ende)}`
          : liste(aenderungen, "neu");
      const altText = z.beenden && z.aktion !== "auszug" ? z.beenden.mieterName : aenderungen.length ? liste(aenderungen, "alt") : null;
      const gruppe: ZeilenGruppe = aelter ? "aelter" : gleicherTag ? "konflikt" : z.aktion === "neu" ? "neu" : "geaendert";
      return zeile({ ...basis, gruppe, feld: ti.aktionen[z.aktion], alt: altText, neu: neuText, altStichtag: g.neuester, fall: aelter ? "AELTER" : gleicherTag ? "KONFLIKT" : z.aktion === "neu" ? "NEU" : "NEUER", ...(z.neueEinheit ? { wirkung: "stammdaten" as const } : {}) });
    });
    return { zeilen, angaben: { ...angaben, aelter, fehlendeEinheiten: g.plan.fehlendeEinheiten.join(", ") || null } };
  },
  async uebernimm(e) {
    const { kontext, t } = e;
    const g = await leseMieterlisteVor(e);
    if (!g.plan) throw new EingabeFehler(t.importe.keineTabelle);
    const aelter = g.neuester !== null && g.stand < g.neuester;
    const gleicherTag = g.neuester !== null && g.stand === g.neuester;
    // Abgewählte Zeilen bleiben weg; bei gleichem Stichtag zählt nur, was ausdrücklich mit „übernehmen“ entschieden ist.
    const ohne = new Set<number>();
    for (const z of g.plan.zeilen) {
      const s = `z${z.zeile}`;
      if (gleicherTag ? e.wahl.konflikt[s] !== "uebernehmen" : !e.wahl.gewaehlt.has(s)) ohne.add(z.zeile);
    }
    const v = await uebernehmeMieterliste(
      { ...kontext, benutzerName: kontext.benutzer.name },
      t,
      { haus: g.haus, stand: g.stand, liste: g.liste, plan: g.plan, datei: e.eingang, blatt: g.it.tabelle.blatt },
      { kopf: { ...herkunftVon(e), eingangId: e.eingang.id, original: { dokumentId: e.dokumentId } }, ohneZeilen: ohne, nurStand: aelter },
    );
    await merkeZuordnung(kontext.db, g.it, "MIETERLISTE", g.hvId);
    return v;
  },
};

// ---------------------------------------------------------------------------
// Kreditbuchungen

async function leseBuchungenVor(e: PlanEingabe) {
  const { kontext, t } = e;
  const kreditId = e.erkennung.objekt.objekt!.id;
  const sicht = await sichtbarkeit(kontext);
  const kredit = await kontext.db.kredit.findFirst({ where: { id: kreditId, gesellschaftId: erlaubt(sicht.gesellschaftIds) }, select: { id: true, bezeichnung: true } });
  if (!kredit) throw new EingabeFehler(t.einspielen.fehler.objektNichtSichtbar);
  const it = await leseImportTabelle(kontext.db, alsImportDatei(e.eingang), "KREDITBUCHUNGEN", tabellenFormular(e.bisher?.angaben), t);
  const gelesen = leseKreditbuchungen(it.csv);
  // Dubletten als Mehrfachmenge: zwei gleiche Gebühren am selben Tag sind zwei Buchungen
  const vorhanden = new Map<string, number>();
  const alt = await kontext.db.kreditbuchung.findMany({ where: { kreditId: kredit.id }, select: { datum: true, art: true, betrag: true } });
  for (const b of alt) {
    const key = buchungsSchluessel({ datum: isoDatum(b.datum), art: b.art, betrag: dezimal(b.betrag) });
    vorhanden.set(key, (vorhanden.get(key) ?? 0) + 1);
  }
  const buchungen = gelesen.buchungen.map((b) => {
    const key = buchungsSchluessel(b);
    const rest = vorhanden.get(key) ?? 0;
    if (rest > 0) vorhanden.set(key, rest - 1);
    return { ...b, neu: rest === 0 };
  });
  return { kredit, it, gelesen, buchungen };
}

const kreditbuchungen: Adapter = {
  recht: "gesellschaften",
  async plane(e): Promise<Teilvorschlag> {
    const { t, f } = e;
    const g = await leseBuchungenVor(e);
    const angaben = { blatt: g.it.tabelle.blatt, zuordnung: Object.keys(g.it.zuordnung).length ? JSON.stringify(g.it.zuordnung) : null };
    if (g.gelesen.fehler.some((x) => x.grund === "kopfzeile")) return { zeilen: [], angaben, hindernis: "spaltenFehlen", hindernisWerte: { spalten: [t.importe.kreditSpalten.datum, t.importe.kreditSpalten.betrag].join(", ") } };
    const zeilen = g.buchungen.map((b) =>
      zeile({
        schluessel: `z${b.zeile}`,
        gruppe: b.neu ? "neu" : "unveraendert",
        bezeichnung: `${f.datum(b.datum)} · ${t.buchungsArten[b.art]}`,
        feld: t.einspielen.zeilen.buchung,
        typ: "betrag",
        neu: b.betrag.toFixed(2),
        fundstelle: fundstelleZeile(t, g.it.tabelle.blatt, b.zeile),
        zitat: zeilenZitat(g.it.tabelle.zeilen, b.zeile),
        hinweis: b.text ? b.text.slice(0, 120) : null,
        fall: "ZEITREIHE",
      }),
    );
    for (const x of g.gelesen.fehler.filter((x) => x.zeile > 0)) {
      zeilen.push(zeile({ schluessel: `x${x.zeile}`, gruppe: "fehler", bezeichnung: fundstelleZeile(t, g.it.tabelle.blatt, x.zeile), feld: t.einspielen.zeilen.buchung, hinweis: t.einspielen.hinweise.unlesbar, zitat: zeilenZitat(g.it.tabelle.zeilen, x.zeile) }));
    }
    // Stand der Datei = jüngste Buchung (Beleg: ihre Zeile); nötig, damit „Stichtag erkannt“ auch für Buchungslisten gilt.
    const letzte = [...g.buchungen].sort((a, b) => (a.datum < b.datum ? 1 : -1))[0];
    return { zeilen, angaben, stichtag: letzte && !e.erkennung.stichtag ? { datum: letzte.datum, beleg: fundstelleZeile(t, g.it.tabelle.blatt, letzte.zeile) } : null };
  },
  async uebernimm(e) {
    const { kontext, t } = e;
    const g = await leseBuchungenVor(e);
    const neue = g.buchungen.filter((b) => b.neu && e.wahl.gewaehlt.has(`z${b.zeile}`));
    const abgewaehlt = g.buchungen.filter((b) => b.neu).length - neue.length;
    const v = await fuehreImportDurch(
      kontext,
      { art: "KREDITBUCHUNGEN", ...herkunftVon(e), dateiname: e.eingang.dateiname, kreditId: g.kredit.id, eingangId: e.eingang.id, original: { dokumentId: e.dokumentId } },
      t,
      async (db, h) => {
        for (const b of neue) {
          h.fundstelle(fundstelleZeile(t, g.it.tabelle.blatt, b.zeile));
          await db.kreditbuchung.create({
            data: { kreditId: g.kredit.id, datum: alsDbDatum(b.datum), art: b.art, betrag: zuText(b.betrag), saldoNach: b.saldoNach ? b.saldoNach.toFixed(2) : null, notiz: b.text ? b.text.slice(0, 500) : null } as never,
          });
        }
        return { zahlen: { neu: neue.length, dublette: g.buchungen.length - neue.length - abgewaehlt, ...(abgewaehlt ? { abgelehnt: abgewaehlt } : {}) }, status: abgewaehlt ? "TEILWEISE_ABGELEHNT" : "UEBERNOMMEN" };
      },
    );
    await merkeZuordnung(kontext.db, g.it, "KREDITBUCHUNGEN");
    return v;
  },
};

// ---------------------------------------------------------------------------
// Kontoauszug (CAMT.053, MT940): Schlusssaldo als belegter Saldo je Kredit

async function leseAuszuegeVor(e: PlanEingabe) {
  const { kontext, erkennung } = e;
  const sicht = await sichtbarkeit(kontext);
  const kredite = await kontext.db.kredit.findMany({ where: { gesellschaftId: erlaubt(sicht.gesellschaftIds) }, select: { id: true, iban: true, kreditnummer: true, bezeichnung: true } });
  const kennungen: KreditKennung[] = kredite;
  const gelesen = leseKontoauszuege(dekodiere(e.eingang.daten));
  // Vom Benutzer gewählter Kredit gilt für Auszüge, deren Konto keinem Kredit zugeordnet werden kann.
  const gewaehlt = erkennung.objekt.ueber === "benutzer" && erkennung.objekt.objekt?.art === "kredit" && kredite.some((k) => k.id === erkennung.objekt.objekt!.id) ? erkennung.objekt.objekt.id : null;
  const auszuege = [];
  for (const a of gelesen.auszuege) {
    const kreditId = ordneAuszugZu(a, kennungen)?.kreditId ?? gewaehlt;
    const s = a.schlusssaldo;
    const art = s ? saldoArt(s.richtung) : null;
    let status: "neu" | "vorhanden" | "abweichend" | "ohneSaldo" | "waehrung" | "ohneKredit" = "neu";
    let vorhanden: string | null = null;
    if (!s) status = "ohneSaldo";
    else if (a.waehrung && a.waehrung !== kontext.mandant.waehrung) status = "waehrung";
    else if (!kreditId) status = "ohneKredit";
    else {
      const gleicherTag = await kontext.db.kreditsaldo.findMany({ where: { kreditId, stichtag: alsDbDatum(s.datum), art: art! }, select: { betrag: true } });
      if (gleicherTag.some((x) => dezimal(x.betrag).equals(s.betrag))) status = "vorhanden";
      else if (gleicherTag.length > 0) {
        status = "abweichend";
        vorhanden = dezimal(gleicherTag[0].betrag).toFixed(2);
      }
    }
    auszuege.push({ a, kreditId, kredit: kredite.find((k) => k.id === kreditId) ?? null, art, status, vorhanden, konto: a.iban ?? [a.blz, a.kontonummer].filter(Boolean).join(" / ") });
  }
  return { gelesen, auszuege };
}

const kontoauszug: Adapter = {
  recht: "gesellschaften",
  async plane(e): Promise<Teilvorschlag> {
    const { t, f } = e;
    const te = t.einspielen;
    const g = await leseAuszuegeVor(e);
    if (g.gelesen.fehler || g.auszuege.length === 0) return { zeilen: [], angaben: {}, hindernis: "nichtLesbar" };
    const zeilen = g.auszuege.map(({ a, kredit, art, status, vorhanden, konto }) => {
      const s = a.schlusssaldo;
      const basis = {
        schluessel: `a${a.nr}`,
        bezeichnung: [kredit?.bezeichnung ?? konto, s ? f.datum(s.datum) : null].filter(Boolean).join(" · "),
        feld: art === "GUTHABEN" ? te.zeilen.schlusssaldoGuthaben : te.zeilen.schlusssaldo,
        typ: "betrag" as const,
        neu: s ? s.betrag.toFixed(2) : null,
        fundstelle: fuelle(t.importprotokoll.fundstelleAuszug, { nummer: a.auszugNummer ?? String(a.nr) }),
        zitat: s ? `${konto} ${s.datum} ${s.betrag.toFixed(2)} ${a.waehrung ?? ""}`.trim() : null,
      };
      if (status === "ohneSaldo" || status === "waehrung" || status === "ohneKredit") return zeile({ ...basis, gruppe: "fehler", hinweis: fuelle(te.hinweise[status], { konto }) });
      if (status === "vorhanden") return zeile({ ...basis, gruppe: "unveraendert" });
      if (status === "abweichend") return zeile({ ...basis, gruppe: "konflikt", alt: vorhanden, altStichtag: s!.datum, fall: "KONFLIKT" });
      return zeile({ ...basis, gruppe: "neu", fall: "ZEITREIHE" });
    });
    const tage = g.auszuege.flatMap((x) => (x.a.schlusssaldo ? [x.a.schlusssaldo.datum] : [])).sort();
    return { zeilen, angaben: { format: g.gelesen.format }, stichtag: tage.length ? { datum: tage[tage.length - 1], beleg: te.zeilen.schlusssaldo } : null };
  },
  async uebernimm(e) {
    const { kontext, t } = e;
    const g = await leseAuszuegeVor(e);
    const nimm = g.auszuege.filter((x) => x.kreditId && x.a.schlusssaldo && ((x.status === "neu" && e.wahl.gewaehlt.has(`a${x.a.nr}`)) || (x.status === "abweichend" && e.wahl.konflikt[`a${x.a.nr}`] === "uebernehmen")));
    const offen = g.auszuege.filter((x) => x.status === "neu" || x.status === "abweichend").length - nimm.length;
    const krediteDerDatei = [...new Set(nimm.map((x) => x.kreditId!))];
    const tage = nimm.map((x) => x.a.schlusssaldo!.datum).sort();
    const format = g.gelesen.format === "CAMT053" ? "CAMT.053" : (g.gelesen.format ?? "");
    return fuehreImportDurch(
      kontext,
      { art: "KONTOAUSZUG", ...herkunftVon(e), dateiname: e.eingang.dateiname, kreditId: krediteDerDatei.length === 1 ? krediteDerDatei[0] : null, stand: tage[tage.length - 1] ?? null, eingangId: e.eingang.id, original: { dokumentId: e.dokumentId } },
      t,
      async (db, h) => {
        for (const x of nimm) {
          const s = x.a.schlusssaldo!;
          h.fundstelle(fuelle(t.importprotokoll.fundstelleAuszug, { nummer: x.a.auszugNummer ?? String(x.a.nr) }));
          await db.kreditsaldo.create({
            data: {
              kreditId: x.kreditId,
              stichtag: alsDbDatum(s.datum),
              art: x.art,
              betrag: s.betrag.toFixed(2),
              quelle: "KONTOAUSZUG",
              quelleText: fuelle(t.kontoauszuege.quelleText, { format, nummer: x.a.auszugNummer ?? t.allgemein.unbekannt, erstellt: x.a.erstelltAm ? e.f.datum(x.a.erstelltAm) : t.allgemein.unbekannt, datei: e.eingang.dateiname }).slice(0, 500),
              status: "BELEGT",
              notiz: fuelle(t.kontoauszuege.notiz, { konto: x.konto, umsaetze: x.a.umsaetze, sha: e.eingang.pruefsumme.slice(0, 16) }),
              importvorgangId: h.vorgangId,
            } as never,
          });
        }
        return { zahlen: { salden: nimm.length, dublette: g.auszuege.filter((x) => x.status === "vorhanden").length, ...(offen ? { abgelehnt: offen } : {}) }, status: offen ? "TEILWEISE_ABGELEHNT" : "UEBERNOMMEN" };
      },
    );
  },
};

// ---------------------------------------------------------------------------
// HV-Bericht (vorhandene Auslese mit Seite und Zitat)

const hvBericht: Adapter = {
  recht: "haeuser",
  async plane(e): Promise<Teilvorschlag> {
    const { kontext, t, f } = e;
    const te = t.einspielen;
    const hausId = e.erkennung.objekt.objekt!.id;
    let ausleseId = typeof e.bisher?.angaben.ausleseId === "string" ? e.bisher.angaben.ausleseId : null;
    let kiGenutzt = false;
    if (ausleseId) {
      const da = await kontext.db.hvBerichtAuslese.findFirst({ where: { id: ausleseId, eingangId: e.eingang.id, uebernommenAm: null, verworfenAm: null }, select: { id: true, hausId: true } });
      if (!da) ausleseId = null;
      else if (da.hausId !== hausId) await kontext.db.hvBerichtAuslese.update({ where: { id: da.id }, data: { hausId } });
    }
    if (!ausleseId) {
      if (e.ki !== "ja") return { zeilen: [], angaben: {}, hindernis: kiHindernis(e.ki) };
      ausleseId = await leseHvBerichtAus(kontext, { eingangId: e.eingang.id, hausId }, t);
      kiGenutzt = kiModus() === "claude";
    }
    const a = await kontext.db.hvBerichtAuslese.findFirst({ where: { id: ausleseId }, select: { status: true, ergebnis: true, fehler: true } });
    const b = a?.ergebnis as GeprufterHvBericht | null;
    if (!a || a.status !== "ERFOLGREICH" || !b?.istHvBericht) return { zeilen: [], angaben: { ausleseId }, hindernis: "nichtLesbar", hindernisWerte: { grund: a?.fehler ?? b?.begruendung ?? "" }, kiGenutzt };
    if (!b.stichtag) return { zeilen: [], angaben: { ausleseId }, hindernis: "stichtagFehlt", hindernisWerte: { grund: te.hinweise.hvOhneStichtag }, kiGenutzt };
    const stichtag = b.stichtag.wert;
    const haus = await kontext.db.haus.findFirst({ where: { id: hausId }, select: { einheiten: { select: { bezeichnung: true } }, hvKonten: { select: { id: true } } } });
    const kontoIds = (haus?.hvKonten ?? []).map((k) => k.id);
    const [staende, ueberweisungen] = await Promise.all([
      kontext.db.hvKontostand.findMany({ where: { hvKontoId: { in: kontoIds }, stichtag: alsDbDatum(stichtag) }, select: { betrag: true } }),
      kontext.db.hvUeberweisung.findMany({ where: { hvKontoId: { in: kontoIds } }, select: { datum: true, betrag: true } }),
    ]);
    const zeilen: VorschlagZeile[] = [];
    const k = b.werte.kontostand;
    if (k) {
      const gleich = staende.some((s) => dezimal(s.betrag).equals(dezimal(k.wert)));
      const basis = { schluessel: "f:kontostand", bezeichnung: f.datum(stichtag), feld: te.zeilen.kontostand, typ: "betrag" as const, neu: k.wert, fundstelle: seiteText(t, k.seite), seite: k.seite, zitat: k.zitat };
      zeilen.push(gleich ? zeile({ ...basis, gruppe: "unveraendert" }) : staende.length > 0 ? zeile({ ...basis, gruppe: "konflikt", alt: dezimal(staende[0].betrag).toFixed(2), altStichtag: stichtag, fall: "KONFLIKT" }) : zeile({ ...basis, gruppe: "neu", fall: "ZEITREIHE" }));
      for (const feld of ["mietrueckstaende", "kautionen"] as const) {
        const w = b.werte[feld];
        if (w) zeilen.push(zeile({ schluessel: `f:${feld}`, gruppe: gleich ? "unveraendert" : "neu", bezeichnung: f.datum(stichtag), feld: te.zeilen[feld], typ: "betrag", neu: w.wert, fundstelle: seiteText(t, w.seite), seite: w.seite, zitat: w.zitat, hinweis: te.hinweise.mitKontostand, waehlbar: false, gewaehlt: false }));
      }
    }
    const schon = new Set(ueberweisungen.map((u) => `${isoDatum(u.datum)}|${dezimal(u.betrag).toFixed(2)}`));
    for (const u of b.ueberweisungen) {
      const da = schon.has(`${u.datum}|${dezimal(u.betrag).toFixed(2)}`);
      zeilen.push(zeile({ schluessel: `u:${u.datum}|${u.betrag}`, gruppe: da ? "unveraendert" : "neu", bezeichnung: f.datum(u.datum), feld: te.zeilen.ueberweisung, typ: "betrag", neu: u.betrag, fundstelle: seiteText(t, u.seite), seite: u.seite, zitat: u.zitat, fall: "ZEITREIHE" }));
    }
    const einheiten = new Set((haus?.einheiten ?? []).map((x) => x.bezeichnung.toLowerCase().replace(/\s+/g, "")));
    for (const l of b.leerstaende) {
      const bekannt = einheiten.has(l.einheit.toLowerCase().replace(/\s+/g, ""));
      const basis = { schluessel: `l:${l.einheit}`, bezeichnung: l.einheit, feld: te.zeilen.leerstand, neu: l.status ? t.leerstaende.statusArten[l.status] : null, fundstelle: seiteText(t, l.seite), seite: l.seite, zitat: l.zitat };
      zeilen.push(!l.status ? zeile({ ...basis, gruppe: "fehler", hinweis: te.hinweise.statusUnbekannt }) : zeile({ ...basis, gruppe: "neu", hinweis: bekannt ? null : te.hinweise.einheitUnklar, fall: "ZEITREIHE" }));
    }
    for (const v of b.verworfen) zeilen.push(zeile({ schluessel: `v:${v.was}:${zeilen.length}`, gruppe: "fehler", bezeichnung: v.was, feld: te.zeilen.verworfen, neu: v.wert || null, fundstelle: v.seite ? seiteText(t, v.seite) : null, hinweis: (t.vertragsauslese.gruende as Record<string, string>)[v.grund] ?? v.grund }));
    return { zeilen, angaben: { ausleseId }, stichtag: { datum: stichtag, beleg: b.stichtag.zitat }, kiGenutzt };
  },
  async uebernimm(e) {
    const { kontext, t, f } = e;
    const ausleseId = String(e.plan.angaben.ausleseId ?? "");
    const hausId = e.erkennung.objekt.objekt!.id;
    const wahl = (praefix: string) => e.plan.zeilen.filter((z) => z.schluessel.startsWith(praefix) && (z.gruppe === "konflikt" ? e.wahl.konflikt[z.schluessel] === "uebernehmen" : z.gruppe === "neu" && e.wahl.gewaehlt.has(z.schluessel))).map((z) => z.schluessel.slice(praefix.length));
    await kontext.db.hvBerichtAuslese.update({ where: { id: ausleseId }, data: { dokumentId: e.dokumentId } });
    const r = await uebernehmeHvBericht(kontext, ausleseId, hausId, { kontostand: wahl("f:kontostand").length > 0, ueberweisungen: wahl("u:"), leerstaende: wahl("l:") }, t, f, "FENSTER");
    return { vorgangId: r.importId, zusammenfassung: fuelle(t.einspielen.zusammenfassungWerte, { anzahl: r.angelegt }) };
  },
};

// ---------------------------------------------------------------------------
// Verträge und Policen: Einzelwerte mit Fassungen (Aktualitätsregel)

const VERTRAG: Partial<Record<EinspielArt, { art: VertragsArt; tabelle: string; modell: "mietverhaeltnis" | "kredit" | "versicherung"; recht: Bereich }>> = {
  MIETVERTRAG: { art: "MIETVERTRAG", tabelle: "Mietverhaeltnis", modell: "mietverhaeltnis", recht: "mieter" },
  KREDITVERTRAG: { art: "KREDITVERTRAG", tabelle: "Kredit", modell: "kredit", recht: "gesellschaften" },
  POLICE: { art: "VERSICHERUNG", tabelle: "Versicherung", modell: "versicherung", recht: "haeuser" },
};

type VertragAuslese = { ergebnis: GepruefteAuslese; modell: string; tokensEingabe?: number; tokensAusgabe?: number };

async function beurteileVertrag(e: PlanEingabe, auslese: GepruefteAuslese) {
  const { kontext, t } = e;
  const v = VERTRAG[e.erkennung.art.art]!;
  const ziel = { art: v.art, id: e.erkennung.objekt.objekt!.id };
  const vertrag = await ladeVertrag(kontext, ziel);
  if (!vertrag) throw new EingabeFehler(t.einspielen.fehler.objektNichtSichtbar);
  const bezug = bezugFeld(ziel);
  const [angaben, stichtage, covenants] = await Promise.all([
    kontext.db.vertragsangabe.findMany({ where: bezug, select: { feld: true, wert: true } }),
    aktuelleStichtage(kontext.db, v.tabelle, ziel.id),
    v.art === "KREDITVERTRAG" ? kontext.db.covenant.findMany({ where: { kreditId: ziel.id }, select: { kennzahl: true, vergleich: true, schwellenwert: true } }) : Promise.resolve([]),
  ]);
  const angabe = new Map(angaben.map((a) => [a.feld, a.wert]));
  const stichtag = e.erkennung.stichtag?.datum ?? null;
  const werte = auslese.vorschlaege.flatMap((x) => {
    const def = feldDefinition(v.art, x.feld);
    if (!def) return [];
    const feld = def.spalte ?? x.feld;
    const bestand = { wert: vertrag.werte[x.feld] ?? angabe.get(x.feld) ?? null, stichtag: stichtage.get(feld) ?? null };
    const beurteilung: Beurteilung = beurteile({ typ: def.typ, bestand, neu: { wert: x.wert, stichtag } });
    return [{ x, def, feld, bestand, beurteilung }];
  });
  const neueCovenants = auslese.covenants.map((c, i) => ({ c, i, gleich: covenants.some((x) => x.kennzahl === c.kennzahl && x.vergleich === c.vergleich && x.schwellenwert !== null && dezimal(x.schwellenwert).equals(dezimal(c.schwellenwert))) }));
  return { v, ziel, vertrag, bezug, werte, neueCovenants, stichtag };
}

// Kreditvertrag ohne bekannten Kredit: „Neuen Kredit anlegen bei Gesellschaft X“ (Stammdaten aus einem PDF anlegen).
// Angelegt wird nur aus der geprüften Auslese (jeder Wert mit Seite und Zitat); die Zinsart folgt aus den Angaben.

const neuerKreditBei = (e: PlanEingabe) => (e.erkennung.art.art === "KREDITVERTRAG" && e.erkennung.objekt.objekt?.art === "gesellschaft" ? e.erkennung.objekt.objekt : null);

const NUMMER_MUSTER = /(?:Darlehens(?:konto)?-?\s?(?:nummer|Nr\.?)|Kredit-?\s?(?:nummer|Nr\.?)|Darlehensvertrag\s+Nr\.?)\s*[:.]?\s*([A-Z0-9][A-Z0-9\-/]{3,24})/i;

/** Darlehensnummer wörtlich aus dem Vertragstext (erste Fundstelle), ohne KI. */
export function darlehensnummerAus(seiten: string[]): { wert: string; seite: number; zitat: string } | null {
  for (const [i, text] of seiten.entries()) {
    const m = NUMMER_MUSTER.exec(text);
    if (m && /\d/.test(m[1])) return { wert: m[1], seite: i + 1, zitat: m[0].trim() };
  }
  return null;
}

async function planeNeuenKredit(e: PlanEingabe, auslese: VertragAuslese): Promise<Teilvorschlag> {
  const { kontext, t } = e;
  const tn = t.stammdaten.neuerKredit;
  const ges = neuerKreditBei(e)!;
  const sicht = await sichtbarkeit(kontext);
  const gesellschaft = await kontext.db.gesellschaft.findFirst({ where: { id: erlaubt(sicht.gesellschaftIds, ges.id) }, select: { id: true, name: true } });
  if (!gesellschaft) throw new EingabeFehler(t.einspielen.fehler.objektNichtSichtbar);
  const angaben = { ausleseArt: "KREDITVERTRAG", modell: auslese.modell, neuerKredit: true };
  const werte = auslese.ergebnis.vorschlaege.flatMap((x) => {
    const def = feldDefinition("KREDITVERTRAG", x.feld);
    return def ? [{ x, def }] : [];
  });
  const wert = (feld: string) => werte.find((w) => w.x.feld === feld)?.x.wert ?? null;
  const zinsArt = zinsArtAus(wert("sollzins"), wert("referenzzins"));
  const fehlt = [wert("ursprungsbetrag") ? null : (t.vertragsauslese.felder as Record<string, string>).ursprungsbetrag, zinsArt ? null : tn.zinsArtUnklar].filter(Boolean);
  if (fehlt.length > 0) return { zeilen: [], angaben, auslese, hindernis: "nichtLesbar", hindernisWerte: { grund: fuelle(tn.fehlt, { felder: fehlt.join(", ") }) } };
  // Dubletten: gleiche Darlehensnummer sperrt, gleicher Darlehensbetrag bei derselben Gesellschaft ist ein Hinweis.
  const nummer = darlehensnummerAus(e.eingang.seiten);
  const kredite = await kontext.db.kredit.findMany({ where: { gesellschaftId: erlaubt(sicht.gesellschaftIds) }, select: { bezeichnung: true, kreditnummer: true, ursprungsbetrag: true, gesellschaftId: true } });
  const norm = (s: string) => s.replace(/[^a-z0-9]/gi, "").toLowerCase();
  const gleicheNummer = nummer ? kredite.find((k) => k.kreditnummer && norm(k.kreditnummer) === norm(nummer.wert)) : undefined;
  if (gleicheNummer) return { zeilen: [], angaben, auslese, hindernis: "nichtLesbar", hindernisWerte: { grund: fuelle(tn.dublette, { kredit: gleicheNummer.bezeichnung, merkmal: tn.dubletteNummer }) } };
  const gleicherBetrag = kredite.find((k) => k.gesellschaftId === gesellschaft.id && dezimal(k.ursprungsbetrag).equals(dezimal(wert("ursprungsbetrag")!)));
  const bezeichnung = fuelle(tn.bezeichnung, { gesellschaft: gesellschaft.name });
  const felder = t.vertragsauslese.felder as Record<string, string>;
  const zeilen: VorschlagZeile[] = werte.map(({ x, def }) =>
    zeile({
      schluessel: `f:${x.feld}`,
      gruppe: "neu",
      bezeichnung,
      feld: felder[x.feld] ?? x.feld,
      typ: def.typ,
      neu: x.wert,
      fundstelle: seiteText(t, x.seite),
      seite: x.seite,
      zitat: x.zitat,
      hinweis: [x.pruefung === "wertNichtImZitat" ? t.vertragsauslese.pruefungen.wertNichtImZitat : x.hinweis || null, x.feld === "ursprungsbetrag" && gleicherBetrag ? fuelle(tn.dublette, { kredit: gleicherBetrag.bezeichnung, merkmal: tn.dubletteBetrag }) : null].filter(Boolean).join(" ") || null,
      fall: "NEU",
      gewaehlt: x.pruefung === "ok" || x.feld === "ursprungsbetrag",
    }),
  );
  zeilen.push(zeile({ schluessel: "n:zinsArt", gruppe: "neu", bezeichnung, feld: tn.zinsArt, neu: (t.stammdaten.auswahl as Record<string, string>)[zinsArt!], hinweis: zinsArt === "FEST" ? tn.abgeleitetFest : tn.abgeleitetVariabel, fall: "NEU", waehlbar: false, gewaehlt: false }));
  if (nummer) zeilen.push(zeile({ schluessel: "n:kreditnummer", gruppe: "neu", bezeichnung, feld: tn.kreditnummer, neu: nummer.wert, fundstelle: seiteText(t, nummer.seite), seite: nummer.seite, zitat: nummer.zitat, fall: "NEU" }));
  for (const [i, c] of auslese.ergebnis.covenants.entries()) {
    zeilen.push(zeile({ schluessel: `c:${i}`, gruppe: "neu", bezeichnung, feld: `${t.einspielen.zeilen.covenant} ${c.kennzahl}`, typ: "zahl", neu: c.schwellenwert, fundstelle: seiteText(t, c.seite), seite: c.seite, zitat: c.zitat, hinweis: t.einspielen.vergleich[c.vergleich], fall: "NEU", gewaehlt: c.pruefung === "ok" }));
  }
  for (const [i, x] of auslese.ergebnis.verworfen.entries()) {
    zeilen.push(zeile({ schluessel: `v:${i}`, gruppe: "fehler", bezeichnung, feld: felder[x.feld] ?? x.feld, neu: x.wert || null, fundstelle: x.seite ? seiteText(t, x.seite) : null, hinweis: (t.vertragsauslese.gruende as Record<string, string>)[x.grund] ?? x.grund }));
  }
  return { zeilen, angaben: { ...angaben, neuerKreditText: fuelle(tn.zusammenfassung, { gesellschaft: gesellschaft.name, anzahl: zeilen.filter((z) => z.gruppe === "neu").length }) }, auslese };
}

async function uebernimmNeuenKredit(e: UebernahmeEingabe, auslese: VertragAuslese) {
  const { kontext, t } = e;
  const tn = t.stammdaten.neuerKredit;
  const ges = neuerKreditBei(e)!;
  // Der Vorschlag wird neu gerechnet (Dubletten, Pflichtangaben); aus dem Browser kommt nur die Auswahl.
  const plan = await planeNeuenKredit(e, auslese);
  if (plan.hindernis) throw new EingabeFehler(t.einspielen.fehler.vorschlagVeraltet);
  if (!e.wahl.gewaehlt.has("f:ursprungsbetrag")) throw new EingabeFehler(tn.betragNoetig);
  const gewaehlt = auslese.ergebnis.vorschlaege.flatMap((x) => {
    const def = feldDefinition("KREDITVERTRAG", x.feld);
    return def && e.wahl.gewaehlt.has(`f:${x.feld}`) ? [{ x, def }] : [];
  });
  const alle = (feld: string) => auslese.ergebnis.vorschlaege.find((x) => x.feld === feld)?.wert ?? null;
  const zinsArt = zinsArtAus(alle("sollzins"), alle("referenzzins"))!;
  const nummer = e.wahl.gewaehlt.has("n:kreditnummer") ? darlehensnummerAus(e.eingang.seiten) : null;
  const stichtag = e.erkennung.stichtag?.datum ?? null;
  const spalten: Record<string, unknown> = {};
  for (const w of gewaehlt) {
    if (!w.def.spalte) continue;
    const wert = spaltenWert(w.def.typ, w.x.wert);
    spalten[w.def.spalte] = w.def.typ === "datum" ? alsDbDatum(wert as IsoDatum) : w.def.typ === "text" ? wert : String(wert);
  }
  return fuehreImportDurch(
    kontext,
    { art: "VERTRAG", ...herkunftVon(e), dateiname: e.eingang.dateiname, gesellschaftId: ges.id, stand: stichtag, eingangId: e.eingang.id, original: { dokumentId: e.dokumentId } },
    t,
    async (db, h) => {
      const bezeichnung = nummer ? fuelle(tn.name, { nummer: nummer.wert }) : e.eingang.dateiname.replace(/\.[a-z0-9]{2,5}$/i, "").slice(0, 120);
      h.fundstelle(null);
      const kredit = await db.kredit.create({ data: { gesellschaftId: ges.id, bezeichnung, kreditnummer: nummer?.wert ?? null, zinsArt, ...spalten } as never, select: { id: true } });
      await db.dokument.update({ where: { id: e.dokumentId }, data: { kreditId: kredit.id, gesellschaftId: null } });
      const festgehalten = await db.vertragsauslese.create({
        data: { dokumentId: e.dokumentId, art: "KREDITVERTRAG", kreditId: kredit.id, benutzerId: kontext.benutzer.id, modell: auslese.modell, status: "ERFOLGREICH", ergebnis: auslese.ergebnis, tokensEingabe: auslese.tokensEingabe ?? null, tokensAusgabe: auslese.tokensAusgabe ?? null } as never,
        select: { id: true },
      });
      const fassung = { tabelle: "Kredit", datensatzId: kredit.id, stichtag, status: "AKTUELL" as const, dokumentId: e.dokumentId, importvorgangId: h.vorgangId, benutzerId: kontext.benutzer.id };
      for (const w of gewaehlt) {
        h.fundstelle(seiteText(t, w.x.seite));
        await speichereFassung(db, { ...fassung, feld: w.def.spalte ?? w.x.feld, wert: w.x.wert, fundstelle: seiteText(t, w.x.seite), zitat: w.x.zitat });
        await db.vertragsangabe.create({ data: { kreditId: kredit.id, feld: w.x.feld, wert: w.x.wert, dokumentId: e.dokumentId, seite: w.x.seite, zitat: w.x.zitat, ausleseId: festgehalten.id, bestaetigtVonId: kontext.benutzer.id, bestaetigtAm: new Date() } as never });
      }
      if (nummer) await speichereFassung(db, { ...fassung, feld: "kreditnummer", wert: nummer.wert, fundstelle: seiteText(t, nummer.seite), zitat: nummer.zitat });
      let covenants = 0;
      for (const [i, c] of auslese.ergebnis.covenants.entries()) {
        if (!e.wahl.gewaehlt.has(`c:${i}`)) continue;
        h.fundstelle(seiteText(t, c.seite));
        await db.covenant.create({ data: { kreditId: kredit.id, kennzahl: c.kennzahl, vergleich: c.vergleich, schwellenwert: c.schwellenwert, beschreibung: fuelle(t.vertragsauslese.covenantBeschreibung, { titel: e.eingang.dateiname, seite: c.seite, zitat: c.zitat }).slice(0, 1000) } as never });
        covenants++;
      }
      h.fundstelle(null);
      return { zahlen: { stamm_kredite: 1, werte: gewaehlt.length + (nummer ? 1 : 0) + covenants } };
    },
  );
}

const vertrag: Adapter = {
  recht: "dokumente",
  async plane(e): Promise<Teilvorschlag> {
    const { t } = e;
    const te = t.einspielen;
    const v = VERTRAG[e.erkennung.art.art]!;
    let auslese = (e.bisher?.auslese as VertragAuslese | undefined) ?? null;
    let kiGenutzt = false;
    if (!auslese || e.bisher?.angaben.ausleseArt !== v.art) {
      const seiten = e.eingang.seiten;
      if (seiten.length === 0 || seiten.every((s) => !s.trim())) return { zeilen: [], angaben: {}, hindernis: "nichtLesbar", hindernisWerte: { grund: t.datenhilfe.ohneText } };
      const modus = kiModus();
      if (modus === "demo") auslese = { ergebnis: pruefeAuslese(demoAuslese(v.art, seiten), v.art, seiten, false), modell: t.vertragsauslese.demoModell };
      else if (e.ki !== "ja") return { zeilen: [], angaben: {}, hindernis: kiHindernis(e.ki) };
      else {
        try {
          const a = await fuehreVertragsausleseDurch(v.art, seiten, t);
          auslese = { ergebnis: a.ergebnis, modell: a.modell, tokensEingabe: a.tokensEingabe, tokensAusgabe: a.tokensAusgabe };
          kiGenutzt = true;
        } catch (fehler) {
          if (!(fehler instanceof KiFehler)) console.error(fehler);
          return { zeilen: [], angaben: {}, hindernis: "nichtLesbar", hindernisWerte: { grund: kiFehlerText(fehler, t) }, kiGenutzt: true };
        }
      }
    }
    if (neuerKreditBei(e)) return { ...(await planeNeuenKredit(e, auslese)), kiGenutzt };
    const g = await beurteileVertrag(e, auslese.ergebnis);
    const felder = t.vertragsauslese.felder as Record<string, string>;
    const zeilen: VorschlagZeile[] = g.werte.map(({ x, def, bestand, beurteilung }) =>
      zeile({
        schluessel: `f:${x.feld}`,
        gruppe: GRUPPE[beurteilung.fall],
        bezeichnung: g.vertrag.titel,
        feld: felder[x.feld] ?? x.feld,
        typ: def.typ,
        alt: bestand.wert,
        neu: x.wert,
        altStichtag: bestand.stichtag,
        fundstelle: seiteText(t, x.seite),
        seite: x.seite,
        zitat: x.zitat,
        hinweis: x.pruefung === "wertNichtImZitat" ? t.vertragsauslese.pruefungen.wertNichtImZitat : x.hinweis || null,
        fall: beurteilung.fall,
        gewaehlt: beurteilung.fall !== "KONFLIKT" && x.pruefung === "ok",
      }),
    );
    for (const { c, i, gleich } of g.neueCovenants) {
      zeilen.push(zeile({ schluessel: `c:${i}`, gruppe: gleich ? "unveraendert" : "neu", bezeichnung: g.vertrag.titel, feld: `${te.zeilen.covenant} ${c.kennzahl}`, typ: "zahl", neu: c.schwellenwert, fundstelle: seiteText(t, c.seite), seite: c.seite, zitat: c.zitat, hinweis: te.vergleich[c.vergleich], fall: "NEU", gewaehlt: !gleich && c.pruefung === "ok" }));
    }
    for (const [i, x] of auslese.ergebnis.verworfen.entries()) {
      zeilen.push(zeile({ schluessel: `v:${i}`, gruppe: "fehler", bezeichnung: g.vertrag.titel, feld: felder[x.feld] ?? x.feld, neu: x.wert || null, fundstelle: x.seite ? seiteText(t, x.seite) : null, hinweis: (t.vertragsauslese.gruende as Record<string, string>)[x.grund] ?? x.grund }));
    }
    return { zeilen, angaben: { ausleseArt: v.art, modell: auslese.modell }, auslese, kiGenutzt };
  },
  async uebernimm(e) {
    const { kontext, t } = e;
    const te = t.einspielen;
    const auslese = e.plan.auslese as VertragAuslese | undefined;
    if (!auslese) throw new EingabeFehler(te.fehler.vorschlagVeraltet);
    if (neuerKreditBei(e)) return uebernimmNeuenKredit(e, auslese);
    const g = await beurteileVertrag(e, auslese.ergebnis);
    const zeilen = new Map(e.plan.zeilen.map((z) => [z.schluessel, z]));
    // Die Auslese wird wie bei „Verträge auslesen“ festgehalten (Modell, geprüftes Ergebnis), damit die Angaben auf sie zeigen.
    const festgehalten = await kontext.db.vertragsauslese.create({
      data: { dokumentId: e.dokumentId, art: g.v.art, ...g.bezug, benutzerId: kontext.benutzer.id, modell: auslese.modell, status: "ERFOLGREICH", ergebnis: auslese.ergebnis, tokensEingabe: auslese.tokensEingabe ?? null, tokensAusgabe: auslese.tokensAusgabe ?? null } as never,
      select: { id: true },
    });
    try {
      return await fuehreImportDurch(
        kontext,
        { art: "VERTRAG", ...herkunftVon(e), dateiname: e.eingang.dateiname, kreditId: g.v.art === "KREDITVERTRAG" ? g.ziel.id : null, hausId: g.vertrag.hausId ?? null, stand: g.stichtag, eingangId: e.eingang.id, original: { dokumentId: e.dokumentId } },
        t,
        async (db, h) => {
          const zahlen = { neu: 0, aendern: 0, aeltereFassung: 0, abgelehnt: 0 };
          const spalten: Record<string, unknown> = {};
          for (const w of g.werte) {
            const s = `f:${w.x.feld}`;
            const z = zeilen.get(s);
            if (!z) continue;
            const entscheidung = entscheidungFuer(z, e.wahl.gewaehlt.has(s), e.wahl.konflikt[s]);
            if (!entscheidung) continue;
            const r = wendeAn(w.beurteilung, entscheidung);
            if (!r) continue;
            h.fundstelle(seiteText(t, w.x.seite));
            await speichereFassung(db, {
              tabelle: g.v.tabelle,
              datensatzId: g.ziel.id,
              feld: w.feld,
              wert: w.x.wert,
              stichtag: g.stichtag,
              status: r.status,
              dokumentId: e.dokumentId,
              fundstelle: seiteText(t, w.x.seite),
              zitat: w.x.zitat,
              importvorgangId: h.vorgangId,
              benutzerId: kontext.benutzer.id,
              bisher: { wert: w.bestand.wert, hinweis: te.bisherOhneFassung },
            });
            if (r.status === "VERWORFEN") zahlen.abgelehnt++;
            else if (r.status === "ABGELOEST") zahlen.aeltereFassung++;
            if (!r.schreibt) continue;
            if (w.bestand.wert === null) zahlen.neu++;
            else zahlen.aendern++;
            if (w.def.spalte) {
              const wert = spaltenWert(w.def.typ, w.x.wert);
              spalten[w.def.spalte] = w.def.typ === "datum" ? alsDbDatum(wert as IsoDatum) : w.def.typ === "text" ? wert : w.def.ganzzahl ? Number(String(wert)) : String(wert);
            }
            const angabe = { feld: w.x.feld, wert: w.x.wert, dokumentId: e.dokumentId, seite: w.x.seite, zitat: w.x.zitat, ausleseId: festgehalten.id, bestaetigtVonId: kontext.benutzer.id, bestaetigtAm: new Date() };
            const vorhanden = await db.vertragsangabe.findFirst({ where: { ...g.bezug, feld: w.x.feld }, select: { id: true } });
            if (vorhanden) await db.vertragsangabe.update({ where: { id: vorhanden.id }, data: angabe });
            else await db.vertragsangabe.create({ data: { ...g.bezug, ...angabe } as never });
          }
          h.fundstelle(null);
          if (Object.keys(spalten).length > 0) {
            const delegate = (db as unknown as Record<string, { update(a: unknown): Promise<unknown> }>)[g.v.modell];
            await delegate.update({ where: { id: g.ziel.id }, data: spalten });
          }
          for (const { c, i, gleich } of g.neueCovenants) {
            if (gleich || !e.wahl.gewaehlt.has(`c:${i}`)) continue;
            h.fundstelle(seiteText(t, c.seite));
            await db.covenant.create({
              data: { kreditId: g.ziel.id, kennzahl: c.kennzahl, vergleich: c.vergleich, schwellenwert: c.schwellenwert, beschreibung: fuelle(t.vertragsauslese.covenantBeschreibung, { titel: e.eingang.dateiname, seite: c.seite, zitat: c.zitat }).slice(0, 1000) } as never,
            });
            zahlen.neu++;
          }
          const ergebnis = Object.fromEntries(Object.entries(zahlen).filter(([, n]) => n > 0));
          return { zahlen: ergebnis, status: zahlen.abgelehnt > 0 ? "TEILWEISE_ABGELEHNT" : "UEBERNOMMEN" };
        },
      );
    } catch (fehler) {
      await kontext.db.vertragsauslese.delete({ where: { id: festgehalten.id } }).catch(() => undefined);
      throw fehler;
    }
  },
};

// ---------------------------------------------------------------------------
// Saldenbestätigung: belegter Saldo eines Kredits (Zeitreihe)

async function beurteileSaldo(e: PlanEingabe, z: Extract<GepruefteZahl, { status: "vorschlag" }>) {
  const { kontext } = e;
  const kreditId = e.erkennung.objekt.objekt!.id;
  const ziel = await ladeHilfeZiel(kontext, "restschuld", kreditId);
  const stichtag = (z.stichtag as IsoDatum | null) ?? e.erkennung.stichtag?.datum ?? null;
  const gleicherTag = stichtag ? await kontext.db.kreditsaldo.findMany({ where: { kreditId, stichtag: alsDbDatum(stichtag), art: "DARLEHEN" }, select: { betrag: true } }) : [];
  const gleich = gleicherTag.some((x) => dezimal(x.betrag).equals(dezimal(z.wert)));
  return { ziel, stichtag, gleich, vorhanden: gleicherTag.length > 0 ? dezimal(gleicherTag[0].betrag).toFixed(2) : null };
}

const saldenbestaetigung: Adapter = {
  recht: "gesellschaften",
  async plane(e): Promise<Teilvorschlag> {
    const { t, f } = e;
    const te = t.einspielen;
    let z = (e.bisher?.auslese as { zahl: GepruefteZahl; modell: string } | undefined) ?? null;
    let kiGenutzt = false;
    if (!z || e.bisher?.angaben.ausleseArt !== "SALDO") {
      const seiten = e.eingang.seiten;
      if (seiten.length === 0 || seiten.every((s) => !s.trim())) return { zeilen: [], angaben: {}, hindernis: "nichtLesbar", hindernisWerte: { grund: t.datenhilfe.ohneText } };
      const modus = kiModus();
      if (modus === "demo") z = { zahl: pruefeZahl(demoZahl("restschuld", seiten), "restschuld", seiten, false), modell: t.datenhilfe.demoModell };
      else if (e.ki !== "ja") return { zeilen: [], angaben: {}, hindernis: kiHindernis(e.ki) };
      else {
        try {
          const a = await fuehreZahlausleseDurch("restschuld", fuelle(t.datenhilfe.beschreibung.restschuld, { objekt: e.erkennung.objekt.objekt!.name }), seiten, t);
          z = { zahl: a.ergebnis, modell: a.modell };
          kiGenutzt = true;
        } catch (fehler) {
          if (!(fehler instanceof KiFehler)) console.error(fehler);
          return { zeilen: [], angaben: {}, hindernis: "nichtLesbar", hindernisWerte: { grund: kiFehlerText(fehler, t) }, kiGenutzt: true };
        }
      }
    }
    const angaben = { ausleseArt: "SALDO", modell: z.modell };
    if (z.zahl.status !== "vorschlag") return { zeilen: [], angaben, auslese: z, hindernis: "nichtLesbar", hindernisWerte: { grund: (t.datenhilfe.verwurf as Record<string, string>)[z.zahl.grund] ?? z.zahl.grund }, kiGenutzt };
    const g = await beurteileSaldo(e, z.zahl);
    if (!g.stichtag) return { zeilen: [], angaben, auslese: z, hindernis: "stichtagFehlt", kiGenutzt };
    const basis = { schluessel: "f:saldo", bezeichnung: `${g.ziel.name} · ${f.datum(g.stichtag)}`, feld: te.zeilen.saldo, typ: "betrag" as const, neu: z.zahl.wert, fundstelle: seiteText(t, z.zahl.seite), seite: z.zahl.seite, zitat: z.zahl.zitat, hinweis: z.zahl.pruefung === "wertNichtImZitat" ? t.vertragsauslese.pruefungen.wertNichtImZitat : null };
    const eine = g.gleich ? zeile({ ...basis, gruppe: "unveraendert" }) : g.vorhanden ? zeile({ ...basis, gruppe: "konflikt", alt: g.vorhanden, altStichtag: g.stichtag, fall: "KONFLIKT" }) : zeile({ ...basis, gruppe: "neu", fall: "ZEITREIHE" });
    return { zeilen: [eine], angaben, auslese: z, stichtag: { datum: g.stichtag, beleg: z.zahl.zitat }, kiGenutzt };
  },
  async uebernimm(e) {
    const { kontext, t, f } = e;
    const z = (e.plan.auslese as { zahl: GepruefteZahl } | undefined)?.zahl;
    if (!z || z.status !== "vorschlag") throw new EingabeFehler(t.einspielen.fehler.vorschlagVeraltet);
    const g = await beurteileSaldo(e, z);
    const zl = e.plan.zeilen.find((x) => x.schluessel === "f:saldo");
    const nimm = !!g.stichtag && !g.gleich && !!zl && (zl.gruppe === "konflikt" ? e.wahl.konflikt["f:saldo"] === "uebernehmen" : e.wahl.gewaehlt.has("f:saldo"));
    if (!nimm) throw new EingabeFehler(t.einspielen.fehler.nichtsGewaehlt);
    const th = t.datenhilfe;
    const laut = fuelle(th.quelleDokument, { titel: e.eingang.dateiname, seite: z.seite });
    const quelle = fuelle(th.quelleDokumentUebernommen, { titel: e.eingang.dateiname, seite: z.seite, zeit: f.datumZeit(new Date()), name: kontext.benutzer.name });
    return fuehreImportDurch(
      kontext,
      { art: "EINZELWERT", ...herkunftVon(e), dateiname: e.eingang.dateiname, kreditId: g.ziel.id, stand: g.stichtag, eingangId: e.eingang.id, original: { dokumentId: e.dokumentId } },
      t,
      async (_db, h) => {
        h.fundstelle(seiteText(t, z.seite));
        await speichereNachtrag(kontext, g.ziel, { wert: dezimal(z.wert), stichtag: g.stichtag, quelle, quelleDokument: laut, dokumentId: e.dokumentId, beleg: "BANKBESTAETIGUNG" });
        h.fundstelle(null);
        return { zahlen: { werte: 1 } };
      },
    );
  },
};

/** Arten, die das Fenster mit Vorschau selbst übernimmt (`ART_INFO[art].weg === "werte"`). */
// ---------------------------------------------------------------------------
// Leerstandsliste: je Haus und Stichtag ein Stand „nur Leerstandsdaten“ (Regeln wie auf der Importseite)

async function leseLeerstandVor(e: PlanEingabe) {
  const { kontext, t } = e;
  const sicht = await sichtbarkeit(kontext);
  const bestand = await kontext.db.haus.findMany({
    where: { id: erlaubt(sicht.hausIds) },
    orderBy: { bezeichnung: "asc" },
    select: { id: true, bezeichnung: true, strasse: true, einheiten: { select: { id: true, bezeichnung: true, art: true, flaeche: true, erwarteteMiete: true } } },
  });
  const kandidaten: HausKandidat[] = bestand.map((h) => ({ id: h.id, bezeichnung: h.bezeichnung, strasse: h.strasse, einheiten: h.einheiten.map((x) => ({ id: x.id, bezeichnung: x.bezeichnung })) }));
  const it = await leseImportTabelle(kontext.db, alsImportDatei(e.eingang), "LEERSTANDSLISTE", tabellenFormular(e.bisher?.angaben), t);
  const liste = leseLeerstandsliste(it.csv);
  // Ein vom Benutzer genannter oder im Dateinamen erkannter Stichtag gilt für Zeilen ohne eigenen Stichtag.
  const ersatz = e.erkennung.stichtag?.datum ?? null;
  if (ersatz) for (const z of liste.zeilen) z.stichtag ??= ersatz;
  // Nur feste Regeln, keine KI-Zuordnung: Was nicht eindeutig ist, bleibt als Fehlerzeile stehen.
  const plan = liste.fehler ? [] : planeLeerstandImport(liste, kandidaten);
  const gruppen = gruppiere(plan);
  const vorhanden = gruppen.length
    ? await kontext.db.mieterstand.findMany({
        where: { hausId: { in: [...new Set(gruppen.map((x) => x.hausId))] }, stichtag: { in: [...new Set(gruppen.map((x) => alsDbDatum(x.stichtag)))] } },
        select: { hausId: true, stichtag: true, art: true, quelle: true },
      })
    : [];
  const konflikt = new Map<string, "vollstaendig" | "bereits">();
  for (const x of vorhanden) {
    const k = `${x.hausId}|${isoDatum(x.stichtag)}`;
    if (x.art === "VOLLSTAENDIG") konflikt.set(k, "vollstaendig");
    else if (!konflikt.has(k)) konflikt.set(k, "bereits");
  }
  return { bestand, it, liste, plan, gruppen, konflikt };
}

const leerstandsliste: Adapter = {
  recht: "mieter",
  async plane(e): Promise<Teilvorschlag> {
    const { t, f } = e;
    const tl = t.leerstandImport;
    const g = await leseLeerstandVor(e);
    const angaben = { blatt: g.it.tabelle.blatt, zuordnung: Object.keys(g.it.zuordnung).length ? JSON.stringify(g.it.zuordnung) : null };
    if (g.liste.fehler) return { zeilen: [], angaben, hindernis: "spaltenFehlen", hindernisWerte: { spalten: tl.spaltenNamen.einheit } };
    const haus = new Map(g.bestand.map((h) => [h.id, h.bezeichnung]));
    const einheit = new Map(g.bestand.flatMap((h) => h.einheiten.map((x) => [x.id, x.bezeichnung] as const)));
    const zeilen = g.plan.map((z) => {
      const basis = {
        schluessel: `z${z.zeile}`,
        bezeichnung: [z.hausId ? haus.get(z.hausId) : z.hausText, z.einheitId ? einheit.get(z.einheitId) : z.einheit].filter(Boolean).join(" · "),
        feld: z.stichtag ? `${t.einspielen.zeilen.leerstand} ${f.datum(z.stichtag)}` : t.einspielen.zeilen.leerstand,
        neu: t.einspielen.zeilen.leer,
        fundstelle: fundstelleZeile(t, g.it.tabelle.blatt, z.zeile),
        zitat: zeilenZitat(g.it.tabelle.zeilen, z.zeile),
        hinweis: z.erwarteteMiete ? `${tl.spalten.erwartet}: ${f.betrag(z.erwarteteMiete.toFixed(2))}` : null,
      };
      if (z.status !== "zugeordnet" && z.status !== "ki") return zeile({ ...basis, gruppe: "fehler", neu: null, hinweis: tl.status[z.status] });
      const k = g.konflikt.get(`${z.hausId}|${z.stichtag}`);
      if (k) return zeile({ ...basis, gruppe: "unveraendert", hinweis: tl.konflikt[k] });
      return zeile({ ...basis, gruppe: "neu", fall: "ZEITREIHE" });
    });
    const tage = g.gruppen.map((x) => x.stichtag).sort();
    const letzte = tage[tage.length - 1];
    return { zeilen, angaben, stichtag: letzte && !e.erkennung.stichtag ? { datum: letzte, beleg: tl.spaltenNamen.stichtag } : null };
  },
  async uebernimm(e) {
    const { kontext, t } = e;
    const g = await leseLeerstandVor(e);
    if (g.liste.fehler) throw new EingabeFehler(t.leerstandImport.keineTabelle);
    const nachHaus = new Map(g.bestand.map((h) => [h.id, h]));
    const gruppen = g.gruppen
      .filter((x) => !g.konflikt.has(`${x.hausId}|${x.stichtag}`))
      .map((x) => ({ ...x, zeilen: x.zeilen.filter((z) => e.wahl.gewaehlt.has(`z${z.zeile}`)) }))
      .filter((x) => x.zeilen.length > 0);
    if (gruppen.length === 0) throw new EingabeFehler(t.leerstandImport.keineAuswahl);
    const tage = gruppen.map((x) => x.stichtag).sort();
    const v = await fuehreImportDurch(
      kontext,
      { art: "LEERSTANDSLISTE", ...herkunftVon(e), dateiname: e.eingang.dateiname, stand: tage[tage.length - 1], hausId: gruppen.length === 1 ? gruppen[0].hausId : null, eingangId: e.eingang.id, original: { dokumentId: e.dokumentId } },
      t,
      async (db, h) => {
        let leer = 0;
        for (const x of gruppen) {
          const haus = nachHaus.get(x.hausId)!;
          const genannt = new Map(x.zeilen.map((z) => [z.einheitId!, z]));
          const nummern = x.zeilen.map((z) => z.zeile);
          h.fundstelle(fundstelleZeile(t, g.it.tabelle.blatt, Math.min(...nummern)) + (nummern.length > 1 ? `–${Math.max(...nummern)}` : ""));
          // Nicht genannte Einheiten gelten als vermietet (Carl, 29.11.); Mieten bleiben unbekannt.
          const zeilen: NeueStandZeile[] = haus.einheiten.map((x2) => {
            const z = genannt.get(x2.id);
            return {
              einheitId: x2.id,
              einheit: x2.bezeichnung,
              art: x2.art as Nutzungsart,
              flaeche: z?.flaeche ?? dezimal(x2.flaeche),
              leer: !!z,
              mieter: null,
              beginn: null,
              ende: null,
              sollMiete: null,
              istMiete: null,
              nebenkosten: null,
              erwarteteMiete: z ? (z.erwarteteMiete ?? (x2.erwarteteMiete ? dezimal(x2.erwarteteMiete) : null)) : null,
            };
          });
          await legeStandAn(db, { hausId: x.hausId, stichtag: x.stichtag, art: "NUR_LEERSTAND", quelle: e.eingang.dateiname, importvorgangId: h.vorgangId, erstelltVon: kontext.benutzer.name }, zeilen);
          leer += x.zeilen.length;
        }
        const offen = g.plan.filter((z) => z.status !== "zugeordnet" && z.status !== "ki").length;
        return { zahlen: { staende: gruppen.length, leerstaende: leer, uebersprungen: g.gruppen.length - gruppen.length, offen } };
      },
    );
    await merkeZuordnung(kontext.db, g.it, "LEERSTANDSLISTE");
    return v;
  },
};

export const ADAPTER: Partial<Record<EinspielArt, Adapter>> = {
  LEERSTANDSLISTE: leerstandsliste,
  MIETERLISTE: mieterliste,
  KREDITBUCHUNGEN: kreditbuchungen,
  KONTOAUSZUG: kontoauszug,
  HV_BERICHT: hvBericht,
  MIETVERTRAG: { ...vertrag, recht: "mieter" },
  KREDITVERTRAG: { ...vertrag, recht: "gesellschaften" },
  POLICE: { ...vertrag, recht: "haeuser" },
  SALDENBESTAETIGUNG: saldenbestaetigung,
  STAMMDATEN: stammdaten,
};
