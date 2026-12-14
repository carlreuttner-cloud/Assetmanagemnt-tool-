import Link from "next/link";
import type { ReactNode } from "react";
import { AufklappZeilen } from "@/components/aufklapp-zeile";
import { AuswahlFilter, FilterZeile } from "@/components/auswahl-filter";
import { Begriff, Glossar, Hinweismarke, MitHerleitung, RestschuldWert, Unbekannt, ZinssatzWert, type HerleitungDaten } from "@/components/herleitung";
import { Kachel, Kacheln, Karte, Leer, Marke, Seitenkopf, Tabelle, rechts, type Ton } from "@/components/ui";
import { fuelle, texte, type Texte } from "@/i18n";
import { ansichtStichtag, pruefeZugriff } from "@/lib/auth/kontext";
import { herleitungenBeimAufklappen } from "@/lib/herleitung-anfrage";
import { formatMonat, monatsende } from "@/lib/datum";
import { ladeRechengrundlage } from "@/lib/daten/portfolio";
import { auswahlOptionen, einParam, filterHref } from "@/lib/filter";
import { formatierer, type Formatierer } from "@/lib/format";
import type { Decimal } from "@/lib/geld";
import type { KreditDaten, ReferenzWert } from "@/lib/kredit";
import {
  istAbweichung,
  letzterVollstaendigerMonat,
  MARKIERUNGEN,
  monatAusSchluessel,
  monatSchluessel,
  monatsverlauf,
  imSpiegel,
  spiegelZeile,
  summiereSpiegel,
  type Markierung,
  type SpiegelMonat,
  type SpiegelSumme,
  type SpiegelZeile,
} from "@/lib/kreditspiegel";
import { ExportDaten } from "@/components/export-daten";
import { exportKopf } from "@/lib/export/seiten/kopf";
import { exportKreditspiegel } from "@/lib/export/seiten/kreditlisten";

const PFAD = "/kreditspiegel";
const MARKE_TON: Record<Markierung, Ton> = { abweichung: "schlecht", buchungFehlt: "warnung", sondertilgung: "neutral", keinPlan: "neutral" };
/** Spalten der Haupttabelle (für die aufgeklappte Detailzeile) */
const SPALTEN = 18;

type Angabe = { bank: string | null; gesellschaft: { id: string; name: string }; haeuser: Array<{ id: string; name: string }> };

