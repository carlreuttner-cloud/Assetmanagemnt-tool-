import Link from "next/link";
import { ExportDaten } from "@/components/export-daten";
import { exportKopf } from "@/lib/export/seiten/kopf";
import { exportQuartalszahlungen } from "@/lib/export/seiten/quartalszahlungen";
import type { ReactNode } from "react";
import { AuswahlFilter, FilterZeile } from "@/components/auswahl-filter";
import { Saeulen } from "@/components/diagramme";
import { Begriff, Glossar, Hinweismarke, MitHerleitung, Unbekannt, type HerleitungDaten } from "@/components/herleitung";
import { Kachel, Kacheln, Karte, Leer, Marke, Seitenkopf, Tabelle, rechts, type Ton } from "@/components/ui";
import { fuelle, texte, type Texte } from "@/i18n";
import { ansichtStichtag, pruefeZugriff } from "@/lib/auth/kontext";
import { formatMonat } from "@/lib/datum";
import { ladeRechengrundlage } from "@/lib/daten/portfolio";
import { ZAHLUNG_FARBE } from "@/lib/farben";
import { auswahlOptionen, einParam, filterHref } from "@/lib/filter";
import { formatierer, type Formatierer } from "@/lib/format";
import type { Decimal } from "@/lib/geld";
import {
  quartalAusSchluessel,
  quartalImJahr,
  quartalJahr,
  quartalSchluessel,
  quartalsende,
  quartalsZahlungen,
  quartalVonDatum,
  standardZeitraum,
  summiereQuartal,
  type QuartalKredit,
  type QuartalNr,
  type QuartalSumme,
  type ZahlungsArt,
} from "@/lib/quartalszahlungen";

const PFAD = "/quartalszahlungen";
const ART_TON: Record<ZahlungsArt, Ton> = { ist: "gut", plan: "neutral", gemischt: "warnung" };

