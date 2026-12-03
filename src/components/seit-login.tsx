import Link from "next/link";
import type { ReactNode } from "react";
import { Unbekannt } from "@/components/herleitung";
import { Karte, Marke } from "@/components/ui";
import { fuelle, type Texte } from "@/i18n";
import type { Kontext } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { verlauf } from "@/lib/auswertung";
import { ladeFristEingabe } from "@/lib/daten/fristen";
import { warnungSchluessel, warnungText } from "@/lib/daten/warnungen";
import { alsDbDatum, isoDatum, plusTage, type IsoDatum } from "@/lib/datum";
import { basisDb } from "@/lib/db/client";
import type { Formatierer } from "@/lib/format";
import { nachWichtigkeit, sammleFristen } from "@/lib/fristen";
import type { Decimal } from "@/lib/geld";
import type { HausDaten } from "@/lib/kennzahlen";
import type { KreditDaten, ReferenzWert } from "@/lib/kredit";
import { ermittleWarnungen, type CovenantDaten, type Warnung } from "@/lib/warnungen";

/** Ohne frühere Anmeldung werden die letzten Tage gezeigt. */
const ERSATZ_TAGE = 7;
const FRIST_TAGE = 30;

/** Je Spalte gezeigte Einträge; der Rest über „alle anzeigen“. */
const MAX_JE_SPALTE = 3;

type Eingabe = {
  kontext: Kontext;
  t: Texte;
  f: Formatierer;
  stichtag: IsoDatum;
  grundlage: { haeuser: HausDaten[]; kredite: KreditDaten[]; referenzwerte: ReferenzWert[] };
  covenants: CovenantDaten[];
  warnungen: Warnung[];
};
export type SeitLoginDaten = Awaited<ReturnType<typeof ladeSeitLogin>>;

/**
 * Daten für „Seit deinem letzten Login“: neue Importe, geänderte Kennzahlen, neue Warnungen und fällige
 * Fristen. Bezug ist die letzte erfolgreiche Anmeldung an einem früheren Tag (so bleibt die Karte auch
 * nach mehreren Anmeldungen am selben Tag gefüllt). Kennzahlen werden aus den heutigen Ausgangsdaten zu
 * beiden Tagen gerechnet; nichts wird gespeichert. Einmal laden, dann für Zusammenfassung und Karte nutzen.
 */