export default async function KreditspiegelSeite({ searchParams }: PageProps<"/kreditspiegel">) {
  const kontext = await pruefeZugriff("gesellschaften");
  await herleitungenBeimAufklappen();
  const t = texte(kontext.mandant.sprache);
  const ts = t.kreditspiegel;
  const f = formatierer(kontext.mandant);
  const sp = await searchParams;
  const filter = { m: einParam(sp.m), v: einParam(sp.v), g: einParam(sp.g), b: einParam(sp.b), x: einParam(sp.x), ansicht: einParam(sp.ansicht) };
  const stichtag = ansichtStichtag(kontext);

  // Monat: Voreinstellung letzter vollständiger Monat; Vergleich: Voreinstellung Vormonat (nur frühere Monate)
  const standard = letzterVollstaendigerMonat(stichtag);
  const bisMonat = standard + 1; // laufender Monat (unvollständig) ist wählbar
  const gewaehlt = (() => {
    const m = monatAusSchluessel(filter.m);
    return m !== null && m <= bisMonat ? m : standard;
  })();
  const vergleich = (() => {
    const v = monatAusSchluessel(filter.v);
    return v !== null && v < gewaehlt ? v : gewaehlt - 1;
  })();
  const name = (m: number) => formatMonat(monatsende(m), f.sprache);

  // Sichtbarer Ausschnitt (Rechte und Portfolio-Auswahl) wie auf den übrigen Finanzierungsseiten
  const basis = await ladeRechengrundlage(kontext, { bereich: true });
  const angabenDb = await kontext.db.kredit.findMany({
    where: { id: { in: basis.kredite.map((k) => k.id) } },
    select: { id: true, bank: true, gesellschaft: { select: { id: true, name: true } }, haeuser: { select: { haus: { select: { id: true, bezeichnung: true } } } } },
  });
  const angabe = new Map<string, Angabe>(angabenDb.map((a) => [a.id, { bank: a.bank, gesellschaft: a.gesellschaft, haeuser: a.haeuser.map((h) => ({ id: h.haus.id, name: h.haus.bezeichnung })) }]));
  const banken = [...new Set(angabenDb.map((a) => a.bank).filter((b): b is string => !!b))].sort((a, b) => a.localeCompare(b, "de"));
  const gesellschaften = [...new Map(angabenDb.map((a) => [a.gesellschaft.id, a.gesellschaft])).values()].sort((a, b) => a.name.localeCompare(b.name, "de"));

  const alle = basis.kredite
    .map((k) => ({ k, z: spiegelZeile(k, gewaehlt, vergleich) }))
    .filter(({ z }) => imSpiegel(z));
  const nachFilter = alle.filter(({ k }) => (!filter.g || k.gesellschaftId === filter.g) && (!filter.b || angabe.get(k.id)?.bank === filter.b));
  const passt = (z: SpiegelZeile) =>
    !filter.x ? true : filter.x === "auffaellig" ? z.markierungen.includes("abweichung") || z.markierungen.includes("buchungFehlt") : z.markierungen.includes(filter.x as Markierung);
  const zeilen = nachFilter
    .filter(({ z }) => passt(z))
    .sort((a, b) => {
      const ga = angabe.get(a.k.id)?.gesellschaft.name ?? "";
      const gb = angabe.get(b.k.id)?.gesellschaft.name ?? "";
      return ga === gb ? a.k.bezeichnung.localeCompare(b.k.bezeichnung, "de") : ga.localeCompare(gb, "de");
    });
  const gesamt = summiereSpiegel(zeilen.map((x) => x.z));
  const flach = filter.ansicht === "flach";

  const href = (schluessel: string, wert: string | undefined) => filterHref(PFAD, filter, schluessel, wert);
  const monate = Array.from({ length: 36 }, (_, i) => bisMonat - i);
  const kopf = (
    <thead>
      <tr>
        <th colSpan={4} data-nicht-sortieren />
        <th colSpan={3} className="text-center" data-nicht-sortieren>{ts.gruppen.restschuld}</th>
        <th colSpan={3} className="text-center" data-nicht-sortieren>{ts.gruppen.bank}</th>
        <th colSpan={2} className="text-center" data-nicht-sortieren>{ts.gruppen.plan}</th>
        <th colSpan={3} className="text-center" data-nicht-sortieren><Begriff k="AbweichungPlan" t={t}>{ts.gruppen.abweichung}</Begriff></th>
        <th colSpan={3} className="text-center" data-nicht-sortieren>{ts.gruppen.konditionen}</th>
      </tr>
      <tr>
        <th>{ts.kredit}</th>
        <th>{ts.bank}</th>
        <th>{ts.gesellschaft}</th>
        <th>{ts.haeuser}</th>
        <th className={rechts}>{fuelle(ts.restschuldAm, { monat: name(vergleich) })}</th>
        <th className={rechts}>{fuelle(ts.restschuldAm, { monat: name(gewaehlt) })}</th>
        <th className={rechts}>{ts.veraenderung}</th>
        <th className={rechts}>{ts.zins}</th>
        <th className={rechts}>{ts.tilgung}</th>
        <th className={rechts}>{ts.sondertilgung}</th>
        <th className={rechts}>{ts.zins}</th>
        <th className={rechts}>{ts.tilgung}</th>
        <th className={rechts}>{ts.zins}</th>
        <th className={rechts}>{ts.tilgung}</th>
        <th className={rechts}>{ts.restschuld}</th>
        <th className={rechts}>{ts.zinssatz}</th>
        <th>{ts.zinsArt}</th>
        <th>{ts.zinsbindungBis}</th>
      </tr>
    </thead>
  );
  const kreditZeile = ({ k, z }: { k: KreditDaten; z: SpiegelZeile }) => (
    <KreditZeile key={k.id} k={k} z={z} a={angabe.get(k.id)} referenzwerte={basis.referenzwerte} t={t} f={f} vergleichName={name(vergleich)} monatName={name(gewaehlt)} />
  );
  const jeGesellschaft = gesellschaften
    .map((g) => ({ g, liste: zeilen.filter((x) => x.k.gesellschaftId === g.id) }))
    .filter((x) => x.liste.length > 0);
  const anzahlAbweichung = gesamt.markierungen.abweichung;

  return (
    <div className="space-y-6">
      {zeilen.length > 0 && (
        <ExportDaten
          modell={() =>
          exportKreditspiegel(
            {
              monat: gewaehlt,
              vergleich,
              zeilen: zeilen.map(({ k, z }) => ({ kredit: k.bezeichnung, gesellschaft: angabe.get(k.id)?.gesellschaft.name ?? "", bank: angabe.get(k.id)?.bank ?? null, zinsbindungBis: k.zinsbindungBis, z })),
              filter: [
                filter.g ? (gesellschaften.find((g) => g.id === filter.g)?.name ?? "") : "",
                filter.b ?? "",
                filter.x ? (filter.x === "auffaellig" ? ts.nurAuffaellig : (ts.markierungen[filter.x as Markierung] ?? "")) : "",
              ].filter(Boolean),
            },
            exportKopf(kontext),
            t,
            f,
          )}
        />
      )}
      <Seitenkopf titel={t.navigation.kreditspiegel} beschreibung={t.seiten.kreditspiegel} />
      <FilterZeile>
        <AuswahlFilter
          name="m"
          label={ts.monat}
          optionen={monate.map((m) => ({ href: filterHref(PFAD, { ...filter, v: undefined }, "m", m === standard ? undefined : monatSchluessel(m)), text: name(m), aktiv: m === gewaehlt }))}
        />
        <AuswahlFilter
          name="v"
          label={ts.vergleich}
          optionen={Array.from({ length: 24 }, (_, i) => gewaehlt - 1 - i).map((v) => ({
            href: href("v", v === gewaehlt - 1 ? undefined : monatSchluessel(v)),
            text: v === gewaehlt - 1 ? fuelle(ts.vormonat, { monat: name(v) }) : name(v),
            aktiv: v === vergleich,
          }))}
        />
        {gesellschaften.length > 1 && <AuswahlFilter name="g" label={ts.gesellschaft} optionen={auswahlOptionen(PFAD, filter, "g", t.listen.alleGesellschaften, gesellschaften)} />}
        {banken.length > 1 && <AuswahlFilter name="b" label={ts.bank} optionen={auswahlOptionen(PFAD, filter, "b", ts.alleBanken, banken.map((b) => ({ id: b, name: b })))} />}
        <AuswahlFilter
          name="x"
          label={ts.anzeigen}
          optionen={[
            { href: href("x", undefined), text: ts.alleKredite, aktiv: !filter.x },
            { href: href("x", "auffaellig"), text: ts.nurAuffaellig, aktiv: filter.x === "auffaellig" },
            ...MARKIERUNGEN.map((m) => ({ href: href("x", m), text: fuelle(ts.nurMarkierung, { markierung: ts.markierungen[m] }), aktiv: filter.x === m })),
          ]}
        />
        <AuswahlFilter
          name="ansicht"
          label={ts.gliederung}
          optionen={[
            { href: href("ansicht", undefined), text: ts.jeGesellschaft, aktiv: !flach },
            { href: href("ansicht", "flach"), text: ts.flach, aktiv: flach },
          ]}
        />
      </FilterZeile>
      <p className="text-sm text-slate-600">{ts.hinweis}</p>

      {alle.length === 0 ? (
        <Leer>{ts.keine}</Leer>
      ) : (
        <>
          <Kacheln>
            <Kachel
              titel={fuelle(ts.kacheln.restschuld, { monat: name(gewaehlt) })}
              wert={<SummenWert wert={gesamt.aktuell} fehlt={gesamt.fehlt.aktuell} gesamt={gesamt.kredite} t={t} f={f} ganz />}
              unter={fuelle(ts.kacheln.restschuldUnter, { vergleich: name(vergleich), veraenderung: vorzeichen(gesamt.veraenderung, f) })}
            />
            <Kachel
              titel={fuelle(ts.kacheln.bank, { monat: name(gewaehlt) })}
              wert={<SummenWert wert={gesamt.bankZins.plus(gesamt.bankTilgung)} fehlt={Math.max(gesamt.fehlt.bankZins, gesamt.fehlt.bankTilgung)} gesamt={gesamt.kredite} t={t} f={f} ganz />}
              unter={fuelle(ts.kacheln.bankUnter, { zins: f.betragGanz(gesamt.bankZins), tilgung: f.betragGanz(gesamt.bankTilgung) })}
            />
            <Kachel
              titel={ts.kacheln.abweichung}
              wert={fuelle(ts.kacheln.abweichungWert, { anzahl: anzahlAbweichung })}
              unter={fuelle(ts.kacheln.abweichungUnter, { zins: vorzeichen(gesamt.abweichungZins, f), tilgung: vorzeichen(gesamt.abweichungTilgung, f), restschuld: vorzeichen(gesamt.abweichungRestschuld, f) })}
              ton={anzahlAbweichung > 0 ? "warnung" : undefined}
            />
            <Kachel
              titel={ts.kacheln.markiert}
              wert={zeilen.filter((x) => x.z.markierungen.length > 0).length}
              unter={fuelle(ts.kacheln.markiertUnter, { fehlt: gesamt.markierungen.buchungFehlt, sonder: gesamt.markierungen.sondertilgung, ohnePlan: gesamt.markierungen.keinPlan })}
              ton={gesamt.markierungen.buchungFehlt + anzahlAbweichung > 0 ? "warnung" : undefined}
            />
          </Kacheln>

          <Karte titel={<span id="tabelle">{fuelle(ts.tabelle, { monat: name(gewaehlt) })}</span>}>
            {zeilen.length === 0 ? (
              <Leer>{fuelle(ts.keineTreffer, { monat: name(gewaehlt) })}</Leer>
            ) : (
              <Tabelle className="text-xs">
                {kopf}
                {flach ? (
                  <tbody>{zeilen.map(kreditZeile)}</tbody>
                ) : (
                  jeGesellschaft.flatMap(({ g, liste }) => [
                    <tbody key={g.id} data-gesellschaft={g.id}>{liste.map(kreditZeile)}</tbody>,
                    <tbody key={`${g.id}-summe`} data-summe-gesellschaft={g.id}>
                      <SummenZeile s={summiereSpiegel(liste.map((x) => x.z))} titel={fuelle(ts.summeGesellschaft, { gesellschaft: g.name })} t={t} f={f} />
                    </tbody>,
                  ])
                )}
                <tfoot>
                  <SummenZeile s={gesamt} titel={ts.summeGesamt} t={t} f={f} />
                </tfoot>
              </Tabelle>
            )}
          </Karte>

          <Glossar begriffe={["Kreditspiegel", "AbweichungPlan", "Restschuld", "Sondertilgung", "Zinsbindung", "Referenzzins", "Marge"]} t={t} />
        </>
      )}
    </div>
  );
}

