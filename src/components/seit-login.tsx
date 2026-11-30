import Link from "next/link";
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

/**
 * „Seit deinem letzten Login“ auf der Startseite: neue Importe, geänderte Kennzahlen, neue Warnungen
 * und fällige Fristen. Bezug ist die letzte erfolgreiche Anmeldung an einem früheren Tag (so bleibt
 * die Karte auch nach mehreren Anmeldungen am selben Tag gefüllt). Kennzahlen werden aus den
 * heutigen Ausgangsdaten zu beiden Tagen gerechnet; nichts wird gespeichert.
 */
export async function SeitLogin({
  kontext,
  t,
  f,
  stichtag,
  grundlage,
  covenants,
  warnungen,
  link,
}: {
  kontext: Kontext;
  t: Texte;
  f: Formatierer;
  stichtag: IsoDatum;
  grundlage: { haeuser: HausDaten[]; kredite: KreditDaten[]; referenzwerte: ReferenzWert[] };
  covenants: CovenantDaten[];
  warnungen: Warnung[];
  link: (w: Warnung) => { href: string | null; name: string };
}) {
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

  const abschnitt = "min-w-0";
  const titel = "mb-2 flex items-center gap-2 text-sm font-semibold text-slate-800";
  return (
    <Karte titel={ts.titel} aktionen={<span className="text-sm text-slate-500">{vorher ? fuelle(ts.seit, { datum: f.datumZeit(vorher.zeit) }) : fuelle(ts.ersteAnmeldung, { tage: ERSATZ_TAGE })}</span>}>
      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4" data-seit-login>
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
              {importe.slice(0, 4).map((i) => (
                <li key={i.id} className="truncate" title={i.dateiname}>
                  <span className="text-slate-500">{f.datum(i.erstelltAm)}</span> {i.haus?.bezeichnung ?? i.kredit?.bezeichnung ?? ""}: {i.dateiname}
                </li>
              ))}
            </ul>
          )}
          {mitImport && (
            <Link href="/import" className="mt-2 inline-block text-sm text-teal-700 hover:underline">
              {ts.zuImporten} →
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
              {geaendert.map((z) => {
                const d = z.alt && z.neu ? z.neu.minus(z.alt) : null;
                const schlechter = d && z.hoeherSchlechter !== null ? d.isPositive() === z.hoeherSchlechter : false;
                return (
                  <li key={z.name}>
                    <span className="text-slate-600">{z.name}:</span> {z.alt ? z.text(z.alt) : <Unbekannt t={t} />} → <span className="font-medium">{z.neu ? z.text(z.neu) : <Unbekannt t={t} />}</span>
                    {d && <span className={`ml-1 text-xs ${schlechter ? "text-red-700" : "text-emerald-700"}`}>({d.isPositive() ? "+" : ""}{z.differenz(d)})</span>}
                  </li>
                );
              })}
            </ul>
          )}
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
              {neueWarnungen.slice(0, 4).map((w) => {
                const l = link(w);
                return (
                  <li key={warnungSchluessel(w)}>
                    {l.href ? <Link href={l.href} className="font-medium text-teal-700 hover:underline">{l.name}</Link> : <span className="font-medium">{l.name}</span>}
                    <span className="text-slate-600">: {warnungText(w, t, f, stichtag)}</span>
                  </li>
                );
              })}
            </ul>
          )}
          <Link href="/#warnungen" className="mt-2 inline-block text-sm text-teal-700 hover:underline">
            {ts.zuWarnungen} →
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
              {faellig.slice(0, 4).map((x, i) => (
                <li key={i}>
                  <span className={x.datum < stichtag ? "text-red-700" : "text-slate-500"}>{f.datum(x.datum)}</span>{" "}
                  <Link href={x.href} className="font-medium text-teal-700 hover:underline">{x.titel}</Link> <span className="text-slate-600">({t.fristen.arten[x.art]})</span>
                </li>
              ))}
            </ul>
          )}
          <Link href="/fristen" className="mt-2 inline-block text-sm text-teal-700 hover:underline">
            {ts.zuFristen} →
          </Link>
        </div>
      </div>
    </Karte>
  );
}