export async function ladeSeitLogin({ kontext, t, f, stichtag, grundlage, covenants, warnungen }: Eingabe) {
  const ts = t.seitLogin;
  const tagesbeginn = alsDbDatum(stichtag);
  const vorher = await basisDb.anmeldeversuch.findFirst({ where: { email: kontext.benutzer.email.toLowerCase(), erfolg: true, zeit: { lt: tagesbeginn } }, orderBy: { zeit: "desc" }, select: { zeit: true } });
  const seitZeit = vorher?.zeit ?? alsDbDatum(plusTage(stichtag, -ERSATZ_TAGE));
  const seit = isoDatum(seitZeit);

  const mitImport = darf(kontext.rechte, "import");
  const hausIds = grundlage.haeuser.map((h) => h.id);
  const kreditIds = grundlage.kredite.map((k) => k.id);
  const [importe, fristEingabe] = await Promise.all([
    mitImport
      ? kontext.db.importvorgang.findMany({
          where: { erstelltAm: { gte: seitZeit }, OR: [{ hausId: { in: hausIds } }, { kreditId: { in: kreditIds } }] },
          orderBy: { erstelltAm: "desc" },
          select: { id: true, dateiname: true, erstelltAm: true, haus: { select: { bezeichnung: true } }, kredit: { select: { bezeichnung: true } } },
        })
      : [],
    ladeFristEingabe(kontext),
  ]);

  // Kennzahlen: damals und heute aus denselben Ausgangsdaten
  const [damals, heute] = verlauf(grundlage.haeuser, grundlage.kredite, grundlage.referenzwerte, [seit, stichtag]);
  const zeilen: Array<{ name: string; alt: Decimal | null; neu: Decimal | null; text: (w: Decimal) => string; differenz: (w: Decimal) => string; hoeherSchlechter: boolean | null }> = [
    { name: ts.kennzahlen.verkehrswert, alt: damals.verkehrswert, neu: heute.verkehrswert, text: (w) => f.betragGanz(w), differenz: (w) => f.betragGanz(w), hoeherSchlechter: false },
    { name: ts.kennzahlen.restschuld, alt: damals.restschuld, neu: heute.restschuld, text: (w) => f.betragGanz(w), differenz: (w) => f.betragGanz(w), hoeherSchlechter: true },
    { name: ts.kennzahlen.ltv, alt: damals.ltv, neu: heute.ltv, text: (w) => f.prozent(w, 1), differenz: (w) => `${f.zahl(w, 1)} PP`, hoeherSchlechter: true },
    { name: ts.kennzahlen.soll, alt: damals.sollJahr, neu: heute.sollJahr, text: (w) => f.betragGanz(w), differenz: (w) => f.betragGanz(w), hoeherSchlechter: false },
    { name: ts.kennzahlen.leerstand, alt: damals.leerstandQuote, neu: heute.leerstandQuote, text: (w) => f.prozent(w, 1), differenz: (w) => `${f.zahl(w, 1)} PP`, hoeherSchlechter: true },
    { name: ts.kennzahlen.dscr, alt: damals.dscr, neu: heute.dscr, text: (w) => f.zahl(w, 2), differenz: (w) => f.zahl(w, 2), hoeherSchlechter: false },
  ];
  const geaendert = zeilen.filter((z) => (z.alt === null) !== (z.neu === null) || (z.alt && z.neu && !z.alt.toDecimalPlaces(2).equals(z.neu.toDecimalPlaces(2))));

  // Neue Warnungen: heute vorhanden, zum damaligen Tag noch nicht (Liquidität ist nur für heute geplant und bleibt außen vor)
  const alt = new Set(ermittleWarnungen(grundlage.haeuser, grundlage.kredite, covenants, grundlage.referenzwerte, seit, []).map(warnungSchluessel));
  const neueWarnungen = warnungen.filter((w) => w.art !== "liquiditaet" && !alt.has(warnungSchluessel(w)));

  const { fristen } = sammleFristen(fristEingabe, stichtag, plusTage(stichtag, FRIST_TAGE), t.fristen, (d) => f.datum(d));
  // Mieterhöhungen und Rückstände sind Möglichkeiten bzw. Daueraufgaben, keine Termine: hier nicht mitgezählt.
  const faellig = nachWichtigkeit(fristen.filter((x) => x.art !== "mietrueckstand" && x.art !== "mieterhoehung" && x.art !== "indexanpassung"));
  const ueberfaellig = faellig.filter((x) => x.datum < stichtag).length;

  return { vorher: vorher?.zeit ?? null, seit, mitImport, importe, zeilen, geaendert, neueWarnungen, faellig, ueberfaellig };
}

/**
 * Schlanke Zeile unter dem Seitentitel, z. B. „2 neue Warnungen · 3 Fristen in 30 Tagen“, mit Sprunglinks.
 * Zeigt nur Teile mit Einträgen; ohne Neuigkeiten erscheint „Nichts Neues seit …“.
 */
