import type { ReactNode } from "react";
import { Bearbeitbar } from "@/components/bearbeitbar";
import { bearbeitenFuer } from "@/lib/daten/bearbeiten";
import Link from "next/link";
import { ExportDaten } from "@/components/export-daten";
import { exportKopf } from "@/lib/export/seiten/kopf";
import { exportFristen } from "@/lib/export/seiten/fristen";
import { Kachel, Kacheln, Karte, Leer, Marke, Reiter, Seitenkopf, Tabelle, type Ton } from "@/components/ui";
import { fuelle, texte, type Texte } from "@/i18n";
import { ansichtStichtag, pruefeZugriff } from "@/lib/auth/kontext";
import { alsDbDatum, plusMonate } from "@/lib/datum";
import { ladeFristEingabe } from "@/lib/daten/fristen";
import { auswahlOptionen, einParam, filterHref } from "@/lib/filter";
import { formatierer } from "@/lib/format";
import { FRIST_ARTEN, FRIST_GRUPPEN, nachMonat, nachWichtigkeit, sammleFristen, type Frist, type FristArt } from "@/lib/fristen";
import { MitHerleitung, Begriff } from "@/components/herleitung";
import { ladeZustaendige } from "@/lib/daten/aufgaben";
import { dezimal } from "@/lib/geld";
import { AuswahlFilter, FilterZeile } from "@/components/auswahl-filter";
import { darf } from "@/lib/auth/rechte";
import { fristSchluessel } from "@/lib/aufgaben";
import { offeneAufgabenJeSchluessel } from "@/lib/daten/aufgaben";
import { AufgabeKnopf } from "../aufgaben/aufgabe-knopf";
import { datumFormat } from "@/lib/intl";
import { Seitennavigation } from "@/components/seitennavigation";
import { seitenweise, type Seite } from "@/lib/seiten";

/** Aufgaben-Knöpfe nur mit Schreibrecht in der Übersicht; Anfrage an die Hausverwaltung nur mit Schreibrecht für Mieter */
type AufgabenInfo = { offen: Map<string, string>; personen: Array<{ id: string; name: string }>; ich: string; anfrage: boolean } | null;

/** Schnellwahl 6/12/24 Monate (Voreinstellung 6) und „alle“; dazu 1–12 Monate im Auswahlfeld. */
const SCHNELL = ["6", "12", "24", "alle"] as const;
const MONATE_WAHL = Array.from({ length: 12 }, (_, i) => String(i + 1));
const STANDARD = "6";
/** Arten mit Knopf „Anfrage an Hausverwaltung“ */
const ANFRAGE: Partial<Record<FristArt, "MIETERHOEHUNG" | "RUECKSTAND">> = { mieterhoehung: "MIETERHOEHUNG", mietrueckstand: "RUECKSTAND" };
const TON: Record<FristArt, Ton> = { notiz: "neutral", refinanzierung: "warnung", kapitalabruf: "warnung", sondertilgung: "gut", zinsbindung: "schlecht", kreditende: "warnung", sicherungsende: "warnung", zinsanpassung: "warnung", covenanttest: "neutral", mietrueckstand: "schlecht", mietende: "warnung", mieterhoehung: "gut", indexanpassung: "gut", versicherung: "warnung", energieausweis: "warnung" };

