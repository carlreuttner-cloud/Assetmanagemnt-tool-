import "server-only";
import { fuelle, texte } from "@/i18n";
import type { Kontext } from "@/lib/auth/kontext";
import type { AnalyseAngaben, BerichtInhalt } from "@/lib/bericht";
import { ANALYSEN, gliederung as pruefeGliederung, istKompaktSeite, kompaktGliederung, mitForm, vorperiode as vorperiodeVon, VERFUEGBARE_ABSCHNITTE, type AnalyseArt, type Empfaenger, type KompaktSeite, type Vergleich, type Zeitraum } from "@/lib/analyse/arten";
import { baueKompakt } from "@/lib/analyse/kompakt";
import type { BerichtForm } from "@/lib/bericht";
import { faktenSammler, mitBezuegen } from "@/lib/analyse/fakten";
import { mitTexten } from "@/lib/analyse/inhalt";
import { analyseNachricht, demoAnalysetext, laengenNachricht } from "@/lib/analyse/ki";
import { zerlegeKompaktText } from "@/lib/analyse/kompakt-text";
import { baueCashflow, type Abschlusszahlen, type CashflowKern } from "@/lib/analyse/cashflow";
import { baueGesellschafterbericht, type GesellschafterFassung } from "@/lib/analyse/gesellschafterbericht";
import { baueEreignisAbschnitt, sammleEreignisse, type Ereignis } from "@/lib/analyse/ereignisse";
import { baueJahresbericht } from "@/lib/analyse/jahresbericht";
import { baueRahmen, type RisikoEintrag, type TerminEintrag } from "@/lib/analyse/rahmen";
import type { AbschnittText } from "@/lib/analyse/text";
import { alsDbDatum, heute, isoDatum, monatsende, monatsNummer, plusMonate, plusTage, type IsoDatum } from "@/lib/datum";
import { formatierer } from "@/lib/format";
import { FRIST_GRUPPEN, sammleFristen } from "@/lib/fristen";
import { dezimal, type Decimal } from "@/lib/geld";
import { gruppenKennzahlen } from "@/lib/kennzahlen";
import { fuehreAnalysetextDurch, KiFehler, kiModus } from "@/lib/ki-claude";
import { ermittleWarnungen } from "@/lib/warnungen";
import { EingabeFehler } from "@/lib/formular";
import { ladeFristEingabe } from "./fristen";
import { ladeJahresEingabe } from "./analyse-jahr";
import { ladeKompaktEingabe } from "./analyse-kompakt";
import { ladeGesellschaftsKonten } from "./monatsende";
import { ladeRechengrundlage } from "./portfolio";
import { warnungText } from "./warnungen";

/** Fachabschnitte von Jahres- und Halbjahresbericht (src/lib/analyse/jahresbericht.ts) */
const JAHRES_ABSCHNITTE: ReadonlySet<string> = new Set(["grundlagen", "vermietung", "ertragslage", "finanzlage", "vermoegenslage", "planIst", "kapital", "instandhaltung"]);
/** Fachabschnitte des Gesellschafterberichts (src/lib/analyse/gesellschafterbericht.ts); brauchen dieselbe Grundlage */
const GESELLSCHAFTER_ABSCHNITTE: ReadonlySet<string> = new Set(["brief", "jahrInZahlen", "kapitalkonto", "haeuser", "finanzierung", "cashflowKurz", "beschluesse"]);

export interface AnalyseWahl {
  art: AnalyseArt;
  gesellschaftIds: string[];
  zeitraum: Zeitraum;
  vergleich: Vergleich;
  empfaenger: Empfaenger;
  gliederung: string[];
  wuensche: string | null;
  mieternamen: boolean;
  wordVorlageId: string | null;
  /** Jahres- und Halbjahresbericht: Kompakt oder ausführlich (andere Arten: ausführlich) */
  form?: BerichtForm;
  /** Kompaktform: Herleitung und Quellen als eigene Word-Datei */
  herleitungAnhang?: boolean;
}

/** Höchstzahl der KI-Aufrufe je Bericht und je Mandant und Tag (über die Umgebung änderbar). */
export const KI_ANALYSE_MAX_BERICHT = Number(process.env.KI_ANALYSE_MAX_BERICHT) || 40;
export const KI_ANALYSE_MAX_TAG = Number(process.env.KI_ANALYSE_MAX_TAG) || 300;
const ZWECK = "analyse";