function vorzeichen(w: Decimal, f: Formatierer) {
  return `${w.greaterThan(0) ? "+" : ""}${f.betrag(w)}`;
}

function SummenWert({ wert, fehlt, gesamt, t, f, ganz = false }: { wert: Decimal; fehlt: number; gesamt: number; t: Texte; f: Formatierer; ganz?: boolean }) {
  const ts = t.kreditspiegel;
  if (gesamt > 0 && fehlt >= gesamt) return <Unbekannt t={t} />;
  const text = ganz ? f.betragGanz(wert) : f.betrag(wert);
  if (fehlt === 0) return <>{text}</>;
  return (
    <MitHerleitung
      wert={
        <>
          {text}
          <Hinweismarke>{ts.unvollstaendig}</Hinweismarke>
        </>
      }
      herleitung={{ berechnung: ts.herleitung.summe, fehlt: [fuelle(ts.summeFehlt, { anzahl: fehlt, gesamt })] }}
      t={t}
      ausrichtung="rechts"
    />
  );
}

/** Abweichung Bank − Plan: rot ab 1 €, sonst grau; mit Herleitung. */
function AbweichungZelle({ d, bank, plan, formel, t, f, fehlt }: { d: Decimal | null; bank: ReactNode; plan: ReactNode; formel: string; t: Texte; f: Formatierer; fehlt?: string[] }) {
  const ts = t.kreditspiegel;
  const herleitung: HerleitungDaten = {
    berechnung: formel,
    werte: [
      [ts.herleitung.werteBank, bank],
      [ts.herleitung.wertePlan, plan],
    ],
    quelle: `${ts.herleitung.quelleBank}; ${ts.herleitung.quellePlan}`,
    fehlt,
  };
  const abw = d !== null && istAbweichung(d);
  return (
    <td className={rechts} data-sortwert={d?.toFixed(2) ?? ""} data-abweichung={abw ? "ja" : d === null ? "unbekannt" : "nein"}>
      <MitHerleitung
        wert={d === null ? <Unbekannt t={t} /> : <span className={abw ? "font-semibold text-red-700" : "text-slate-500"}>{abw && d.greaterThan(0) ? "+" : ""}{f.betrag(d)}</span>}
        herleitung={herleitung}
        t={t}
        ausrichtung="rechts"
      />
    </td>
  );
}