export default async function FristenSeite({ searchParams }: PageProps<"/fristen">) {
  const sp = await searchParams;
  const kontext = await pruefeZugriff("uebersicht");
  const t = texte(kontext.mandant.sprache);
  const f = formatierer(kontext.mandant);
  const tf = t.fristen;
  const stichtag = ansichtStichtag(kontext);
  const zeitraum = [...SCHNELL, ...MONATE_WAHL].find((z) => z === sp.zeitraum) ?? STANDARD;
  const art = FRIST_ARTEN.find((a) => a === sp.art);
  const filter = { zeitraum: zeitraum === STANDARD ? undefined : zeitraum, art, g: einParam(sp.g) };
  const bis = zeitraum === "alle" ? null : plusMonate(stichtag, Number(zeitraum));
  const zeitraumText = zeitraum === "alle" ? tf.alle : zeitraum === "1" ? tf.monat : fuelle(tf.monate, { anzahl: zeitraum });

  const schreiben = darf(kontext.rechte, "uebersicht", "schreiben");
  const [eingabe, offeneAufgaben, personen] = await Promise.all([ladeFristEingabe(kontext), schreiben ? offeneAufgabenJeSchluessel(kontext) : null, schreiben ? ladeZustaendige(kontext) : []]);
  const ag: AufgabenInfo = offeneAufgaben ? { offen: offeneAufgaben, personen, ich: kontext.benutzer.id, anfrage: darf(kontext.rechte, "mieter", "schreiben") } : null;
  const { fristen: alle, luecken } = sammleFristen(eingabe, stichtag, bis, tf, (d) => f.datum(d));
  const sichtbareLuecken = art ? luecken.filter((l) => l.art === art) : luecken;
  const nachG = filter.g ? alle.filter((x) => x.gesellschaftId === filter.g) : alle;
  const fristen = art ? nachG.filter((x) => x.art === art) : nachG;
  const { faellig: faelligRoh, monate: monateRoh } = nachMonat(fristen, stichtag);
  // Innerhalb von „fällig“ und je Monat nach Wichtigkeit: erst Finanzierung, dann Mietverträge.
  const faellig = nachWichtigkeit(faelligRoh);
  const monate = monateRoh.map(([m, liste]) => [m, nachWichtigkeit(liste)] as const);
  // Bearbeiten-Modus: Daten, die selbst Ausgangswerte sind (Zinsbindung, Kreditende, Mietende), direkt änderbar
  const mitQuelle = fristen.filter((x) => x.quelle);
  const [bKredit, bMv] = await Promise.all([
    bearbeitenFuer(kontext, "Kredit", mitQuelle.filter((x) => x.quelle!.tabelle === "Kredit").map((x) => x.quelle!.id)),
    bearbeitenFuer(kontext, "Mietverhaeltnis", mitQuelle.filter((x) => x.quelle!.tabelle === "Mietverhaeltnis").map((x) => x.quelle!.id)),
  ]);
  const zelle = (x: Frist): ReactNode => {
    if (!x.quelle) return f.datum(x.datum);
    const b = x.quelle.tabelle === "Kredit" ? bKredit : bMv;
    return <Bearbeitbar tabelle={x.quelle.tabelle} id={x.quelle.id} feld={x.quelle.feld} wert={x.datum} anzeige={f.datum(x.datum)} darf={b.darf} quellen={b.quellen} t={t} f={f} />;
  };
  const rueckstaende = (eingabe.rueckstaende ?? []).filter((r) => !filter.g || r.gesellschaftId === filter.g);
  const rueckstandSumme = rueckstaende.reduce((x, r) => x.plus(r.betragWert), dezimal(0));
  const monatsName = datumFormat(f.sprache, { timeZone: "UTC", month: "long", year: "numeric" });
  const anzahl = (a: FristArt) => nachG.filter((x) => x.art === a && x.datum >= stichtag).length;

  // Seitenweise (100 Einträge je Seite) in der Reihenfolge der Ansicht: erst „fällig“ (Mieterhöhungen je Haus
  // zuletzt), dann Monat für Monat. Kacheln, Überschriften mit Anzahl, Rückstände, Lücken und der Export
  // zählen weiter über alle Einträge; nur die Tabellenzeilen kommen seitenweise.
  const faelligSichtbar = faellig.filter((x) => x.art !== "mietrueckstand" || art === "mietrueckstand");
  const erhoehungenFaellig = faelligSichtbar.filter((x) => x.art === "mieterhoehung");
  const proHaus = new Map<string, { ohne: number; mit: number }>();
  for (const x of erhoehungenFaellig) {
    const z = proHaus.get(hausVon(x)) ?? { ohne: 0, mit: 0 };
    if (x.minderung) z.mit++;
    else z.ohne++;
    proHaus.set(hausVon(x), z);
  }
  const reihenfolge: Array<{ frist: Frist; gruppe: string }> = [
    ...faelligSichtbar.filter((x) => x.art !== "mieterhoehung").map((frist) => ({ frist, gruppe: "faellig" })),
    ...erhoehungenFaellig
      .map((frist, nr) => ({ frist, nr }))
      .sort((a, b) => hausVon(a.frist).localeCompare(hausVon(b.frist)) || a.nr - b.nr)
      .map(({ frist }) => ({ frist, gruppe: "faellig" })),
    ...monate.flatMap(([monat, liste]) => liste.map((frist) => ({ frist, gruppe: monat }))),
  ];
  // Spaltenklick sortiert auf dem Server über alle Einträge (Sortwerte wie in den Zellen); dann steht statt
  // der Gliederung nach Fälligkeit und Monat eine durchgehende Liste. Dritter Klick: zurück zur Gliederung.
  const seite = seitenweise(reihenfolge, sp, [
    (z) => z.frist.datum,
    (z) => String(FRIST_ARTEN.indexOf(z.frist.art)).padStart(2, "0"),
    (z) => `${z.frist.titel} ${z.frist.unter}`,
    (z) => z.frist.grundlage,
  ]);
  const sortiert = seite.sortierung !== null;
  const aufSeite = (gruppe: string) => seite.zeilen.filter((z) => z.gruppe === gruppe).map((z) => z.frist);

  return (
    <div className="space-y-6">
      <ExportDaten
        modell={() =>
          exportFristen(
          {
            stichtag,
            zeitraum: zeitraumText,
            filter: [art ? tf.arten[art] : "", filter.g ? (eingabe.gesellschaften.find((g) => g.id === filter.g)?.name ?? "") : ""],
            faellig: faellig.filter((x) => x.art !== "mietrueckstand" || art === "mietrueckstand"),
            monate,
            anzahl: Object.fromEntries(FRIST_ARTEN.map((a) => [a, anzahl(a)])) as Record<FristArt, number>,
            rueckstaende: !art || art === "mietrueckstand" ? rueckstaende.map((r) => ({ mieter: r.mieter, einheit: r.einheit, haus: r.haus, stand: r.stand, betrag: r.betragWert, monatsmieten: r.monatsmieten })) : [],
            luecken: sichtbareLuecken,
            monatsName: (m) => monatsName.format(alsDbDatum(`${m}-01`)),
          },
          exportKopf(kontext),
          t,
          f,
        )}
      />
      <Seitenkopf titel={tf.titel} beschreibung={tf.beschreibung} />

      <div>
        <div className="flex flex-wrap items-end gap-3">
          <Reiter
            eintraege={SCHNELL.map((z) => ({
              href: filterHref("/fristen", filter, "zeitraum", z === STANDARD ? undefined : z),
              text: z === "alle" ? tf.alle : fuelle(tf.monate, { anzahl: z }),
              aktiv: zeitraum === z,
            }))}
          />
          <FilterZeile>
            <AuswahlFilter
              name="zeitraum"
              label={tf.zeitraumWahl}
              optionen={MONATE_WAHL.map((m) => ({ href: filterHref("/fristen", filter, "zeitraum", m === STANDARD ? undefined : m), text: m === "1" ? tf.monat : fuelle(tf.monate, { anzahl: m }), aktiv: zeitraum === m }))}
            />
          </FilterZeile>
        </div>
        <Reiter
          eintraege={[
            { href: filterHref("/fristen", filter, "art", undefined), text: tf.alleArten, aktiv: !art },
            ...FRIST_ARTEN.map((a) => ({ href: filterHref("/fristen", filter, "art", a), text: tf.arten[a], aktiv: art === a })),
          ]}
        />
        {eingabe.gesellschaften.length > 1 && (
          <FilterZeile>
            <AuswahlFilter name="g" label={t.listen.gesellschaft} optionen={auswahlOptionen("/fristen", filter, "g", tf.alleGesellschaften, eingabe.gesellschaften)} />
          </FilterZeile>
        )}
      </div>

      {(Object.keys(FRIST_GRUPPEN) as Array<keyof typeof FRIST_GRUPPEN>).map((gruppe) => (
        <section key={gruppe} data-fristgruppe={gruppe}>
          <h2 className="mb-2 text-sm font-semibold text-slate-700">{tf.gruppen[gruppe]}</h2>
          <Kacheln>
            {FRIST_GRUPPEN[gruppe].map((a) => (
              <Kachel key={a} titel={<FristBegriff art={a} t={t} />} wert={anzahl(a)} unter={a === "mietrueckstand" ? tf.rueckstand.unter : zeitraumText} ton={a === "mietrueckstand" && anzahl(a) > 0 ? "schlecht" : undefined} />
            ))}
          </Kacheln>
        </section>
      ))}

      {rueckstaende.length > 0 && (!art || art === "mietrueckstand") && (
        <Karte
          titel={`${tf.rueckstand.titel} (${rueckstaende.length})`}
          aktionen={
            ag?.anfrage ? (
              <Link href={`/mailversand/neu?anlass=RUECKSTAND${filter.g ? `&g=${filter.g}` : ""}`} className="text-sm font-medium text-teal-700 hover:underline" title={tf.anfrageHvHinweis} data-anfrage-alle="RUECKSTAND">
                {tf.anfrageHvAlle}
              </Link>
            ) : undefined
          }
        >
          <p className="-mt-2 mb-3 text-xs text-slate-500">{tf.rueckstand.hinweis}</p>
          <Kacheln>
            <Kachel titel={tf.rueckstand.anzahl} wert={rueckstaende.length} ton="schlecht" />
            <Kachel
              titel={tf.rueckstand.summe}
              wert={
                <MitHerleitung
                  wert={f.betrag(rueckstandSumme)}
                  herleitung={{ berechnung: tf.rueckstand.formel, werte: rueckstaende.slice(0, 12).map((r) => [r.mieter, r.betrag] as [string, string]), stichtag: [...new Set(rueckstaende.map((r) => f.datum(r.stand)))].join(", ") }}
                  t={t}
                />
              }
            />
          </Kacheln>
          <div className="mt-3">
            <Tabelle>
              <thead>
                <tr>
                  <th>{tf.rueckstand.mieter}</th>
                  <th>{tf.rueckstand.einheit}</th>
                  <th className="text-right">{tf.rueckstand.betrag}</th>
                  <th className="text-right">{tf.rueckstand.monatsmieten}</th>
                  <th>{tf.rueckstand.stand}</th>
                  <th>{tf.rueckstand.entwicklung}</th>
                  {ag && <th />}
                </tr>
              </thead>
              <tbody>
                {rueckstaende.map((r) => {
                  const frist = alle.find((x) => x.art === "mietrueckstand" && x.href === `/mieter/vertraege/${r.id}`);
                  return (
                    <tr key={r.id} data-rueckstand={r.mieter}>
                      <td>
                        <Link href={`/mieter/vertraege/${r.id}`} className="font-medium hover:underline">
                          {r.mieter}
                        </Link>
                      </td>
                      <td>
                        {r.einheit}
                        <div className="text-xs text-slate-500">{r.haus}</div>
                      </td>
                      <td className="text-right" data-sortwert={r.betragWert.toFixed(2)}>{r.betrag}</td>
                      <td className="text-right">{r.monatsmieten}</td>
                      <td data-sortwert={r.stand}>{f.datum(r.stand)}</td>
                      <td className="max-w-xs text-xs text-slate-600" data-entwicklung-text>
                        {r.entwicklung}
                        <div>
                          <Link href={`/rueckstaende?q=${encodeURIComponent(r.mieter)}`} className="text-teal-700 hover:underline">
                            {t.mieter.zurRueckstandsliste}
                          </Link>
                        </div>
                      </td>
                      {ag && <td className="whitespace-nowrap">{frist && <FristKnoepfe frist={frist} t={t} ag={ag} mvId={r.id} />}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </Tabelle>
          </div>
        </Karte>
      )}

      {sortiert && (
        <Karte titel={fuelle(tf.sortiertAlle, { anzahl: f.zahl(seite.gesamt) })}>
          <FristTabelle fristen={seite.zeilen.map((z) => z.frist)} seite={seite} t={t} datum={(d) => f.datum(d)} zelle={zelle} ag={ag} />
        </Karte>
      )}

      {!sortiert && faellig.length > 0 && (seite.seite === 1 || aufSeite("faellig").length > 0) && (
        <Karte titel={`${tf.faellig} (${faellig.length})`}>
          <p className="-mt-2 mb-3 text-xs text-slate-500">{tf.faelligHinweis}</p>
          <FaelligListe fristen={aufSeite("faellig")} seite={seite} proHaus={proHaus} t={t} datum={(d) => f.datum(d)} zelle={zelle} ag={ag} />
        </Karte>
      )}

      {monate.length === 0 && faellig.length === 0 ? (
        <Karte>
          <Leer>{tf.keine}</Leer>
        </Karte>
      ) : sortiert ? null : (
        monate
          .filter(([monat]) => aufSeite(monat).length > 0)
          .map(([monat, liste]) => (
            <Karte key={monat} titel={`${monatsName.format(alsDbDatum(`${monat}-01`))} · ${liste.length === 1 ? tf.eineFrist : fuelle(tf.anzahl, { anzahl: liste.length })}`}>
              <FristTabelle fristen={aufSeite(monat)} seite={seite} t={t} datum={(d) => f.datum(d)} zelle={zelle} ag={ag} />
            </Karte>
          ))
      )}
      {seite.seiten > 1 && (
        <Karte>
          <Seitennavigation seite={seite} pfad="/fristen" sp={sp} t={t} f={f} />
        </Karte>
      )}

      {sichtbareLuecken.length > 0 && (
        <Karte titel={`${tf.luecken} (${sichtbareLuecken.length})`}>
          <p className="mb-3 text-xs text-slate-500">{tf.lueckenHinweis}</p>
          {[...new Set(sichtbareLuecken.map((l) => l.art))].map((a) => {
            const liste = sichtbareLuecken.filter((l) => l.art === a);
            return (
              <details key={a} className="mb-2" data-luecken={a}>
                <summary className="cursor-pointer text-sm text-slate-700">
                  {tf.arten[a]} ({liste.length})
                </summary>
                <ul className="mt-2 space-y-1 text-sm">
                  {liste.map((l, i) => (
                    <li key={`${l.href}-${i}`}>
                      <Link href={l.href} className="hover:underline">
                        {l.titel}
                      </Link>
                      <span className="text-xs text-slate-500">
                        {" "}
                        · {l.unter} · {l.grund}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            );
          })}
        </Karte>
      )}

      <p className="text-xs text-slate-500">
        <span className="font-medium">{tf.regeln}:</span> {tf.regelText}
      </p>
    </div>
  );
}

function FristTabelle({ fristen, seite, t, datum, zelle, ag }: { fristen: Frist[]; seite: Seite<unknown>; t: Texte; datum: (d: string) => string; zelle?: (x: Frist) => ReactNode; ag: AufgabenInfo }) {
  const tf = t.fristen;
  return (
    <Tabelle seite={seite}>
      <thead>
        <tr>
          <th>{tf.datum}</th>
          <th>{t.listen.art}</th>
          <th>{tf.objekt}</th>
          <th>{tf.grundlage}</th>
          {ag && <th />}
        </tr>
      </thead>
      <tbody>
        {fristen.map((x) => (
          <tr key={`${x.art}-${x.href}`} className="align-top hover:bg-slate-50">
            <td className="whitespace-nowrap">{zelle ? zelle(x) : datum(x.datum)}</td>
            <td data-sortwert={String(FRIST_ARTEN.indexOf(x.art)).padStart(2, "0")}>
              <Marke ton={TON[x.art]}>
                <FristBegriff art={x.art} t={t} />
              </Marke>
            </td>
            <td>
              <Link href={x.href} className="font-medium hover:underline">
                {x.titel}
              </Link>
              <div className="text-xs text-slate-500">{x.unter}</div>
              {x.minderung && (
                <div className="mt-0.5" title={x.minderung} data-minderung>
                  <Marke ton="warnung">{x.minderung.split(" (")[0]}</Marke>
                </div>
              )}
            </td>
            <td className="max-w-md text-xs text-slate-600">{x.grundlage}</td>
            {ag && (
              <td className="whitespace-nowrap">
                <FristKnoepfe frist={x} t={t} ag={ag} mvId={x.href.startsWith("/mieter/vertraege/") ? x.href.split("/")[3].split("#")[0] : null} />
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </Tabelle>
  );
}

/** Begriff mit Erklärung (ⓘ) zur Fristart. */
const FRIST_BEGRIFF: Partial<Record<FristArt, Parameters<typeof Begriff>[0]["k"]>> = {
  zinsbindung: "Zinsbindung",
  kreditende: "Kreditlaufzeit",
  sicherungsende: "Zinssicherung",
  zinsanpassung: "Zinsanpassung",
  covenanttest: "Covenanttest",
  sondertilgung: "Sondertilgungsrecht",
  refinanzierung: "Refinanzierung",
  kapitalabruf: "Kapitalabruf",
  mietrueckstand: "Mietrueckstand",
  mieterhoehung: "Mieterhoehung",
  indexanpassung: "Indexmiete",
};
function FristBegriff({ art, t }: { art: FristArt; t: Texte }) {
  const k = FRIST_BEGRIFF[art];
  return k ? <Begriff k={k} t={t}>{t.fristen.arten[art]}</Begriff> : <>{t.fristen.arten[art]}</>;
}

/** Knöpfe je Frist: Aufgabe (mit zuständiger Person) und bei Mieterhöhung/Rückstand „Anfrage an Hausverwaltung“. */
function FristKnoepfe({ frist, t, ag, mvId }: { frist: Frist; t: Texte; ag: NonNullable<AufgabenInfo>; mvId: string | null }) {
  const anlass = ANFRAGE[frist.art];
  return (
    <div className="flex flex-col items-start gap-1">
      <AufgabeKnopf art="frist" schluessel={fristSchluessel(frist)} offen={ag.offen} t={t} personen={ag.personen} ich={ag.ich} />
      {anlass && mvId && ag.anfrage && (
        <Link href={`/mailversand/neu?anlass=${anlass}&mv=${mvId}`} className="text-xs font-medium text-teal-700 hover:underline" title={t.fristen.anfrageHvHinweis} data-anfrage-hv={anlass}>
          ✉ {t.fristen.anfrageHv}
        </Link>
      )}
    </div>
  );
}

/** Haus einer Mieterhöhungs-Frist (Titel „Mieter · Einheit · Haus“ ohne den Mieter). */
const hausVon = (x: Frist) => x.titel.split(" · ").slice(1).join(" · ");

/** Fällige Fristen; schon mögliche Mieterhöhungen je Haus zusammengefasst, weil es viele sein können. */
function FaelligListe({
  fristen,
  seite,
  proHaus,
  t,
  datum,
  zelle,
  ag,
}: {
  /** Einträge dieser Seite */
  fristen: Frist[];
  seite: Seite<unknown>;
  /** Anzahl möglicher Mieterhöhungen je Haus über alle Seiten (ohne und mit laufender Minderung) */
  proHaus: Map<string, { ohne: number; mit: number }>;
  t: Texte;
  datum: (d: string) => string;
  zelle?: (x: Frist) => ReactNode;
  ag: AufgabenInfo;
}) {
  const andere = fristen.filter((x) => x.art !== "mieterhoehung");
  const erhoehungen = fristen.filter((x) => x.art === "mieterhoehung");
  const jeHaus = new Map<string, Frist[]>();
  for (const x of erhoehungen) {
    const haus = hausVon(x);
    jeHaus.set(haus, [...(jeHaus.get(haus) ?? []), x]);
  }
  return (
    <div className="space-y-4">
      {andere.length > 0 && <FristTabelle fristen={andere} seite={seite} t={t} datum={datum} zelle={zelle} ag={ag} />}
      {jeHaus.size > 0 && (
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-3">
            <Marke ton={TON.mieterhoehung}>
              <FristBegriff art="mieterhoehung" t={t} />
            </Marke>
            {ag?.anfrage && (
              <Link href="/mailversand/neu?anlass=MIETERHOEHUNG" className="text-xs font-medium text-teal-700 hover:underline" title={t.fristen.anfrageHvHinweis} data-anfrage-alle="MIETERHOEHUNG">
                ✉ {t.fristen.anfrageHvAlle}
              </Link>
            )}
          </div>
          <div className="space-y-1">
            {[...jeHaus.entries()]
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([haus, liste]) => (
                <details key={haus} className="rounded border border-slate-100 px-3 py-1.5">
                  <summary className="cursor-pointer text-sm">
                    <span className="font-medium">{haus}</span> <span className="text-slate-500">· {fuelle(t.fristen.proHaus, { anzahl: proHaus.get(haus)?.ohne ?? 0 })}</span>
                    {(proHaus.get(haus)?.mit ?? 0) > 0 && <span className="ml-2 text-xs text-amber-800">{fuelle(t.mietaenderungen.mitMinderung, { anzahl: proHaus.get(haus)?.mit ?? 0 })}</span>}
                  </summary>
                  <div className="mt-2">
                    <FristTabelle fristen={liste} seite={seite} t={t} datum={datum} zelle={zelle} ag={ag} />
                  </div>
                </details>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