export function SeitLoginZeile({ d, t, f }: { d: SeitLoginDaten; t: Texte; f: Formatierer }) {
  const ts = t.seitLogin;
  const teile: Array<{ href: string; text: string; ton: "schlecht" | "warnung" | "neutral" }> = [];
  if (d.neueWarnungen.length > 0) teile.push({ href: "/#warnungen", text: fuelle(d.neueWarnungen.length === 1 ? ts.zeile.warnung : ts.zeile.warnungen, { anzahl: d.neueWarnungen.length }), ton: "schlecht" });
  if (d.faellig.length > 0)
    teile.push({ href: "/fristen", text: fuelle(d.faellig.length === 1 ? ts.zeile.frist : ts.zeile.fristen, { anzahl: d.faellig.length, tage: FRIST_TAGE }), ton: d.ueberfaellig > 0 ? "schlecht" : "warnung" });
  if (d.geaendert.length > 0) teile.push({ href: "#seit-login", text: fuelle(d.geaendert.length === 1 ? ts.zeile.kennzahl : ts.zeile.kennzahlen, { anzahl: d.geaendert.length }), ton: "neutral" });
  if (d.importe.length > 0) teile.push({ href: "/import", text: fuelle(d.importe.length === 1 ? ts.zeile.import : ts.zeile.importe, { anzahl: d.importe.length }), ton: "neutral" });
  const punkt = { schlecht: "bg-red-600", warnung: "bg-amber-500", neutral: "bg-slate-400" };
  return (
    <p className="-mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600" data-seit-login data-seit-login-zeile>
      <span className="text-slate-500">{ts.zeile.titel}</span>
      {teile.length === 0 ? (
        <span>{fuelle(ts.keineAenderung, { datum: f.datum(d.seit) })}</span>
      ) : (
        teile.map((x) => (
          <Link key={x.href} href={x.href} className="inline-flex items-center gap-1.5 rounded text-slate-800 hover:text-teal-700 hover:underline">
            <span aria-hidden className={`size-2 rounded-full ${punkt[x.ton]}`} />
            {x.text}
          </Link>
        ))
      )}
    </p>
  );
}

/** Weitere Einträge einer Spalte ohne eigene Ansicht (geänderte Kennzahlen) über „alle anzeigen“ zum Aufklappen. */
function Rest({ anzahl, children, t }: { anzahl: number; children: ReactNode; t: Texte }) {
  if (anzahl <= MAX_JE_SPALTE) return null;
  const text = fuelle(t.seitLogin.alleAnzeigen, { anzahl });
  return (
    <details className="mt-1 text-sm">
      <summary className="cursor-pointer text-teal-700 hover:underline">{text}</summary>
      <ul className="mt-1 space-y-1">{children}</ul>
    </details>
  );
}

/**
 * Karte „Seit deinem letzten Login“ (kompakt, einklappbar, Zustand gemerkt): je Spalte die Anzahl,
 * höchstens drei Einträge und „alle anzeigen“.
 */
