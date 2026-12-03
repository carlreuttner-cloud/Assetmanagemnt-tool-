import Link from "next/link";
import { notFound } from "next/navigation";
import { Jahressaeulen } from "@/components/diagramme";
import { Formular } from "@/components/formular";
import { Begriff, Glossar, MitHerleitung, Unbekannt } from "@/components/herleitung";
import { Auswahl, Feld, Felder, Karte, Leer, Marke, Seitenkopf, Tabelle, rechts } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { heute, istIsoDatum, type IsoDatum } from "@/lib/datum";
import { ladeGebuehrenGrundlage } from "@/lib/daten/gebuehren";
import { formatierer } from "@/lib/format";
import { latenterPromote, navJeAnteil, rechneGebuehren, summeGebuehren } from "@/lib/gebuehren";
import { dezimal } from "@/lib/geld";
import { gebuehrenregelLoeschen, gebuehrenregelSpeichern } from "./aktionen";

const eingabeKlasse = "mt-1 block w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm";

export default async function GebuehrenSeite({ params, searchParams }: PageProps<"/gesellschaften/[id]/gebuehren">) {
  const { id } = await params;
  const sp = await searchParams;
  const kontext = await pruefeZugriff("gesellschaften");
  const t = texte(kontext.mandant.sprache);
  const tg = t.gebuehren;
  const f = formatierer(kontext.mandant);
  const schreiben = darf(kontext.rechte, "gesellschaften", "schreiben");
  const g = await ladeGebuehrenGrundlage(kontext, id);
  if (!g) notFound();

  const datumRoh = typeof sp.datum === "string" ? sp.datum : "";
  const stichtag: IsoDatum = istIsoDatum(datumRoh) ? datumRoh : heute();
  const jahrRoh = typeof sp.jahr === "string" ? Number(sp.jahr) : NaN;
  const jahr = Number.isInteger(jahrRoh) && jahrRoh >= 1990 && jahrRoh <= 2100 ? jahrRoh : Number(stichtag.slice(0, 4));

  const nav = g.navAm(stichtag);
  const promoteRegeln = g.regeln.filter((r) => r.art === "PROMOTE" && r.gueltigAb <= stichtag && (!r.gueltigBis || r.gueltigBis >= stichtag));
  const wf = promoteRegeln.length > 0 ? g.waterfallAm(stichtag) : null;
  const promotes = promoteRegeln.map((r) => ({ r, wert: latenterPromote(r.satzProzent, wf?.stufen.gewinn ?? null) }));
  const promoteSumme = promotes.some((p) => p.wert === null) ? null : promotes.reduce((s, p) => s.plus(p.wert!), dezimal(0));
  const navNachPromote = promoteSumme === null || nav.nav === null ? null : nav.nav.minus(promoteSumme);
  const anteile = navJeAnteil(nav.nav ?? dezimal(0), g.gesellschafter);
  const jahresenden = [4, 3, 2, 1, 0].map((n) => Number(stichtag.slice(0, 4)) - 1 - n).map((j) => ({ jahr: j, n: g.navAm(`${j}-12-31`) }));
  const laufend = g.regeln.filter((r) => r.art === "VERWALTUNG");
  const gebuehren = laufend.map((r) => {
    const p = rechneGebuehren(r, jahr, g.basisAm);
    return { r, perioden: p, summe: summeGebuehren(p) };
  });
  const gesamt = summeGebuehren(gebuehren.flatMap((x) => x.perioden));
  const satzText = (s: { toFixed(): string } | null) => (s === null ? t.allgemein.unbekannt : f.prozent(s, 3));
  const wertZelle = (w: ReturnType<typeof dezimal> | null) => (w === null ? <Unbekannt t={t} /> : f.betragGanz(w));

  return (
    <div className="space-y-6">
      <Seitenkopf titel={tg.titel} beschreibung={`${g.gesellschaft.name} · ${tg.beschreibung}`} zurueck={{ href: `/gesellschaften/${id}`, text: g.gesellschaft.name }} />

      <Karte>
        <form method="get" className="flex flex-wrap items-end gap-4">
          <label className="block text-sm">
            <span className="font-medium text-slate-700">{tg.stichtag}</span>
            <input type="date" name="datum" defaultValue={stichtag} className={eingabeKlasse} />
          </label>
          <label className="block text-sm">
            <span className="font-medium text-slate-700">{tg.jahr}</span>
            <input name="jahr" defaultValue={String(jahr)} inputMode="numeric" className={`${eingabeKlasse} w-28`} />
          </label>
          <button type="submit" className="rounded-md bg-knopf px-3 py-1.5 text-sm font-medium text-knopf-text hover:bg-knopf-hover">
            {tg.anzeigen}
          </button>
        </form>
      </Karte>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Karte titel={<Begriff k="NAV" t={t}>{fuelle(tg.navTitel, { datum: f.datum(stichtag) })}</Begriff>}>
          <div className="mb-4 flex flex-wrap items-baseline gap-3" data-nav={nav.nav?.toFixed(2) ?? "unbekannt"}>
            <span className="text-2xl font-semibold tabular-nums">
              <MitHerleitung
                wert={nav.nav === null ? <Unbekannt t={t} /> : f.betragGanz(nav.nav)}
                herleitung={{
                  berechnung: fuelle(tg.navHerleitung, {
                    immobilien: f.betragGanz(nav.immobilien),
                    guthaben: f.betragGanz(nav.guthaben),
                    liquide: f.betragGanz(nav.liquideMittel),
                    schulden: f.betragGanz(nav.schulden),
                    nav: f.betragGanz(nav.bekannt),
                  }),
                  stichtag: nav.stichtagVon ? fuelle(tg.navStichtage, { von: f.datum(nav.stichtagVon), bis: f.datum(nav.stichtagBis) }) : f.datum(stichtag),
                  fehlt: nav.luecken.map((l) => fuelle(tg.luecken[l.art], { bezug: l.bezug ?? "" })),
                  hinweis: tg.navHinweis,
                }}
                t={t}
              />
            </span>
            {!nav.vollstaendig && <Marke ton="warnung">{tg.unvollstaendig}</Marke>}
            {nav.nav === null && <span className="text-xs text-slate-500">{fuelle(tg.bekannteTeile, { wert: f.betragGanz(nav.bekannt) })}</span>}
          </div>
          {nav.luecken.length > 0 && (
            <ul className="mb-4 list-disc space-y-0.5 pl-5 text-xs text-amber-700">
              {nav.luecken.map((l, i) => (
                <li key={i}>{fuelle(tg.luecken[l.art], { bezug: l.bezug ?? "" })}</li>
              ))}
            </ul>
          )}
          <Tabelle>
            <thead>
              <tr>
                <th>{tg.position}</th>
                <th className={rechts}>{tg.wert}</th>
                <th>{tg.wertStichtag}</th>
                <th>{tg.quelle}</th>
              </tr>
            </thead>
            <tbody>
              {nav.positionen.map((p) => (
                <tr key={`${p.art}-${p.id}`}>
                  <td>
                    {p.art === "kredit" || p.art === "guthaben" ? (
                      <Link href={`/gesellschaften/kredite/${p.id}`} className="hover:underline">
                        {p.name}
                      </Link>
                    ) : p.art === "haus" ? (
                      <Link href={`/haeuser/${p.id}`} className="hover:underline">
                        {p.name}
                      </Link>
                    ) : (
                      p.name
                    )}
                    <div className="text-xs text-slate-500">{tg.arten[p.art]}</div>
                  </td>
                  <td className={`${rechts} ${p.wert?.isNegative() ? "text-red-700" : ""}`}>{wertZelle(p.wert)}</td>
                  <td className="text-xs">{p.stichtag ? f.datum(p.stichtag) : "–"}</td>
                  <td className="max-w-xs text-xs text-slate-500">{p.quelle ? (t.saldoQuellen[p.quelle as keyof typeof t.saldoQuellen] ?? p.quelle) : "–"}</td>
                </tr>
              ))}
              <tr className="font-semibold">
                <td>{tg.nav}</td>
                <td className={rechts}>{nav.nav === null ? <Unbekannt t={t} /> : f.betragGanz(nav.nav)}</td>
                <td colSpan={2} className="text-xs font-normal">
                  {!nav.vollstaendig && <Marke ton="warnung">{tg.unvollstaendig}</Marke>}
                </td>
              </tr>
            </tbody>
          </Tabelle>
          <p className="mt-2 text-xs text-slate-500">{tg.navHinweis}</p>
        </Karte>

        <div className="space-y-6">
          <Karte titel={tg.verlauf}>
            {jahresenden.every((j) => j.n.nav === null) && <Leer>{tg.verlaufLeer}</Leer>}
            <Jahressaeulen
              jahre={jahresenden.map((j) => ({
                jahr: j.jahr,
                wert: j.n.nav,
                entwurf: !j.n.vollstaendig,
                titel: `${tg.nav} 31.12.${j.jahr}: ${j.n.nav === null ? t.allgemein.unbekannt : f.betragGanz(j.n.nav)}${j.n.vollstaendig ? "" : ` (${tg.unvollstaendig})`}`,
              }))}
              format={(w) => f.betragGanz(w)}
              formatKurz={(w) => f.betragKurz(w)}
              legende={tg.verlaufLegende}
            />
          </Karte>

          <Karte titel={<Begriff k="Promote" t={t}>{tg.promoteTitel}</Begriff>}>
            {promotes.length === 0 ? (
              <Leer>{tg.promoteKeine}</Leer>
            ) : (
              <div className="space-y-3 text-sm">
                {promotes.map(({ r, wert }) => (
                  <div key={r.id} className="flex flex-wrap items-baseline justify-between gap-2" data-promote={wert?.toFixed(2) ?? "unbekannt"}>
                    <span>
                      {r.bezeichnung}
                      {r.empfaenger ? <span className="text-slate-500"> · {r.empfaenger}</span> : null}
                    </span>
                    <MitHerleitung
                      ausrichtung="rechts"
                      wert={wert === null ? <Unbekannt t={t} /> : f.betragGanz(wert)}
                      herleitung={{
                        berechnung:
                          wert === null || !wf?.stufen.gewinn
                            ? undefined
                            : fuelle(tg.promoteHerleitung, { gewinn: f.betragGanz(wf.stufen.gewinn), satz: satzText(r.satzProzent), promote: f.betragGanz(wert) }),
                        quelle: r.quelle,
                        stichtag: f.datum(stichtag),
                        fehlt: wert === null && wf ? [fuelle(tg.promoteLuecke, { luecken: wf.luecken.map((l) => fuelle(t.waterfall.lueckenText[l.art], { bezug: l.bezug ?? "" })).join(", ") || "–" })] : undefined,
                        hinweis: tg.promoteAnnahme,
                      }}
                      t={t}
                    />
                  </div>
                ))}
                <div className="flex justify-between border-t border-slate-100 pt-2 font-semibold">
                  <span>{tg.navNachPromote}</span>
                  <span>{navNachPromote === null ? <Unbekannt t={t} /> : f.betragGanz(navNachPromote)}</span>
                </div>
                <p className="text-xs text-slate-500">{tg.promoteAnnahme}</p>
              </div>
            )}
          </Karte>
        </div>
      </div>

      <Karte titel={tg.jeAnteilTitel}>
        {g.gesellschafter.length === 0 ? (
          <Leer>{tg.keineGesellschafter}</Leer>
        ) : (
          <>
            {anteile.unstimmig && <p className="mb-3 text-sm text-amber-700">{fuelle(tg.unstimmig, { summe: f.prozent(anteile.summeProzent, 2) })}</p>}
            <Tabelle>
              <thead>
                <tr>
                  <th>{tg.gesellschafter}</th>
                  <th className={rechts}>{tg.beteiligung}</th>
                  <th className={rechts}>{tg.navAnteil}</th>
                  {navNachPromote !== null && promotes.length > 0 && <th className={rechts}>{tg.navAnteilNachPromote}</th>}
                </tr>
              </thead>
              <tbody>
                {anteile.zeilen.map((z) => (
                  <tr key={z.id}>
                    <td>{z.name}</td>
                    <td className={rechts}>{z.beteiligungProzent === null ? <Unbekannt t={t} /> : f.prozent(z.beteiligungProzent, 2)}</td>
                    <td className={rechts}>
                      {z.nav === null || nav.nav === null ? (
                        <Unbekannt t={t} />
                      ) : (
                        <MitHerleitung
                          ausrichtung="rechts"
                          wert={f.betragGanz(z.nav)}
                          herleitung={{ berechnung: fuelle(tg.anteilHerleitung, { nav: f.betragGanz(nav.nav), prozent: f.prozent(z.beteiligungProzent!, 2) }), stichtag: f.datum(stichtag), hinweis: nav.vollstaendig ? undefined : tg.unvollstaendig }}
                          t={t}
                        />
                      )}
                    </td>
                    {navNachPromote !== null && promotes.length > 0 && (
                      <td className={rechts}>{z.beteiligungProzent === null ? <Unbekannt t={t} /> : f.betragGanz(navNachPromote.times(z.beteiligungProzent).dividedBy(100))}</td>
                    )}
                  </tr>
                ))}
              </tbody>
            </Tabelle>
            {nav.nav !== null && <p className="mt-2 text-xs text-slate-500">{fuelle(tg.jeProzent, { wert: f.betrag(anteile.jeProzent) })}</p>}
          </>
        )}
      </Karte>

      <Karte titel={<Begriff k="AMFee" t={t}>{fuelle(tg.gebuehrenTitel, { jahr })}</Begriff>}>
        {laufend.length === 0 ? (
          <Leer>{tg.keineRegeln}</Leer>
        ) : (
          <div className="space-y-6">
            {gebuehren.map(({ r, perioden, summe }) => (
              <div key={r.id} data-regel={r.bezeichnung}>
                <div className="mb-2 text-sm font-semibold">
                  {r.bezeichnung}{" "}
                  <span className="font-normal text-slate-500">
                    · {tg.bemessungen[r.bemessung]} · {r.bemessung === "FESTBETRAG" ? f.betrag(r.festbetragJahr) : satzText(r.satzProzent)} · {t.zahlweisen[r.abrechnung]}
                  </span>
                </div>
                {perioden.length === 0 ? (
                  <Leer>{tg.keinePerioden}</Leer>
                ) : (
                  <Tabelle>
                    <thead>
                      <tr>
                        <th>{tg.periode}</th>
                        <th className={rechts}>{tg.basis}</th>
                        <th className={rechts}>{tg.jahresgebuehr}</th>
                        <th className={rechts}>{tg.gebuehr}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {perioden.map((p) => (
                        <tr key={p.von}>
                          <td className="text-xs">{fuelle(tg.gueltig, { von: f.datum(p.von), bis: f.datum(p.bis) })}</td>
                          <td className={rechts}>
                            {r.bemessung === "FESTBETRAG" ? "–" : p.basis?.wert ? f.betragGanz(p.basis.wert) : <Unbekannt t={t} />}
                            {p.basis?.unvollstaendig && (
                              <div>
                                <Marke ton="warnung">{tg.unvollstaendig}</Marke>
                              </div>
                            )}
                          </td>
                          <td className={rechts}>{p.jahresgebuehr === null ? <Unbekannt t={t} /> : f.betrag(p.jahresgebuehr)}</td>
                          <td className={rechts}>
                            {p.gebuehr === null ? (
                              <MitHerleitung ausrichtung="rechts" wert={<Unbekannt t={t} />} herleitung={{ fehlt: p.luecke ? [tg.gebuehrLuecken[p.luecke]] : undefined, quelle: r.quelle }} t={t} />
                            ) : (
                              <MitHerleitung
                                ausrichtung="rechts"
                                wert={f.betrag(p.gebuehr)}
                                herleitung={{
                                  berechnung:
                                    r.bemessung === "FESTBETRAG"
                                      ? fuelle(tg.festHerleitung, { jahr: f.betrag(p.jahresgebuehr), anteil: f.prozent(p.anteil.times(100), 2), gebuehr: f.betrag(p.gebuehr) })
                                      : fuelle(tg.gebuehrHerleitung, {
                                          basis: f.betragGanz(p.basis?.wert),
                                          satz: satzText(r.satzProzent),
                                          jahr: f.betrag(p.jahresgebuehr),
                                          anteil: f.prozent(p.anteil.times(100), 2),
                                          gebuehr: f.betrag(p.gebuehr),
                                        }),
                                  quelle: r.quelle,
                                  stichtag: r.bemessung === "FESTBETRAG" ? undefined : fuelle(tg.basisHinweis, { datum: f.datum(p.basisStichtag) }),
                                  hinweis: p.unvollstaendig ? tg.basisUnvollstaendig : undefined,
                                }}
                                t={t}
                              />
                            )}
                          </td>
                        </tr>
                      ))}
                      <tr className="font-semibold">
                        <td colSpan={3}>{fuelle(tg.summe, { jahr })}</td>
                        <td className={rechts}>
                          {f.betrag(summe.summe)}
                          {!summe.vollstaendig && (
                            <div>
                              <Marke ton="warnung">{tg.unvollstaendig}</Marke>
                            </div>
                          )}
                        </td>
                      </tr>
                    </tbody>
                  </Tabelle>
                )}
              </div>
            ))}
            {gebuehren.length > 1 && (
              <div className="flex justify-between border-t border-slate-200 pt-3 text-sm font-semibold" data-gebuehren-summe={gesamt.summe.toFixed(2)}>
                <span>{fuelle(tg.summe, { jahr })}</span>
                <span>
                  {f.betrag(gesamt.summe)} {!gesamt.vollstaendig && <Marke ton="warnung">{tg.unvollstaendig}</Marke>}
                </span>
              </div>
            )}
          </div>
        )}
      </Karte>

      <Karte titel={tg.regelnTitel}>
        {g.regeln.length === 0 ? (
          <Leer>{tg.keineRegeln}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{tg.bezeichnung}</th>
                <th>{tg.art}</th>
                <th>{tg.bemessung}</th>
                <th className={rechts}>{tg.satzSpalte}</th>
                <th>{tg.gueltigAb}</th>
                <th>{tg.abrechnung}</th>
                <th>{tg.quelle}</th>
                {schreiben && <th />}
              </tr>
            </thead>
            <tbody>
              {g.regeln.map((r) => (
                <tr key={r.id}>
                  <td>
                    {r.bezeichnung}
                    {r.empfaenger && <div className="text-xs text-slate-500">{r.empfaenger}</div>}
                  </td>
                  <td>{tg.artenRegel[r.art]}</td>
                  <td>{tg.bemessungen[r.bemessung]}</td>
                  <td className={rechts}>{r.bemessung === "FESTBETRAG" ? f.betrag(r.festbetragJahr) : satzText(r.satzProzent)}</td>
                  <td className="text-xs">{fuelle(tg.gueltig, { von: f.datum(r.gueltigAb), bis: r.gueltigBis ? f.datum(r.gueltigBis) : tg.offen })}</td>
                  <td>{r.art === "PROMOTE" ? "–" : t.zahlweisen[r.abrechnung]}</td>
                  <td className="max-w-xs text-xs text-slate-500">{r.quelle}</td>
                  {schreiben && (
                    <td>
                      <Formular aktion={gebuehrenregelLoeschen.bind(null, id, r.id)} absenden={t.allgemein.loeschen} art="gefahr" bestaetigen={t.allgemein.loeschenBestaetigen} inline />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </Tabelle>
        )}
        {schreiben && (
          <details className="mt-4">
            <summary className="cursor-pointer text-sm font-medium text-slate-700">{tg.neu}</summary>
            <div className="mt-3">
              <Formular aktion={gebuehrenregelSpeichern.bind(null, id)} absenden={t.allgemein.speichern}>
                <Felder>
                  <Feld name="bezeichnung" label={tg.bezeichnung} pflicht platzhalter="Asset-Management-Fee" />
                  <Auswahl name="art" label={tg.art} pflicht wert="VERWALTUNG" optionen={(["VERWALTUNG", "PROMOTE"] as const).map((a) => ({ wert: a, text: tg.artenRegel[a] }))} />
                  <Auswahl
                    name="bemessung"
                    label={tg.bemessung}
                    wert="VERKEHRSWERT"
                    hinweis={tg.bemessungHinweis}
                    optionen={(["VERKEHRSWERT", "NAV", "EINGEZAHLTES_KAPITAL", "SOLLMIETE_JAHR", "FESTBETRAG"] as const).map((b) => ({ wert: b, text: tg.bemessungen[b] }))}
                  />
                  <Feld name="satzProzent" label={tg.satz} inputMode="decimal" platzhalter="0,5" />
                  <Feld name="festbetragJahr" label={tg.festbetrag} inputMode="decimal" />
                  <Auswahl name="abrechnung" label={tg.abrechnung} pflicht wert="QUARTALSWEISE" optionen={(["MONATLICH", "QUARTALSWEISE", "HALBJAEHRLICH", "JAEHRLICH"] as const).map((z) => ({ wert: z, text: t.zahlweisen[z] }))} />
                  <Feld name="gueltigAb" label={tg.gueltigAb} typ="date" pflicht />
                  <Feld name="gueltigBis" label={tg.gueltigBis} typ="date" />
                  <Feld name="empfaenger" label={tg.empfaenger} />
                  <Feld name="quelle" label={tg.quelleFeld} pflicht />
                  <Feld name="notiz" label={tg.notiz} />
                </Felder>
              </Formular>
            </div>
          </details>
        )}
      </Karte>

      <Glossar begriffe={["NAV", "AMFee", "Promote", "JNKM"]} t={t} />
    </div>
  );
}
