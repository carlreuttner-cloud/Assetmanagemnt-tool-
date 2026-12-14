import Link from "next/link";
import { ExportDaten } from "@/components/export-daten";
import { exportBeteiligte } from "@/lib/export/seiten/beteiligte";
import { exportKopf } from "@/lib/export/seiten/kopf";
import {
  Glossar,
  Hinweismarke,
  MitHerleitung,
  Unbekannt,
} from "@/components/herleitung";
import {
  Kachel,
  Kacheln,
  Karte,
  Leer,
  Reiter,
  Seitenkopf,
  Tabelle,
  rechts,
} from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { ansichtStichtag, pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import {
  beteiligte,
  bisherErhalten,
  exitWert,
  type BeteiligtenArt,
  type Beteiligung,
} from "@/lib/beteiligte";
import { ladeBeteiligungen } from "@/lib/daten/beteiligte";
import { formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";

const ARTEN: BeteiligtenArt[] = ["PERSON", "STIFTUNG", "UNTERNEHMEN", "OHNE_ZUORDNUNG"];

export default async function BeteiligteSeite({
  searchParams,
}: PageProps<"/beteiligte">) {
  const kontext = await pruefeZugriff("gesellschaften");
  const t = texte(kontext.mandant.sprache);
  const tb = t.beteiligte;
  const tw = t.waterfall;
  const f = formatierer(kontext.mandant);
  const sp = await searchParams;
  const art: BeteiligtenArt = ARTEN.includes(sp.art as BeteiligtenArt)
    ? (sp.art as BeteiligtenArt)
    : "PERSON";
  const stichtag = ansichtStichtag(kontext);
  const crm = darf(kontext.rechte, "investoren", "lesen");
  const { beteiligungen, ohneVertrag } = await ladeBeteiligungen(
    kontext,
    stichtag,
  );
  const alle = beteiligte(beteiligungen);
  const liste = alle.filter((b) => b.art === art);
  const einzeln = liste.flatMap((p) => p.beteiligungen.map((b) => ({ p, b })));

  const null0 = dezimal(0);
  const summeEinlagen = liste.reduce((s, p) => s.plus(p.einlagen), null0);
  const summeErhalten = liste.reduce((s, p) => s.plus(p.bisherErhalten), null0);
  const summeExit = liste.reduce((s, p) => s.plus(p.exitBekannt), null0);
  const exitFehlt = liste.reduce((n, p) => n + p.exitUnbekannt, 0);
  const exitAnzahl = liste.reduce((n, p) => n + p.beteiligungen.length, 0);
  const annahme = fuelle(tb.exitAnnahme, { datum: f.datum(stichtag) });

  const lueckenText = (b: Beteiligung) =>
    b.luecken.map((l) =>
      fuelle(tw.lueckenText[l.art], { bezug: l.bezug ?? "" }),
    );

  /** Erwarteter Exit-Wert einer Beteiligung mit Herleitung aus den Waterfall-Stufen. */
  const exitZelle = (b: Beteiligung) => {
    const w = exitWert(b.exit);
    const a = b.exit;
    return (
      <MitHerleitung
        ausrichtung="rechts"
        t={t}
        wert={
          w === null ? (
            <Unbekannt t={t} grund={tb.exitUnbekannt} />
          ) : (
            f.betragGanz(w)
          )
        }
        herleitung={{
          berechnung: tb.exitFormel,
          werte: a
            ? [
                [tb.rueckzahlung, f.betrag(a.rueckzahlung)],
                [tb.vorzugsrendite, f.betrag(a.vorzugsrendite)],
                [tb.gewinn, f.betrag(a.gewinn)],
                [tb.darlehen, f.betrag(a.darlehen)],
              ]
            : [],
          quelle: (
            <Link
              href={`/gesellschaften/${b.gesellschaft.id}/waterfall`}
              className="text-sky-700 underline"
            >
              {tb.waterfall}
            </Link>
          ),
          stichtag: f.datum(stichtag),
          hinweis: annahme,
          fehlt: w === null ? lueckenText(b) : undefined,
        }}
      />
    );
  };

  const multipleZelle = (
    m: ReturnType<typeof dezimal> | null,
    grund: string,
  ) => (m === null ? <Unbekannt t={t} grund={grund} /> : `${f.faktor(m, 2)}×`);

  return (
    <div className="space-y-6">
      <ExportDaten
        modell={() =>
          exportBeteiligte(
          {
            art: fuelle(tb.reiter[art], { anzahl: liste.length }),
            liste,
            luecken: lueckenText,
            hinweise: [annahme, tb.nichtEnthalten, ...(ohneVertrag.length ? [fuelle(tb.ohneVertrag, { namen: ohneVertrag.join(", ") })] : [])],
          },
          exportKopf(kontext),
          t,
          f,
        )}
      />
      <Seitenkopf titel={tb.titel} beschreibung={tb.beschreibung} />

      <Reiter
        eintraege={ARTEN.map((a) => ({
          href: a === "PERSON" ? "/beteiligte" : `/beteiligte?art=${a}`,
          text: fuelle(tb.reiter[a], {
            anzahl: alle.filter((b) => b.art === a).length,
          }),
          aktiv: a === art,
        }))}
      />
      {art === "OHNE_ZUORDNUNG" && (
        <p className="text-sm text-amber-800">{tb.ohneZuordnungHinweis}</p>
      )}

      <Kacheln>
        <Kachel titel={tb.kachelAnzahl} wert={String(liste.length)} />
        <Kachel
          titel={tb.kachelEinlagen}
          wert={
            <MitHerleitung
              t={t}
              wert={f.betragGanz(summeEinlagen)}
              herleitung={{
                berechnung: tb.einlagenFormel,
                stichtag: f.datum(stichtag),
              }}
            />
          }
        />
        <Kachel
          titel={tb.kachelErhalten}
          wert={
            <MitHerleitung
              t={t}
              wert={f.betragGanz(summeErhalten)}
              herleitung={{
                berechnung: tb.erhaltenFormel,
                stichtag: f.datum(stichtag),
              }}
            />
          }
        />
        <Kachel
          titel={tb.kachelExit}
          wert={
            exitAnzahl === 0 || exitFehlt === exitAnzahl ? (
              <Unbekannt t={t} grund={tb.exitUnbekannt} />
            ) : (
              <>
                <MitHerleitung
                  t={t}
                  wert={f.betragGanz(summeExit)}
                  herleitung={{
                    berechnung: tb.exitSummeFormel,
                    stichtag: f.datum(stichtag),
                    hinweis: annahme,
                    fehlt: exitFehlt
                      ? [fuelle(tb.exitTeilweise, { anzahl: exitFehlt })]
                      : undefined,
                  }}
                />
                {exitFehlt > 0 && (
                  <Hinweismarke>{t.allgemein.unvollstaendig}</Hinweismarke>
                )}
              </>
            )
          }
          unter={tb.kachelExitUnter}
        />
      </Kacheln>

      <Karte titel={tb.uebersicht}>
        {liste.length === 0 ? (
          <Leer>{tb.keine}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{tb.name}</th>
                <th>{tb.beteiligungen}</th>
                <th className={rechts}>{tb.einlagen}</th>
                <th className={rechts}>{tb.erhalten}</th>
                <th className={rechts}>{tb.exit}</th>
                <th className={rechts}>{tb.multiple}</th>
              </tr>
            </thead>
            <tbody>
              {liste.map((p) => (
                <tr key={p.schluessel} className="align-top hover:bg-slate-50">
                  <td>
                    {p.investorId && crm ? (
                      <Link
                        href={`/investoren/${p.investorId}`}
                        className="font-medium hover:underline"
                        title={tb.crm}
                      >
                        {p.name}
                      </Link>
                    ) : (
                      <span className="font-medium">{p.name}</span>
                    )}
                    {p.ohneDatum > 0 && (
                      <div className="text-xs text-amber-700">
                        {fuelle(tb.ohneDatum, { anzahl: p.ohneDatum })}
                      </div>
                    )}
                  </td>
                  <td data-sortwert={p.beteiligungen.length}>
                    <ul className="space-y-0.5 text-sm">
                      {p.beteiligungen.map((b) => (
                        <li key={b.gesellschafterId}>
                          <Link
                            href={`/gesellschaften/${b.gesellschaft.id}`}
                            className="hover:underline"
                          >
                            {b.gesellschaft.name}
                          </Link>
                          <span className="text-slate-500">
                            {" "}
                            ·{" "}
                            {b.beteiligungProzent === null ? (
                              <Unbekannt t={t} grund={tb.beteiligungFehlt} />
                            ) : (
                              f.prozent(b.beteiligungProzent, 2)
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </td>
                  <td className={rechts}>{f.betragGanz(p.einlagen)}</td>
                  <td className={rechts}>{f.betragGanz(p.bisherErhalten)}</td>
                  <td
                    className={rechts}
                    data-sortwert={
                      p.exitUnbekannt === p.beteiligungen.length
                        ? undefined
                        : p.exitBekannt.toFixed(2)
                    }
                  >
                    {p.exitUnbekannt === p.beteiligungen.length ? (
                      <Unbekannt t={t} grund={tb.exitUnbekannt} />
                    ) : (
                      <MitHerleitung
                        ausrichtung="rechts"
                        t={t}
                        wert={f.betragGanz(p.exitBekannt)}
                        herleitung={{
                          berechnung: tb.exitSummeFormel,
                          werte: p.beteiligungen.map(
                            (b) =>
                              [
                                b.gesellschaft.name,
                                exitWert(b.exit) === null
                                  ? t.allgemein.unbekannt
                                  : f.betrag(exitWert(b.exit)),
                              ] as [string, string],
                          ),
                          stichtag: f.datum(stichtag),
                          hinweis: annahme,
                          fehlt: p.exitUnbekannt
                            ? [
                                fuelle(tb.exitTeilweise, {
                                  anzahl: p.exitUnbekannt,
                                }),
                              ]
                            : undefined,
                        }}
                      />
                    )}
                    {p.exitUnbekannt > 0 &&
                      p.exitUnbekannt < p.beteiligungen.length && (
                        <Hinweismarke>
                          {t.allgemein.unvollstaendig}
                        </Hinweismarke>
                      )}
                  </td>
                  <td className={rechts} data-sortwert={p.multiple?.toFixed(4)}>
                    {p.multiple === null ? (
                      <Unbekannt t={t} grund={tb.multipleFehlt} />
                    ) : (
                      <MitHerleitung
                        ausrichtung="rechts"
                        t={t}
                        wert={`${f.faktor(p.multiple, 2)}×`}
                        herleitung={{
                          berechnung: tb.multipleFormel,
                          werte: [
                            [tb.exit, f.betrag(p.exitBekannt)],
                            [tb.erhalten, f.betrag(p.bisherErhalten)],
                            [tb.einlagen, f.betrag(p.einlagen)],
                          ],
                          hinweis: annahme,
                        }}
                      />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </Tabelle>
        )}
      </Karte>

      {einzeln.length > 0 && (
        <Karte titel={tb.einzeln}>
          <Tabelle>
            <thead>
              <tr>
                <th>{tb.name}</th>
                <th>{tb.gesellschaft}</th>
                <th className={rechts}>{tb.beteiligung}</th>
                <th className={rechts}>{tb.einlagen}</th>
                <th className={rechts}>{tb.erhalten}</th>
                <th className={rechts}>{tb.exit}</th>
                <th className={rechts}>{tb.multiple}</th>
                <th>{tb.luecken}</th>
              </tr>
            </thead>
            <tbody>
              {einzeln.map(({ p, b }) => {
                const luecken = lueckenText(b);
                return (
                  <tr
                    key={b.gesellschafterId}
                    className="align-top hover:bg-slate-50"
                  >
                    <td>
                      {p.name}
                      {b.investor && b.name !== b.investor.name && (
                        <div className="text-xs text-slate-500">{b.name}</div>
                      )}
                    </td>
                    <td>
                      <Link
                        href={`/gesellschaften/${b.gesellschaft.id}/gesellschafter`}
                        className="hover:underline"
                      >
                        {b.gesellschaft.name}
                      </Link>
                    </td>
                    <td
                      className={rechts}
                      data-sortwert={b.beteiligungProzent?.toFixed(6)}
                    >
                      {b.beteiligungProzent === null ? (
                        <Unbekannt t={t} grund={tb.beteiligungFehlt} />
                      ) : (
                        <MitHerleitung
                          ausrichtung="rechts"
                          t={t}
                          wert={f.prozent(b.beteiligungProzent, 2)}
                          herleitung={{ quelle: tb.beteiligungQuelle }}
                        />
                      )}
                    </td>
                    <td className={rechts}>{f.betragGanz(b.konto.einlagen)}</td>
                    <td className={rechts}>
                      {f.betragGanz(bisherErhalten(b.konto))}
                    </td>
                    <td
                      className={rechts}
                      data-sortwert={exitWert(b.exit)?.toFixed(2)}
                    >
                      {exitZelle(b)}
                    </td>
                    <td
                      className={rechts}
                      data-sortwert={b.exit?.multiple?.toFixed(4)}
                    >
                      {multipleZelle(
                        b.exit?.multiple ?? null,
                        tb.multipleFehlt,
                      )}
                    </td>
                    <td className="text-xs">
                      {luecken.length === 0 ? (
                        <span className="text-emerald-700">
                          {tb.keineLuecken}
                        </span>
                      ) : (
                        <ul className="space-y-0.5 text-amber-800">
                          {luecken.map((l) => (
                            <li key={l}>{l}</li>
                          ))}
                        </ul>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Tabelle>
          <p className="mt-3 text-xs text-slate-500">{annahme}</p>
          <p className="mt-1 text-xs text-slate-500">{tb.nichtEnthalten}</p>
          {ohneVertrag.length > 0 && (
            <p className="mt-1 text-xs text-amber-800">
              {fuelle(tb.ohneVertrag, { namen: ohneVertrag.join(", ") })}
            </p>
          )}
        </Karte>
      )}

      <Glossar
        begriffe={[
          "Waterfall",
          "Vorzugsrendite",
          "Multiple",
          "Gesellschafterdarlehen",
        ]}
        t={t}
      />
    </div>
  );
}