export function SeitLogin({ d, t, f, stichtag, link }: { d: SeitLoginDaten; t: Texte; f: Formatierer; stichtag: IsoDatum; link: (w: Warnung) => { href: string | null; name: string } }) {
  const ts = t.seitLogin;
  const { vorher, seit, mitImport, importe, geaendert, neueWarnungen, faellig, ueberfaellig } = d;
  const kennzahlZeile = (z: (typeof geaendert)[number]) => {
    const diff = z.alt && z.neu ? z.neu.minus(z.alt) : null;
    const schlechter = diff && z.hoeherSchlechter !== null ? diff.isPositive() === z.hoeherSchlechter : false;
    return (
      <li key={z.name} className="tabular-nums">
        <span className="text-slate-600">{z.name}:</span> {z.alt ? z.text(z.alt) : <Unbekannt t={t} />} → <span className="font-medium">{z.neu ? z.text(z.neu) : <Unbekannt t={t} />}</span>
        {diff && (
          <span className={`ml-1 text-xs ${schlechter ? "text-red-700" : "text-emerald-700"}`}>
            ({diff.isPositive() ? "+" : ""}
            {z.differenz(diff)})
          </span>
        )}
      </li>
    );
  };
  // Mehr als drei Einträge: der Link zur Ansicht heißt „alle anzeigen (n)“
  const mehrText = (anzahl: number, sonst: string) => (anzahl > MAX_JE_SPALTE ? fuelle(ts.alleAnzeigen, { anzahl }) : sonst);
  const abschnitt = "min-w-0";
  const titel = "mb-2 flex items-center gap-2 text-sm font-semibold text-slate-800";
  return (
    <Karte titel={ts.titel} aktionen={<span className="text-sm text-slate-500">{vorher ? fuelle(ts.seit, { datum: f.datumZeit(vorher) }) : fuelle(ts.ersteAnmeldung, { tage: ERSATZ_TAGE })}</span>}>
      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4" data-seit-login id="seit-login">
        <div className={abschnitt}>
          <div className={titel}>
            {ts.importe} <Marke ton={importe.length > 0 ? "gut" : "neutral"}>{importe.length}</Marke>
          </div>
          {!mitImport ? (
            <p className="text-sm text-slate-500">{ts.importeGesperrt}</p>
          ) : importe.length === 0 ? (
            <p className="text-sm text-slate-500">{ts.keineImporte}</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {importe.slice(0, MAX_JE_SPALTE).map((i) => (
                <li key={i.id} className="truncate" title={i.dateiname}>
                  <span className="text-slate-500">{f.datum(i.erstelltAm)}</span> {i.haus?.bezeichnung ?? i.kredit?.bezeichnung ?? ""}: {i.dateiname}
                </li>
              ))}
            </ul>
          )}
          {mitImport && (
            <Link href="/import" className="mt-2 inline-block text-sm text-teal-700 hover:underline">
              {mehrText(importe.length, ts.zuImporten)} →
            </Link>
          )}
        </div>
        <div className={abschnitt}>
          <div className={titel}>
            {ts.kennzahlenTitel} <Marke ton={geaendert.length > 0 ? "warnung" : "neutral"}>{geaendert.length}</Marke>
          </div>
          {geaendert.length === 0 ? (
            <p className="text-sm text-slate-500">{fuelle(ts.keineAenderung, { datum: f.datum(seit) })}</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {geaendert.slice(0, MAX_JE_SPALTE).map(kennzahlZeile)}
            </ul>
          )}
          <Rest anzahl={geaendert.length} t={t}>
            {geaendert.slice(MAX_JE_SPALTE).map(kennzahlZeile)}
          </Rest>
          <p className="mt-2 text-xs text-slate-500">{fuelle(ts.kennzahlenHinweis, { von: f.datum(seit), bis: f.datum(stichtag) })}</p>
        </div>
        <div className={abschnitt}>
          <div className={titel}>
            {ts.warnungen} <Marke ton={neueWarnungen.length > 0 ? "schlecht" : "gut"}>{neueWarnungen.length}</Marke>
          </div>
          {neueWarnungen.length === 0 ? (
            <p className="text-sm text-slate-500">{ts.keineWarnungen}</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {neueWarnungen.slice(0, MAX_JE_SPALTE).map((w) => {
                const l = link(w);
                return (
                  <li key={warnungSchluessel(w)} className="line-clamp-2">
                    {l.href ? <Link href={l.href} className="font-medium text-teal-700 hover:underline">{l.name}</Link> : <span className="font-medium">{l.name}</span>}
                    <span className="text-slate-600">: {warnungText(w, t, f, stichtag)}</span>
                  </li>
                );
              })}
            </ul>
          )}
          <Link href="/#warnungen" className="mt-2 inline-block text-sm text-teal-700 hover:underline">
            {mehrText(neueWarnungen.length, ts.zuWarnungen)} →
          </Link>
        </div>
        <div className={abschnitt}>
          <div className={titel}>
            {fuelle(ts.fristen, { tage: FRIST_TAGE })} <Marke ton={ueberfaellig > 0 ? "schlecht" : faellig.length > 0 ? "warnung" : "gut"}>{faellig.length}</Marke>
          </div>
          {faellig.length === 0 ? (
            <p className="text-sm text-slate-500">{ts.keineFristen}</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {faellig.slice(0, MAX_JE_SPALTE).map((x, i) => (
                <li key={i}>
                  <span className={x.datum < stichtag ? "text-red-700" : "text-slate-500"}>{f.datum(x.datum)}</span>{" "}
                  <Link href={x.href} className="font-medium text-teal-700 hover:underline">{x.titel}</Link> <span className="text-slate-600">({t.fristen.arten[x.art]})</span>
                </li>
              ))}
            </ul>
          )}
          <Link href="/fristen" className="mt-2 inline-block text-sm text-teal-700 hover:underline">
            {mehrText(faellig.length, ts.zuFristen)} →
          </Link>
        </div>
      </div>
    </Karte>
  );
}