export default async function QuartalszahlungenSeite({ searchParams }: PageProps<"/quartalszahlungen">) {
  const kontext = await pruefeZugriff("gesellschaften");
  const t = texte(kontext.mandant.sprache);
  const tq = t.quartalszahlungen;
  const f = formatierer(kontext.mandant);
  const sp = await searchParams;
  const filter = { g: einParam(sp.g), k: einParam(sp.k), j: einParam(sp.j), q: einParam(sp.q) };
  const stichtag = ansichtStichtag(kontext);
  const jetzt = quartalVonDatum(stichtag);

  // Sichtbarer Ausschnitt (Rechte und Portfolio-Auswahl) wie auf den übrigen Finanzierungsseiten.
  const basis = await ladeRechengrundlage(kontext, { bereich: true });
  const angaben = await kontext.db.kredit.findMany({
    where: { id: { in: basis.kredite.map((k) => k.id) } },
    select: { id: true, bank: true, gesellschaft: { select: { id: true, name: true } } },
  });
  const angabe = new Map(angaben.map((a) => [a.id, a]));
  const gesellschaften = [...new Map(angaben.map((a) => [a.gesellschaft.id, a.gesellschaft])).values()].sort((a, b) => a.name.localeCompare(b.name, "de"));
  const inGesellschaft = basis.kredite.filter((k) => !filter.g || k.gesellschaftId === filter.g);
  const kredite = inGesellschaft.filter((k) => !filter.k || k.id === filter.k);

  // Zeitraum: Standard (4 zurück, 4 voraus) oder ein Kalenderjahr
  const jahr = filter.j && /^\d{4}$/.test(filter.j) ? Number(filter.j) : null;
  const { von, bis } = jahr ? { von: jahr * 4, bis: jahr * 4 + 3 } : standardZeitraum(stichtag);
  const quartale = Array.from({ length: bis - von + 1 }, (_, i) => von + i);
  const gewaehlt = (() => {
    const q = quartalAusSchluessel(filter.q);
    if (q !== null && q >= von && q <= bis) return q;
    return jetzt >= von && jetzt <= bis ? jetzt : von;
  })();

  // Berechnung; Kredite ohne jede Zahlung oder Lücke im Zeitraum (z. B. längst abgelöst) entfallen.
  const alle = kredite
    .map((k) => ({ k, zeilen: quartalsZahlungen(k, basis.referenzwerte, stichtag, von, bis) }))
    .filter(({ zeilen }) => zeilen.some((z) => z.unvollstaendig || z.monate.some((m) => !m.zins.isZero() || !m.tilgung.isZero() || !m.sondertilgung.isZero() || !m.schlusszahlung.isZero())));
  const zeilen = alle.flatMap((a) => a.zeilen);
  const summen = quartale.map((q) => summiereQuartal(q, zeilen));
  const summeVon = (q: QuartalNr) => summen.find((s) => s.quartal === q);
  const mitLuecken = alle.filter((a) => a.zeilen.some((z) => z.unvollstaendig)).length;

  const name = (q: QuartalNr) => fuelle(tq.quartalName, { q: quartalImJahr(q), jahr: quartalJahr(q) });
  const href = (schluessel: string, wert: string | undefined, zuruecksetzen: string[] = []) =>
    filterHref(PFAD, { ...filter, ...Object.fromEntries(zuruecksetzen.map((x) => [x, undefined])) }, schluessel, wert);
  const einzeln = filter.k ? alle.find((a) => a.k.id === filter.k) : undefined;
  const kredit = einzeln?.k;

  const jahre = Array.from({ length: 5 }, (_, i) => quartalJahr(jetzt) - 2 + i);
  const letztes = jetzt - 1;

  return (
    <div className="max-w-7xl space-y-6">
      {alle.length > 0 && (
        <ExportDaten
          modell={() =>
          exportQuartalszahlungen(
            {
              quartale: summen.map((s) => ({
                name: name(s.quartal),
                ende: quartalsende(s.quartal),
                summe: s,
                kredite: alle.map(({ k, zeilen: z }) => ({ kredit: k.bezeichnung, gesellschaft: angabe.get(k.id)?.gesellschaft.name ?? "", bank: angabe.get(k.id)?.bank ?? null, z: z.find((x) => x.quartal === s.quartal)! })),
              })),
              kacheln: [
                { q: jetzt, titel: tq.kacheln.laufend },
                { q: jetzt + 1, titel: tq.kacheln.naechstes },
                { q: letztes, titel: tq.kacheln.letztes },
              ].map(({ q, titel }) => ({ titel: fuelle(titel, { quartal: name(q) }), quartal: summeVon(q) ? name(q) : null })),
              mitLuecken,
              filter: [
                filter.g ? (gesellschaften.find((g) => g.id === filter.g)?.name ?? "") : "",
                kredit ? kredit.bezeichnung : "",
                jahr ? fuelle(tq.jahr, { jahr }) : tq.standard,
              ],
            },
            exportKopf(kontext),
            t,
            f,
          )}
        />
      )}
      <Seitenkopf titel={t.navigation.quartalszahlungen} beschreibung={t.seiten.quartalszahlungen} />
      <FilterZeile>
        {gesellschaften.length > 1 && (
          <AuswahlFilter name="g" label={t.listen.gesellschaft} optionen={auswahlOptionen(PFAD, filter, "g", t.listen.alleGesellschaften, gesellschaften, ["k"])} />
        )}
        <AuswahlFilter
          name="k"
          label={tq.kredit}
          optionen={auswahlOptionen(
            PFAD,
            filter,
            "k",
            tq.alleKredite,
            inGesellschaft.map((k) => {
              const a = angabe.get(k.id);
              return { id: k.id, name: `${k.bezeichnung}${a?.bank ? ` · ${a.bank}` : ""}`, gruppe: filter.g ? undefined : a?.gesellschaft.name };
            }),
          )}
        />
        <AuswahlFilter
          name="j"
          label={tq.zeitraum}
          optionen={[
            { href: href("j", undefined, ["q"]), text: tq.standard, aktiv: !jahr },
            ...jahre.map((x) => ({ href: href("j", String(x), ["q"]), text: fuelle(tq.jahr, { jahr: x }), aktiv: jahr === x })),
          ]}
        />
      </FilterZeile>
      <p className="text-sm text-slate-600">{tq.hinweis}</p>

      {alle.length === 0 ? (
        <Leer>{tq.keine}</Leer>
      ) : (
        <>
          <Kacheln>
            {[
              { q: jetzt, titel: tq.kacheln.laufend },
              { q: jetzt + 1, titel: tq.kacheln.naechstes },
              { q: letztes, titel: tq.kacheln.letztes },
            ].map(({ q, titel }) => {
              const s = summeVon(q);
              return (
                <Kachel
                  key={q}
                  titel={fuelle(titel, { quartal: name(q) })}
                  wert={s ? <SummenWert s={s} t={t} f={f} stichtag={stichtag} /> : <span className="text-slate-500">–</span>}
                  unter={s ? `${tq.arten[s.art]} · ${tq.quartalsende} ${f.datum(quartalsende(q))}` : undefined}
                  ton={s && s.unvollstaendig > 0 ? "warnung" : undefined}
                />
              );
            })}
            <Kachel titel={tq.kacheln.luecken} wert={mitLuecken} unter={tq.kacheln.lueckenUnter} ton={mitLuecken > 0 ? "warnung" : undefined} />
          </Kacheln>

          <Karte titel={kredit ? fuelle(tq.jeQuartalKredit, { kredit: kredit.bezeichnung }) : tq.jeQuartal}>
            <Tabelle>
              <thead>
                <tr>
                  <th>{tq.quartalsende}</th>
                  <th>{tq.art}</th>
                  <th className={rechts}>{tq.zins}</th>
                  <th className={rechts}>{tq.tilgung}</th>
                  <th className={rechts}>
                    <Begriff k="Kapitaldienst" t={t}>{tq.summe}</Begriff>
                  </th>
                  <th className={rechts}>
                    <Begriff k="Sondertilgung" t={t}>{tq.sondertilgung}</Begriff>
                  </th>
                  <th className={rechts}>
                    <Begriff k="Schlusszahlung" t={t}>{tq.schlusszahlung}</Begriff>
                  </th>
                </tr>
              </thead>
              <tbody>
                {summen.map((s) => (
                  <tr key={s.quartal} className={s.quartal === gewaehlt ? "bg-teal-50/60" : undefined}>
                    <td className="whitespace-nowrap" data-sortwert={quartalsende(s.quartal)}>
                      <Link href={href("q", quartalSchluessel(s.quartal))} className="font-medium hover:underline">
                        {f.datum(quartalsende(s.quartal))}
                      </Link>
                      <div className="text-xs text-slate-500">{name(s.quartal)}</div>
                    </td>
                    <td>
                      <Marke ton={ART_TON[s.art]}>{tq.arten[s.art]}</Marke>
                    </td>
                    <BetragZelle wert={s.zins} t={t} f={f} />
                    <BetragZelle wert={s.tilgung} t={t} f={f} />
                    <td className={rechts} data-sortwert={s.summe?.toFixed(2) ?? ""}>
                      {einzeln && kredit ? (
                        <KreditWert
                          zeile={einzeln.zeilen.find((z) => z.quartal === s.quartal)!}
                          kreditId={kredit.id}
                          zinsbindungBis={kredit.zinsArt === "FEST" ? kredit.zinsbindungBis : null}
                          t={t}
                          f={f}
                          stichtag={stichtag}
                        />
                      ) : (
                        <SummenWert s={s} t={t} f={f} stichtag={stichtag} />
                      )}
                    </td>
                    <NebenZelle wert={s.sondertilgung} f={f} />
                    <NebenZelle wert={s.schlusszahlung} f={f} />
                  </tr>
                ))}
              </tbody>
            </Tabelle>
          </Karte>

          <Karte titel={tq.diagramm}>
            <Saeulen
              saeulen={summen.map((s) => ({ name: name(s.quartal), titel: `${name(s.quartal)} · ${tq.arten[s.art]}`, wert: s.summe, farbe: s.art === "plan" ? ZAHLUNG_FARBE.plan : ZAHLUNG_FARBE.ist }))}
              format={(w) => f.betragGanz(w)}
              formatKurz={(w) => f.betragKurz(w)}
              unbekannt={t.allgemein.unbekannt}
            />
            <p className="mt-2 text-xs text-slate-500">{tq.diagrammHinweis}</p>
          </Karte>

          {!kredit && (
            <>
              <FilterZeile>
                <AuswahlFilter
                  name="q"
                  label={tq.quartalWaehlen}
                  optionen={quartale.map((q) => ({ href: href("q", quartalSchluessel(q)), text: `${name(q)} · ${tq.arten[summeVon(q)!.art]}`, aktiv: q === gewaehlt }))}
                />
              </FilterZeile>
              <JeGesellschaft
                quartal={gewaehlt}
                gesellschaften={gesellschaften.filter((g) => !filter.g || g.id === filter.g)}
                zeilen={alle.map((a) => ({ gesellschaftId: a.k.gesellschaftId, zeile: a.zeilen.find((z) => z.quartal === gewaehlt)! }))}
                titel={fuelle(tq.jeGesellschaft, { quartal: name(gewaehlt) })}
                t={t}
                f={f}
                stichtag={stichtag}
                href={(id) => href("g", id, ["k"])}
              />
              <Karte titel={fuelle(tq.jeKredit, { quartal: name(gewaehlt) })}>
                <Tabelle>
                  <thead>
                    <tr>
                      <th>{tq.kredit}</th>
                      <th>{tq.gesellschaft}</th>
                      <th>{tq.art}</th>
                      <th className={rechts}>{tq.zins}</th>
                      <th className={rechts}>{tq.tilgung}</th>
                      <th className={rechts}>{tq.summe}</th>
                      <th className={rechts}>{tq.sondertilgung}</th>
                      <th className={rechts}>{tq.schlusszahlung}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {alle.map(({ k, zeilen: z }) => {
                      const zeile = z.find((x) => x.quartal === gewaehlt)!;
                      const a = angabe.get(k.id);
                      return (
                        <tr key={k.id}>
                          <td>
                            <Link href={href("k", k.id)} className="font-medium hover:underline">
                              {k.bezeichnung}
                            </Link>
                            {a?.bank && <div className="text-xs text-slate-500">{a.bank}</div>}
                          </td>
                          <td>{a?.gesellschaft.name}</td>
                          <td>
                            <Marke ton={ART_TON[zeile.art]}>{tq.arten[zeile.art]}</Marke>
                          </td>
                          <BetragZelle wert={zeile.zins} t={t} f={f} />
                          <BetragZelle wert={zeile.tilgung} t={t} f={f} />
                          <td className={rechts} data-sortwert={zeile.summe?.toFixed(2) ?? ""}>
                            <KreditWert zeile={zeile} kreditId={k.id} zinsbindungBis={k.zinsArt === "FEST" ? k.zinsbindungBis : null} t={t} f={f} stichtag={stichtag} />
                          </td>
                          <NebenZelle wert={zeile.sondertilgung} f={f} />
                          <NebenZelle wert={zeile.schlusszahlung} f={f} />
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <SummenZeile s={summeVon(gewaehlt)!} t={t} f={f} stichtag={stichtag} spalten={3} />
                  </tfoot>
                </Tabelle>
              </Karte>
            </>
          )}

          {kredit && (
            <p className="text-xs">
              <Link href={`/gesellschaften/kredite/${kredit.id}#buchungen`} className="text-sky-700 underline">
                {t.listen.zumKredit}
              </Link>
            </p>
          )}

          <Glossar begriffe={["IstZahlung", "PlanZahlung", "Kapitaldienst", "Sondertilgung", "Schlusszahlung"]} t={t} />
        </>
      )}
    </div>
  );
}

function BetragZelle({ wert, t, f }: { wert: Decimal | null; t: Texte; f: Formatierer }) {
  return (
    <td className={rechts} data-sortwert={wert?.toFixed(2) ?? ""}>
      {wert === null ? <Unbekannt t={t} /> : f.betrag(wert)}
    </td>
  );
}

/** Sondertilgung bzw. Schlusszahlung: „–“, wenn keine (echte 0, keine Lücke). */
function NebenZelle({ wert, f }: { wert: Decimal; f: Formatierer }) {
  return (
    <td className={rechts} data-sortwert={wert.toFixed(2)}>
      {wert.isZero() ? <span className="text-slate-500">–</span> : f.betrag(wert)}
    </td>
  );
}

/** Summe mehrerer Kredite mit Herleitung und Kennzeichnung „unvollständig“. */
function SummenWert({ s, t, f, stichtag }: { s: QuartalSumme; t: Texte; f: Formatierer; stichtag: string }) {
  const tq = t.quartalszahlungen;
  const herleitung: HerleitungDaten = {
    berechnung: tq.herleitung.formelSumme,
    werte: [
      [tq.zins, f.betrag(s.zins)],
      [tq.tilgung, f.betrag(s.tilgung)],
      [tq.kredite, String(s.kredite)],
    ],
    quelle: `${tq.herleitung.quelleIst}; ${tq.herleitung.quelleTilgungsplan}; ${tq.herleitung.quelleBerechnet}`,
    stichtag: fuelle(tq.herleitung.stichtag, { heute: f.datum(stichtag) }),
    fehlt: s.unvollstaendig > 0 ? [fuelle(tq.unvollstaendigKredite, { anzahl: s.unvollstaendig, gesamt: s.kredite })] : undefined,
  };
  const wert: ReactNode = s.summe === null ? <Unbekannt t={t} /> : f.betrag(s.summe);
  return (
    <MitHerleitung
      wert={
        <>
          {wert}
          {s.unvollstaendig > 0 && <Hinweismarke>{tq.unvollstaendig}</Hinweismarke>}
        </>
      }
      herleitung={herleitung}
      t={t}
      ausrichtung="rechts"
    />
  );
}

/** Zinsen + Tilgung eines Kredits im Quartal mit Monaten, Quellen, Lücken und Annahmen. */
function KreditWert({
  zeile,
  kreditId,
  zinsbindungBis,
  t,
  f,
  stichtag,
}: {
  zeile: QuartalKredit;
  kreditId: string;
  zinsbindungBis: string | null;
  t: Texte;
  f: Formatierer;
  stichtag: string;
}) {
  const tq = t.quartalszahlungen;
  const th = tq.herleitung;
  const quellen = new Set<string>();
  for (const m of zeile.monate) quellen.add(m.art === "ist" ? th.quelleIst : m.quelle === "tilgungsplan" ? th.quelleTilgungsplan : th.quelleBerechnet);
  const annahme = zeile.monate.some((m) => m.nachZinsbindung);
  const fehlt = [
    ...zeile.fehlendeIst.map((m) => fuelle(th.fehltIst, { monat: formatMonat(m, f.sprache) })),
    ...zeile.fehlendePlan.map((m) => fuelle(th.fehltPlan, { monat: formatMonat(m, f.sprache), grund: zeile.planLuecke ? th.gruende[zeile.planLuecke] : "" })),
  ];
  const nachtragen = [
    ...(zeile.fehlendeIst.length > 0 ? [{ href: `/gesellschaften/kredite/${kreditId}#buchungen`, text: th.nachtragen }] : []),
    ...(zeile.fehlendePlan.length > 0 ? [{ href: `/gesellschaften/kredite/${kreditId}#salden`, text: th.nachtragenSaldo }] : []),
  ];
  const herleitung: HerleitungDaten = {
    berechnung: th.formelKredit,
    werte: zeile.monate.map((m): [ReactNode, ReactNode] => [
      fuelle(th.monat, { monat: formatMonat(m.monat, f.sprache), art: tq.arten[m.art] }),
      fuelle(th.monatWert, { zins: f.betrag(m.zins), tilgung: f.betrag(m.tilgung) }),
    ]),
    quelle: [...quellen].join("; ") || undefined,
    stichtag: fuelle(th.stichtag, { heute: f.datum(stichtag) }),
    fehlt: fehlt.length > 0 ? fehlt : undefined,
    hinweis: annahme && zinsbindungBis ? fuelle(th.nachZinsbindung, { datum: f.datum(zinsbindungBis) }) : undefined,
    nachtragen: nachtragen.length > 0 ? nachtragen : undefined,
  };
  return (
    <MitHerleitung
      wert={
        <>
          {zeile.summe === null ? <Unbekannt t={t} /> : f.betrag(zeile.summe)}
          {zeile.unvollstaendig && zeile.summe !== null && <Hinweismarke>{tq.unvollstaendig}</Hinweismarke>}
          {annahme && <Hinweismarke>{tq.annahme}</Hinweismarke>}
        </>
      }
      herleitung={herleitung}
      t={t}
      ausrichtung="rechts"
    />
  );
}

function SummenZeile({ s, t, f, stichtag, spalten, titel }: { s: QuartalSumme; t: Texte; f: Formatierer; stichtag: string; spalten: number; titel?: string }) {
  const tq = t.quartalszahlungen;
  return (
    <tr className="font-semibold">
      <td colSpan={spalten}>{titel ?? tq.summePortfolio}</td>
      <td className={rechts}>{s.zins === null ? <Unbekannt t={t} /> : f.betrag(s.zins)}</td>
      <td className={rechts}>{s.tilgung === null ? <Unbekannt t={t} /> : f.betrag(s.tilgung)}</td>
      <td className={rechts}>
        <SummenWert s={s} t={t} f={f} stichtag={stichtag} />
      </td>
      <td className={rechts}>{s.sondertilgung.isZero() ? "–" : f.betrag(s.sondertilgung)}</td>
      <td className={rechts}>{s.schlusszahlung.isZero() ? "–" : f.betrag(s.schlusszahlung)}</td>
    </tr>
  );
}

function JeGesellschaft({
  quartal,
  gesellschaften,
  zeilen,
  titel,
  t,
  f,
  stichtag,
  href,
}: {
  quartal: QuartalNr;
  gesellschaften: Array<{ id: string; name: string }>;
  zeilen: Array<{ gesellschaftId: string; zeile: QuartalKredit }>;
  titel: string;
  t: Texte;
  f: Formatierer;
  stichtag: string;
  href: (id: string) => string;
}) {
  const tq = t.quartalszahlungen;
  const jeG = gesellschaften
    .map((g) => ({ g, s: summiereQuartal(quartal, zeilen.filter((z) => z.gesellschaftId === g.id).map((z) => z.zeile)) }))
    .filter((x) => x.s.kredite > 0);
  if (jeG.length < 2) return null;
  return (
    <Karte titel={titel}>
      <Tabelle>
        <thead>
          <tr>
            <th>{tq.gesellschaft}</th>
            <th className={rechts}>{tq.kredite}</th>
            <th>{tq.art}</th>
            <th className={rechts}>{tq.zins}</th>
            <th className={rechts}>{tq.tilgung}</th>
            <th className={rechts}>{tq.summe}</th>
            <th className={rechts}>{tq.sondertilgung}</th>
            <th className={rechts}>{tq.schlusszahlung}</th>
          </tr>
        </thead>
        <tbody>
          {jeG.map(({ g, s }) => (
            <tr key={g.id}>
              <td>
                <Link href={href(g.id)} className="font-medium hover:underline">
                  {g.name}
                </Link>
              </td>
              <td className={rechts}>{s.kredite}</td>
              <td>
                <Marke ton={ART_TON[s.art]}>{tq.arten[s.art]}</Marke>
              </td>
              <BetragZelle wert={s.zins} t={t} f={f} />
              <BetragZelle wert={s.tilgung} t={t} f={f} />
              <td className={rechts} data-sortwert={s.summe?.toFixed(2) ?? ""}>
                <SummenWert s={s} t={t} f={f} stichtag={stichtag} />
              </td>
              <NebenZelle wert={s.sondertilgung} f={f} />
              <NebenZelle wert={s.schlusszahlung} f={f} />
            </tr>
          ))}
        </tbody>
        <tfoot>
          <SummenZeile s={summiereQuartal(quartal, zeilen.map((z) => z.zeile))} t={t} f={f} stichtag={stichtag} spalten={3} />
        </tfoot>
      </Tabelle>
    </Karte>
  );
}