function bankHerleitung(z: SpiegelMonat, art: "ZINS" | "TILGUNG", t: Texte, f: Formatierer): HerleitungDaten {
  const ts = t.kreditspiegel;
  const monat = formatMonat(z.monatsende, f.sprache);
  const fehlt = z.fehlt.includes(art);
  return {
    berechnung: fuelle(ts.herleitung.bank, { art: t.buchungsArten[art], monat }),
    werte: z.bank.tage.length ? [[ts.herleitung.bankTage, z.bank.tage.map((d) => f.datum(d)).join(", ")]] : undefined,
    quelle: ts.herleitung.quelleBank,
    fehlt: fehlt ? [fuelle(ts.herleitung.bankFehlt, { art: t.buchungsArten[art], monat })] : undefined,
    nachtragen: fehlt ? [{ href: `/gesellschaften/kredite/${z.kreditId}#buchungen`, text: ts.herleitung.nachtragenBuchung }] : undefined,
  };
}

function planHerleitung(z: SpiegelMonat, t: Texte, f: Formatierer): HerleitungDaten {
  const ts = t.kreditspiegel;
  const monat = formatMonat(z.monatsende, f.sprache);
  if (!z.plan) {
    return {
      berechnung: z.planLuecke === "ausserhalb" ? fuelle(ts.herleitung.ausserhalb, { monat }) : ts.herleitung.keinPlan,
      fehlt: [ts.markierungen.keinPlan],
      nachtragen: [{ href: `/gesellschaften/kredite/${z.kreditId}#tilgungsplaene`, text: ts.herleitung.nachtragenPlan }],
    };
  }
  return {
    berechnung: z.plan.faelligAm.length
      ? fuelle(ts.herleitung.plan, { version: z.plan.version, faellig: z.plan.faelligAm.map((d) => f.datum(d)).join(", ") })
      : fuelle(ts.herleitung.planKeine, { monat }),
    quelle: ts.herleitung.quellePlan,
  };
}