/**
 * Rechnet eine Analyse und friert sie als Berichtsinhalt Version 2 ein. Die Sichtbarkeit der
 * Gesellschaften prüft der Aufrufer (`pruefeBezug`); gerechnet wird mit der Rechengrundlage des
 * Benutzers (`ladeRechengrundlage`, ein Zug für alle Gesellschaften), keine zweite Kennzahlenrechnung.
 */
export async function baueAnalyse(kontext: Kontext, w: AnalyseWahl): Promise<BerichtInhalt> {
  const { db } = kontext;
  const t = texte(kontext.mandant.sprache);
  const f = formatierer(kontext.mandant);
  const ids = new Set(w.gesellschaftIds);
  const [grundlage, gesellschaften, eingabe] = await Promise.all([
    ladeRechengrundlage(kontext),
    db.gesellschaft.findMany({ where: { id: { in: [...ids] } }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    ladeFristEingabe(kontext),
  ]);
  const haeuser = grundlage.haeuser.filter((h) => ids.has(h.gesellschaftId));
  const kredite = grundlage.kredite.filter((k) => ids.has(k.gesellschaftId));
  const vorperiode = w.vergleich === "PLAN" ? null : vorperiodeVon(w.zeitraum);
  const stichtag = w.zeitraum.bis;

  const [namenHaus, covenants] = await Promise.all([
    db.haus.findMany({ where: { id: { in: haeuser.map((h) => h.id) } }, select: { id: true, bezeichnung: true } }),
    db.covenant.findMany({ where: { kreditId: { in: kredite.map((k) => k.id) } }, select: { kreditId: true, kennzahl: true, vergleich: true, schwellenwert: true, folge: true } }),
  ]);
  const hausName = new Map(namenHaus.map((h) => [h.id, h.bezeichnung]));
  const kreditName = new Map(kredite.map((k) => [k.id, k.bezeichnung]));
  const gesellschaftName = new Map(gesellschaften.map((g) => [g.id, g.name]));

  // Bestandsvergleich: Halbjahr gegen den 31.12. des Vorjahrs (Prompt 10, 5.3), sonst Ende der Vorperiode
  const vergleichStichtag = !vorperiode ? null : w.art === "HALBJAHRESBERICHT" ? plusTage(w.zeitraum.von, -1) : vorperiode.bis;
  const ist = gruppenKennzahlen(haeuser, kredite, grundlage.referenzwerte, stichtag);
  const vor = vergleichStichtag ? gruppenKennzahlen(haeuser, kredite, grundlage.referenzwerte, vergleichStichtag) : null;

  // Risiken: dieselben Warnungen wie in der Übersicht, nur für die gewählten Gesellschaften; Rückstände nur mit Hausverwaltungsdetails.
  const details = kontext.rechte.hausverwaltungsdetails;
  const warnungen = ermittleWarnungen(
    haeuser,
    kredite,
    covenants.map((c) => ({ ...c, schwellenwert: c.schwellenwert ? dezimal(c.schwellenwert) : null })),
    grundlage.referenzwerte,
    stichtag,
  ).filter((x) => details || x.art !== "rueckstand");
  const objekt = (x: (typeof warnungen)[number]): string =>
    "kreditId" in x ? (kreditName.get(x.kreditId) ?? "") : "hausId" in x && x.hausId ? (hausName.get(x.hausId) ?? "") : "gesellschaftId" in x ? (gesellschaftName.get(x.gesellschaftId) ?? "") : "";
  const risiken: RisikoEintrag[] = warnungen.map((x) => ({ stufe: x.stufe, art: t.uebersicht.arten[x.art], objekt: objekt(x), text: warnungText(x, t, f, stichtag) }));

  // Ausblick: Termine der Finanzierung in den zwölf Monaten nach dem Stichtag; Mietvertragsenden nur gezählt (keine Mieternamen).
  const ausblick = { von: plusTage(stichtag, 1), bis: plusMonate(stichtag, 12) };
  const { fristen } = sammleFristen(eingabe, ausblick.von, ausblick.bis, t.fristen, (d) => f.datum(d));
  const imZeitraum = fristen.filter((x) => ids.has(x.gesellschaftId) && x.datum >= ausblick.von && x.datum <= ausblick.bis);
  const finanzierung = new Set<string>(FRIST_GRUPPEN.finanzierung);
  const termine: TerminEintrag[] = imZeitraum.filter((x) => finanzierung.has(x.art)).map((x) => ({ datum: x.datum, art: t.fristen.arten[x.art], objekt: x.titel, grundlage: x.grundlage }));
  const mietenden = imZeitraum.filter((x) => x.art === "mietende").length;

  const kompakt = mitForm(w.art) && w.form === "KOMPAKT";
  const gliederung = (kompakt ? kompaktGliederung(w.art, w.gliederung) : pruefeGliederung(w.art, w.gliederung)).filter((id) => VERFUEGBARE_ABSCHNITTE.has(id));
  const angaben: AnalyseAngaben = {
    art: w.art,
    empfaenger: w.empfaenger,
    vergleich: w.vergleich,
    zeitraum: w.zeitraum,
    vorperiode,
    gesellschaften,
    gliederung,
    wuensche: w.wuensche,
    mieternamen: w.mieternamen,
    wordVorlageId: w.wordVorlageId,
    ...(mitForm(w.art) ? { form: kompakt ? ("KOMPAKT" as const) : ("AUSFUEHRLICH" as const) } : {}),
    ...(kompakt ? { herleitungAnhang: !!w.herleitungAnhang } : {}),
  };
  const s = faktenSammler(f, t.analysen.fakten);
  // Kompaktform: keine Rahmenabschnitte (Kennzahlen, Risiken und Termine stehen auf den Seiten selbst)
  const rahmen = kompakt ? { abschnitte: new Map(), luecken: [] } : baueRahmen({ angaben, ist, vor, vorherStichtag: vergleichStichtag, risiken, termine, mietenden, ausblick }, s, t, f);
  const alle = new Map(rahmen.abschnitte);
  const luecken = [...rahmen.luecken];
  const platz: Array<{ abschnitt: string; text: string }> = [];
  const gewaehlt = new Set(gliederung);

  // Ereignisse und Notizen „für Berichte“ (für den Abschnitt „Wesentliche Ereignisse“ und den Cashflow-Rechenweg)
  const mitCashflow = gliederung.some((id) => id.startsWith("cashflow") || id === "ausschuettungsfaehig" || id === "beschluesse");
  let ereignisse: Ereignis[] = [];
  let notizen: Array<{ text: string; quelle: string; datum: IsoDatum }> = [];
  if (gewaehlt.has("ereignisse") || mitCashflow) {
    const geladen = await ladeEreignisGrundlage(kontext, [...ids], w.zeitraum);
    ereignisse = sammleEreignisse(
      {
        haeuser: haeuser.map((h) => ({ id: h.id, name: hausName.get(h.id) ?? "", kaufdatum: h.kaufdatum ?? null, verkehrswerte: h.verkehrswerte })),
        kredite: kredite.map((k) => ({ id: k.id, name: k.bezeichnung, zinsbindungBis: k.zinsbindungBis, buchungen: k.buchungen })),
        kapital: geladen.kapital,
        mietvertraege: haeuser.flatMap((h) => h.einheiten.filter((e) => e.art !== "STELLPLATZ").flatMap((e) => e.mietverhaeltnisse.map((m) => ({ beginn: m.beginn, ende: m.ende, gewerbe: e.art === "GEWERBE" })))),
      },
      w.zeitraum.von,
      w.zeitraum.bis,
      t,
      f,
    );
    notizen = geladen.notizen.map((n) => ({ text: n.text, datum: n.datum, quelle: fuelle(t.analysen.ereignisse.notizQuelle, { name: n.name, datum: f.datum(n.datum) }) }));
  }
  if (gewaehlt.has("ereignisse")) alle.set("ereignisse", baueEreignisAbschnitt(ereignisse, notizen, s, t, f));

  // Rückstände gibt es nur als aktuellen Stand (jüngste Mieterliste): bekannt nur, wenn der Stichtag höchstens 45 Tage zurückliegt
  const tc = t.analysen.cashflow;
  const rueckstand = !details ? { wert: null, fehlt: tc.fehlt.rueckstandRecht } : stichtag >= plusTage(heute(), -45) ? { wert: ist.rueckstand, fehlt: null } : { wert: null, fehlt: tc.fehlt.rueckstandAlt };
  const mitGesellschafter = gliederung.some((id) => GESELLSCHAFTER_ABSCHNITTE.has(id));
  const mitJahr = kompakt || mitGesellschafter || gliederung.some((id) => JAHRES_ABSCHNITTE.has(id));
  const konten = mitCashflow || mitJahr ? await ladeGesellschaftsKonten(kontext, {}, grundlage) : null;
  const kontenGewaehlt = konten ? konten.liste.filter((g) => ids.has(g.id)) : [];

  let je: Awaited<ReturnType<typeof ladeJahresEingabe>> | null = null;
  if (mitJahr) {
    je = await ladeJahresEingabe(kontext, t, { angaben, ids: [...ids], haeuser, hausName, kredite, referenzwerte: grundlage.referenzwerte, ist, vor, vergleichStichtag, konten: kontenGewaehlt, rueckstand });
    if (kompakt) {
      const ke = await ladeKompaktEingabe(kontext, je, { ids: [...ids], haeuser, kredite, alleHaeuser: grundlage.haeuser, alleKredite: grundlage.kredite, referenzwerte: grundlage.referenzwerte, covenants, hausName, risiken, termine, konten: kontenGewaehlt });
      const kb = baueKompakt(ke, gliederung as KompaktSeite[], s, t, f);
      for (const [id, a] of kb.abschnitte) alle.set(id, a);
      luecken.push(...kb.luecken);
      platz.push(...kb.platz);
    } else {
      const jb = baueJahresbericht(je, s, t, f);
      for (const [id, a] of jb.abschnitte) if (gewaehlt.has(id)) alle.set(id, a);
      luecken.push(...jb.luecken);
    }
  }

  let kern: CashflowKern | null = null;
  if (mitCashflow) {
    const mVon = monatsNummer(w.zeitraum.von);
    const mBis = monatsNummer(w.zeitraum.bis);
    const bestand: Array<{ ende: IsoDatum; k: ReturnType<typeof gruppenKennzahlen> }> = [];
    for (let m = mVon; m <= mBis; m++) bestand.push({ ende: monatsende(m), k: gruppenKennzahlen(haeuser, kredite, grundlage.referenzwerte, monatsende(m)) });
    const [abschluesse, kapital] = await Promise.all([
      db.geschaeftsjahr.findMany({
        where: { gesellschaftId: { in: [...ids] }, ende: { gte: alsDbDatum(w.zeitraum.von), lte: alsDbDatum(plusMonate(w.zeitraum.bis, 12)) }, OR: [{ cashflowLaufend: { not: null } }, { cashflowInvestition: { not: null } }, { cashflowFinanzierung: { not: null } }] },
        orderBy: [{ jahr: "asc" }],
        select: { gesellschaftId: true, jahr: true, beginn: true, ende: true, status: true, quelle: true, quelleText: true, cashflowLaufend: true, cashflowInvestition: true, cashflowFinanzierung: true, liquideMittel: true },
      }),
      db.kapitalbewegung.findMany({ where: { gesellschafter: { gesellschaftId: { in: [...ids] } }, art: { in: ["EINLAGE", "RUECKZAHLUNG"] } }, select: { art: true, datum: true, betrag: true } }),
    ]);
    // Eingezahltes Kapital: Einlagen − Rückzahlungen bis zum Stichtag; Bewegungen ohne Datum machen es unbekannt
    const ohneDatum = kapital.some((b) => !b.datum);
    const bisher = kapital.filter((b) => b.datum && isoDatum(b.datum) <= stichtag);
    const kapitalEingezahlt: Decimal | null =
      ohneDatum || bisher.length === 0 ? null : bisher.reduce((x, b) => (b.art === "EINLAGE" ? x.plus(dezimal(b.betrag)) : x.minus(dezimal(b.betrag))), dezimal(0));
    const cf = baueCashflow(
      {
        angaben,
        bestand,
        rueckstand,
        gesellschaften,
        konten: kontenGewaehlt,
        referenzwerte: grundlage.referenzwerte,
        abschluesse: abschluesse.map(
          (a): Abschlusszahlen => ({
            gesellschaft: gesellschaftName.get(a.gesellschaftId) ?? "",
            jahr: a.jahr,
            ende: isoDatum(a.ende),
            entwurf: a.status === "ENTWURF",
            quelle: a.quelleText || tc.abschlussQuelle[a.quelle],
            laufend: a.cashflowLaufend === null ? null : dezimal(a.cashflowLaufend),
            investition: a.cashflowInvestition === null ? null : dezimal(a.cashflowInvestition),
            finanzierung: a.cashflowFinanzierung === null ? null : dezimal(a.cashflowFinanzierung),
            liquideMittel: a.liquideMittel === null ? null : dezimal(a.liquideMittel),
          }),
        ),
        ereignisse,
        notizen,
        kapitalEingezahlt,
        kennzahlen: ist,
      },
      s,
      t,
      f,
    );
    for (const [id, a] of cf.abschnitte) alle.set(id, a);
    luecken.push(...cf.luecken);
    kern = cf.kern;
  }

  let fassungen: GesellschafterFassung[] = [];
  if (mitGesellschafter && je) {
    const gb = baueGesellschafterbericht({ jahr: je, cashflow: kern }, s, t, f);
    for (const [id, a] of gb.abschnitte) if (gewaehlt.has(id)) alle.set(id, a);
    luecken.push(...gb.luecken);
    if (gewaehlt.has("kapitalkonto")) fassungen = gb.fassungen;
  }

  const abschnitte = gliederung.flatMap((id) => {
    const a = alle.get(id);
    return a ? [a] : [];
  });
  // Nur Fakten der gewählten Abschnitte (und die, auf die ihre Herleitungen verweisen); Lücken ebenso
  const fakten = mitBezuegen(s.liste, gewaehlt);
  const titel = new Set(abschnitte.map((a) => a.titel));
  const ta = t.analysen;
  return {
    version: 2,
    art: w.art,
    titel: ta.arten[w.art].name,
    untertitel: `${f.datum(w.zeitraum.von)} – ${f.datum(w.zeitraum.bis)}`,
    mandant: kontext.mandant.name,
    umfang: gesellschaften.map((g) => g.name).join(", "),
    stichtag,
    geschaeftsjahr: ANALYSEN[w.art].zeitraum === "geschaeftsjahr" ? Number(stichtag.slice(0, 4)) : null,
    erstelltAm: new Date().toISOString(),
    erstelltVon: kontext.benutzer.name,
    kennzeichnung: null,
    abschnitte,
    luecken: luecken.filter((l) => titel.has(l.abschnitt)),
    ...(platz.length ? { platz: platz.filter((l) => titel.has(l.abschnitt)) } : {}),
    quellen: [...new Set(fakten.map((x) => x.quelle).filter((q): q is string => !!q))],
    analyse: angaben,
    fakten,
    ...(fassungen.length ? { gesellschafterFassungen: fassungen } : {}),
  };
}

/** Kapitalbewegungen (ohne Namen) und Notizen „für Berichte“ der Gesellschaften. */
async function ladeEreignisGrundlage(kontext: Kontext, ids: string[], z: Zeitraum) {
  const [kapital, notizen] = await Promise.all([
    kontext.db.kapitalbewegung.findMany({
      where: { gesellschafter: { gesellschaftId: { in: ids } }, datum: { gte: alsDbDatum(z.von), lte: alsDbDatum(z.bis) } },
      select: { art: true, datum: true, betrag: true },
    }),
    // Notizen ab Beginn des Zeitraums (auch später geschriebene Erklärungen zum Zeitraum); Sichtbarkeit über kontext.db
    kontext.db.notiz.findMany({
      where: { fuerBerichte: true, gesellschaftId: { in: ids }, erstelltAm: { gte: alsDbDatum(z.von) } },
      orderBy: [{ erstelltAm: "asc" }, { id: "asc" }],
      take: 50,
      select: { text: true, erstelltAm: true, erstelltVonName: true },
    }),
  ]);
  return {
    // Rückzahlungen zählen wie Ausschüttungen als Zahlung an die Gesellschafter
    kapital: kapital.filter((b) => b.datum).map((b) => ({ datum: isoDatum(b.datum!), art: b.art === "EINLAGE" ? ("EINLAGE" as const) : ("AUSSCHUETTUNG" as const), betrag: dezimal(b.betrag) })),
    notizen: notizen.map((n) => ({ text: n.text, datum: isoDatum(n.erstelltAm), name: n.erstelltVonName })),
  };
}

/** Inhalt eines Berichts mit den gespeicherten Abschnittstexten (Version 2). */
export async function ladeMitTexten(kontext: Kontext, berichtId: string, inhalt: BerichtInhalt): Promise<BerichtInhalt> {
  if (inhalt.version !== 2) return inhalt;
  const zeilen = await kontext.db.analysetext.findMany({ where: { berichtId } });
  return mitTexten(inhalt, zeilen);
}

/** Zählt einen KI-Aufruf; false, wenn die Höchstzahl je Bericht oder Tag erreicht ist. */
async function zaehleKiAufruf(kontext: Kontext, berichtId: string): Promise<"ja" | "bericht" | "tag"> {
  const tag = alsDbDatum(heute());
  const v = await kontext.db.kiVerbrauch.findFirst({ where: { tag, zweck: ZWECK }, select: { id: true, anzahl: true } });
  if ((v?.anzahl ?? 0) >= KI_ANALYSE_MAX_TAG) return "tag";
  const { count } = await kontext.db.bericht.updateMany({ where: { id: berichtId, kiAufrufe: { lt: KI_ANALYSE_MAX_BERICHT } }, data: { kiAufrufe: { increment: 1 } } });
  if (count === 0) return "bericht";
  if (v) await kontext.db.kiVerbrauch.update({ where: { id: v.id }, data: { anzahl: { increment: 1 } } });
  else
    try {
      await kontext.db.kiVerbrauch.create({ data: { tag, zweck: ZWECK, anzahl: 1 } as never });
    } catch {
      // gleichzeitig angelegt (paralleler Abschnitt): dann erhöhen
      await kontext.db.kiVerbrauch.updateMany({ where: { tag, zweck: ZWECK }, data: { anzahl: { increment: 1 } } });
    }
  return "ja";
}

/**
 * Schreibt den Text eines Abschnitts neu (KI oder Beispieltext ohne KI) und speichert ihn. Der Aufrufer
 * hat Recht, Sichtbarkeit und Status (Entwurf) geprüft.
 */
export async function schreibeAbschnittText(kontext: Kontext, bericht: { id: string; inhalt: BerichtInhalt }, abschnitt: string, wunsch: string | null): Promise<AbschnittText> {
  const t = texte(kontext.mandant.sprache);
  const tv = t.analysen.vorschau;
  const { inhalt } = bericht;
  if (inhalt.version !== 2 || !inhalt.analyse || !inhalt.fakten || !inhalt.abschnitte.some((a) => a.id === abschnitt)) throw new EingabeFehler(t.fehler.unbekannt);
  const modus = kiModus();
  if (modus === "aus") throw new EingabeFehler(t.analysen.fenster.kiAus);
  let ergebnis: AbschnittText;
  if (modus === "claude") {
    const zaehlung = await zaehleKiAufruf(kontext, bericht.id);
    if (zaehlung === "bericht") throw new EingabeFehler(fuelle(tv.limitBericht, { anzahl: KI_ANALYSE_MAX_BERICHT }));
    if (zaehlung === "tag") throw new EingabeFehler(fuelle(tv.limitTag, { anzahl: KI_ANALYSE_MAX_TAG }));
    const nachricht = analyseNachricht(abschnitt, inhalt.analyse, inhalt.fakten, t, formatierer(kontext.mandant), { wunsch, beschluesse: ANALYSEN[inhalt.analyse.art].beschluesse });
    try {
      ergebnis = (await fuehreAnalysetextDurch(nachricht, inhalt.fakten, t)).ergebnis;
    } catch (e) {
      throw new EingabeFehler(e instanceof KiFehler ? e.message : t.ki.fehlerFormat);
    }
    // Kompaktform: hält der Text die Längen nicht ein, ein zweiter Versuch mit den gezählten Verstößen (zählt als
    // eigener KI-Aufruf; ohne freien Aufruf bleibt der erste Text, die Ausgabe kürzt dann nach den Platzregeln)
    if (inhalt.analyse.form === "KOMPAKT" && istKompaktSeite(abschnitt)) {
      const hinweise = zerlegeKompaktText(abschnitt, ergebnis.text, inhalt.fakten).hinweise;
      if (hinweise.length && (await zaehleKiAufruf(kontext, bericht.id)) === "ja") {
        try {
          const zweiter = (await fuehreAnalysetextDurch(laengenNachricht(nachricht, ergebnis.text, hinweise), inhalt.fakten, t)).ergebnis;
          if (zerlegeKompaktText(abschnitt, zweiter.text, inhalt.fakten).hinweise.length < hinweise.length) ergebnis = zweiter;
        } catch {
          // zweiter Versuch gescheitert: der erste Text bleibt
        }
      }
    }
  } else ergebnis = demoAnalysetext(abschnitt, inhalt.fakten, t, new Date());
  const daten = { text: ergebnis.text, modell: ergebnis.modell, demo: !!ergebnis.demo, geprueft: ergebnis.geprueft as never, bestaetigt: [], wunsch, erstelltAm: new Date(ergebnis.erstelltAm), bearbeitetVonName: null, bearbeitetAm: null };
  await kontext.db.analysetext.upsert({ where: { berichtId_abschnitt: { berichtId: bericht.id, abschnitt } }, create: { berichtId: bericht.id, abschnitt, ...daten } as never, update: daten });
  return ergebnis;
}