function WertZelle({ wert, herleitung, t, f, faellig = true }: { wert: Decimal | null; herleitung: HerleitungDaten; t: Texte; f: Formatierer; faellig?: boolean }) {
  return (
    <td className={rechts} data-sortwert={wert?.toFixed(2) ?? ""}>
      <MitHerleitung
        wert={wert === null ? <Unbekannt t={t} /> : !faellig && wert.isZero() ? <span className="text-slate-500">–</span> : f.betrag(wert)}
        herleitung={herleitung}
        t={t}
        ausrichtung="rechts"
      />
    </td>
  );
}

function KreditZeile({
  k,
  z,
  a,
  referenzwerte,
  t,
  f,
  vergleichName,
  monatName,
}: {
  k: KreditDaten;
  z: SpiegelZeile;
  a: Angabe | undefined;
  referenzwerte: ReferenzWert[];
  t: Texte;
  f: Formatierer;
  vergleichName: string;
  monatName: string;
}) {
  const ts = t.kreditspiegel;
  const th = ts.herleitung;
  const bankText = (w: Decimal | null) => (w === null ? t.allgemein.unbekannt : f.betrag(w));
  const planText = (w: Decimal | null | undefined) => (w === null || w === undefined ? t.allgemein.unbekannt : f.betrag(w));
  const restschuldFehlt = z.restschuld && !z.restschuldImMonat ? [fuelle(th.restschuldAlt, { datum: f.datum(z.restschuld.stichtag), monat: monatName })] : undefined;
  return (
    <AufklappZeilen
      id={`kredit-${k.id}`}
      spalten={SPALTEN}
      texte={{ auf: ts.verlaufAufklappen, zu: ts.verlaufZuklappen }}
      markiert={z.markierungen.includes("abweichung") || z.markierungen.includes("buchungFehlt")}
      erste={
        <>
          <Link href={`/gesellschaften/kredite/${k.id}`} className="font-medium hover:underline">
            {k.bezeichnung}
          </Link>
          {z.markierungen.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1" data-sortierung-ignorieren data-markierungen={z.markierungen.join(" ")}>
              {z.markierungen.map((m) => (
                <Marke key={m} ton={MARKE_TON[m]}>
                  {ts.markierungen[m]}
                </Marke>
              ))}
            </div>
          )}
        </>
      }
      zellen={
        <>
          <td>{a?.bank ?? "–"}</td>
          <td>
            {a && (
              <Link href={`/gesellschaften/${a.gesellschaft.id}`} className="hover:underline">
                {a.gesellschaft.name}
              </Link>
            )}
          </td>
          <td>
            {a?.haeuser.map((h, i) => (
              <span key={h.id}>
                {i > 0 && ", "}
                <Link href={`/haeuser/${h.id}`} className="hover:underline">
                  {h.name}
                </Link>
              </span>
            ))}
          </td>
          <td className={rechts} data-sortwert={z.vergleich?.betrag.toFixed(2) ?? ""}>
            <RestschuldWert nachweis={z.vergleich} kreditId={k.id} t={t} f={f} />
          </td>
          <td className={rechts} data-sortwert={z.restschuld?.betrag.toFixed(2) ?? ""}>
            <RestschuldWert nachweis={z.restschuld} kreditId={k.id} t={t} f={f} />
          </td>
          <td className={rechts} data-sortwert={z.veraenderung?.toFixed(2) ?? ""}>
            <MitHerleitung
              wert={z.veraenderung === null ? <Unbekannt t={t} /> : vorzeichen(z.veraenderung, f)}
              herleitung={{
                berechnung: fuelle(th.formelVeraenderung, { monat: monatName, vergleich: vergleichName }),
                werte: [
                  [vergleichName, z.vergleich ? `${f.betrag(z.vergleich.betrag)} (${f.datum(z.vergleich.stichtag)})` : t.allgemein.unbekannt],
                  [monatName, z.restschuld ? `${f.betrag(z.restschuld.betrag)} (${f.datum(z.restschuld.stichtag)})` : t.allgemein.unbekannt],
                ],
                hinweis: z.bank.sondertilgung.greaterThan(0) ? fuelle(th.sondertilgung, { betrag: f.betrag(z.bank.sondertilgung) }) : undefined,
              }}
              t={t}
              ausrichtung="rechts"
            />
          </td>
          <WertZelle wert={z.bank.zins} herleitung={bankHerleitung(z, "ZINS", t, f)} t={t} f={f} faellig={z.faellig} />
          <WertZelle wert={z.bank.tilgung} herleitung={bankHerleitung(z, "TILGUNG", t, f)} t={t} f={f} faellig={z.faellig} />
          <td className={rechts} data-sortwert={z.bank.sondertilgung.toFixed(2)}>
            {z.bank.sondertilgung.isZero() ? <span className="text-slate-500">–</span> : f.betrag(z.bank.sondertilgung)}
          </td>
          <WertZelle wert={z.plan?.zins ?? null} herleitung={planHerleitung(z, t, f)} t={t} f={f} faellig={z.faellig} />
          <WertZelle wert={z.plan?.tilgung ?? null} herleitung={planHerleitung(z, t, f)} t={t} f={f} faellig={z.faellig} />
          <AbweichungZelle d={z.abweichung.zins} bank={bankText(z.bank.zins)} plan={planText(z.plan?.zins)} formel={th.formelAbweichung} t={t} f={f} />
          <AbweichungZelle d={z.abweichung.tilgung} bank={bankText(z.bank.tilgung)} plan={planText(z.plan?.tilgung)} formel={th.formelAbweichung} t={t} f={f} />
          <AbweichungZelle
            d={z.abweichung.restschuld}
            bank={z.restschuld ? `${f.betrag(z.restschuld.betrag)} (${f.datum(z.restschuld.stichtag)})` : t.allgemein.unbekannt}
            plan={planText(z.plan?.restschuld)}
            formel={fuelle(th.formelRestschuld, { monat: monatName })}
            t={t}
            f={f}
            fehlt={restschuldFehlt}
          />
          <td className={rechts}>
            <ZinssatzWert k={k} referenzwerte={referenzwerte} stichtag={z.monatsende} t={t} f={f} />
          </td>
          <td>{k.zinsArt === "VARIABEL" ? <Link href={`/zinsanpassungen#kredit-${k.id}`} className="hover:underline">{t.zinsArten.VARIABEL}</Link> : t.zinsArten.FEST}</td>
          <td data-sortwert={k.zinsArt === "FEST" ? (k.zinsbindungBis ?? "") : ""}>{k.zinsArt === "FEST" && k.zinsbindungBis ? f.datum(k.zinsbindungBis) : <span className="text-slate-500">–</span>}</td>
        </>
      }
      detail={<Verlauf k={k} bis={z.monat} t={t} f={f} />}
    />
  );
}

/** Monatsverlauf der letzten 12 Monate (Bank gegen Plan) in der aufgeklappten Zeile. */
function Verlauf({ k, bis, t, f }: { k: KreditDaten; bis: number; t: Texte; f: Formatierer }) {
  const ts = t.kreditspiegel;
  const vs = ts.verlaufSpalten;
  const monate = monatsverlauf(k, bis, 12).reverse();
  const wert = (w: Decimal | null | undefined, faellig = true) => (w === null || w === undefined ? <Unbekannt t={t} /> : !faellig && w.isZero() ? <span className="text-slate-500">–</span> : f.betrag(w));
  const delta = (d: Decimal | null) => (
    <td className={rechts} data-sortwert={d?.toFixed(2) ?? ""}>
      {d === null ? <Unbekannt t={t} /> : <span className={istAbweichung(d) ? "font-semibold text-red-700" : "text-slate-500"}>{istAbweichung(d) && d.greaterThan(0) ? "+" : ""}{f.betrag(d)}</span>}
    </td>
  );
  return (
    <div className="py-2" data-monatsverlauf>
      <p className="mb-2 text-xs font-semibold text-slate-700">{fuelle(ts.verlaufTitel, { monat: formatMonat(monatsende(bis), f.sprache) })}</p>
      <Tabelle className="text-xs">
        <thead>
          <tr>
            <th>{vs.monat}</th>
            <th className={rechts}>{vs.zinsBank}</th>
            <th className={rechts}>{vs.zinsPlan}</th>
            <th className={rechts}>{vs.abweichung} {ts.zins}</th>
            <th className={rechts}>{vs.tilgungBank}</th>
            <th className={rechts}>{vs.tilgungPlan}</th>
            <th className={rechts}>{vs.abweichung} {ts.tilgung}</th>
            <th className={rechts}>{ts.sondertilgung}</th>
            <th className={rechts}>{vs.restschuldBank}</th>
            <th className={rechts}>{vs.restschuldPlan}</th>
            <th className={rechts}>{vs.abweichung} {ts.restschuld}</th>
            <th>{ts.markierung}</th>
          </tr>
        </thead>
        <tbody>
          {monate.map((m) => (
            <tr key={m.monat}>
              <td data-sortwert={m.monatsende}>{formatMonat(m.monatsende, f.sprache)}</td>
              <td className={rechts} data-sortwert={m.bank.zins?.toFixed(2) ?? ""}>{wert(m.bank.zins, m.faellig)}</td>
              <td className={rechts} data-sortwert={m.plan?.zins.toFixed(2) ?? ""}>{wert(m.plan?.zins, m.faellig)}</td>
              {delta(m.abweichung.zins)}
              <td className={rechts} data-sortwert={m.bank.tilgung?.toFixed(2) ?? ""}>{wert(m.bank.tilgung, m.faellig)}</td>
              <td className={rechts} data-sortwert={m.plan?.tilgung.toFixed(2) ?? ""}>{wert(m.plan?.tilgung, m.faellig)}</td>
              {delta(m.abweichung.tilgung)}
              <td className={rechts} data-sortwert={m.bank.sondertilgung.toFixed(2)}>{m.bank.sondertilgung.isZero() ? <span className="text-slate-500">–</span> : f.betrag(m.bank.sondertilgung)}</td>
              <td className={rechts} data-sortwert={m.restschuld?.betrag.toFixed(2) ?? ""}>
                {m.restschuld ? (
                  <>
                    {f.betrag(m.restschuld.betrag)}
                    {!m.restschuldImMonat && m.restschuld.herkunft !== "nichtAusgezahlt" && <div className="text-[10px] text-slate-500">{t.allgemein.stand} {f.datum(m.restschuld.stichtag)}</div>}
                  </>
                ) : (
                  <Unbekannt t={t} />
                )}
              </td>
              <td className={rechts} data-sortwert={m.plan?.restschuld?.toFixed(2) ?? ""}>{wert(m.plan?.restschuld)}</td>
              {delta(m.abweichung.restschuld)}
              <td>
                <div className="flex flex-wrap gap-1">
                  {m.markierungen.map((x) => (
                    <Marke key={x} ton={MARKE_TON[x]}>
                      {ts.markierungen[x]}
                    </Marke>
                  ))}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </Tabelle>
    </div>
  );
}

function SummenZeile({ s, titel, t, f }: { s: SpiegelSumme; titel: string; t: Texte; f: Formatierer }) {
  const zelle = (wert: Decimal, fehlt: number, mitVorzeichen = false) => (
    <td className={rechts}>
      {fehlt > 0 && fehlt >= s.kredite ? (
        <Unbekannt t={t} />
      ) : mitVorzeichen ? (
        <span className={istAbweichung(wert) ? "text-red-700" : undefined}>
          {fehlt > 0 ? <SummenWert wert={wert} fehlt={fehlt} gesamt={s.kredite} t={t} f={f} /> : vorzeichen(wert, f)}
        </span>
      ) : (
        <SummenWert wert={wert} fehlt={fehlt} gesamt={s.kredite} t={t} f={f} />
      )}
    </td>
  );
  return (
    <tr className="font-semibold" data-summenzeile>
      <td colSpan={4}>{titel}</td>
      {zelle(s.vergleich, s.fehlt.vergleich)}
      {zelle(s.aktuell, s.fehlt.aktuell)}
      {zelle(s.veraenderung, s.fehlt.veraenderung, true)}
      {zelle(s.bankZins, s.fehlt.bankZins)}
      {zelle(s.bankTilgung, s.fehlt.bankTilgung)}
      <td className={rechts}>{s.sondertilgung.isZero() ? "–" : f.betrag(s.sondertilgung)}</td>
      {zelle(s.planZins, s.fehlt.planZins)}
      {zelle(s.planTilgung, s.fehlt.planTilgung)}
      {zelle(s.abweichungZins, s.fehlt.abweichungZins, true)}
      {zelle(s.abweichungTilgung, s.fehlt.abweichungTilgung, true)}
      {zelle(s.abweichungRestschuld, s.fehlt.abweichungRestschuld, true)}
      <td colSpan={3} />
    </tr>
  );
}
