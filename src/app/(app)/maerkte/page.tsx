import Link from "next/link";
import { Formular } from "@/components/formular";
import { Begriff, Glossar, MitHerleitung, Unbekannt } from "@/components/herleitung";
import { MarktKarte } from "@/components/markt-karte";
import { Auswahl, Feld, Felder, Kachel, Kacheln, Karte, Leer, Marke, Seitenkopf, Tabelle, rechts } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { ansichtStichtag, pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { isoDatum } from "@/lib/datum";
import { ladeRechengrundlage } from "@/lib/daten/portfolio";
import { formatierer } from "@/lib/format";
import { dezimal, type Decimal } from "@/lib/geld";
import { maerkte, type MarktGruppe } from "@/lib/maerkte";
import { marktEinheit, type MarktArt, type Marktdatum, type Treffer } from "@/lib/marktvergleich";
import { kiModus } from "@/lib/ki-claude";
import type { Vorschlag } from "@/lib/marktrecherche";
import { gleicherOrt } from "@/lib/daten/maerkte";
import { marktdatumAnlegen } from "../marktvergleich/aktionen";
import { rechercheStarten } from "./aktionen";

const MARKT_ARTEN_STADT = ["MIETE_WOHNEN", "MIETE_GEWERBE", "MIETE_STELLPLATZ", "KAUFPREISFAKTOR", "RENDITE", "BODENRICHTWERT", "LEERSTAND"] as const;

/** Eigener Bestand je Stadt und Stadtteil neben den erfassten Marktwerten (nur zum Vergleich). */
export default async function MaerkteSeite() {
  const kontext = await pruefeZugriff("haeuser");
  const t = texte(kontext.mandant.sprache);
  const tm = t.maerkte;
  const tv = t.marktvergleich;
  const f = formatierer(kontext.mandant);
  const stichtag = ansichtStichtag(kontext);
  const { haeuser } = await ladeRechengrundlage(kontext, { bereich: true });
  const tr = t.marktrecherche;
  const [stamm, roh, recherchen] = await Promise.all([
    kontext.db.haus.findMany({ where: { id: { in: haeuser.map((h) => h.id) } }, orderBy: { bezeichnung: "asc" }, select: { id: true, bezeichnung: true, ort: true, stadtteil: true, breitengrad: true, laengengrad: true } }),
    // Marktwerte für Orte und allgemeine; hausbezogene Werte zeigt der Marktvergleich
    kontext.db.marktdatum.findMany({ where: { hausId: null }, orderBy: [{ stichtag: "desc" }] }),
    kontext.db.marktrecherche.findMany({ orderBy: { erstelltAm: "desc" }, select: { id: true, ort: true, status: true, erstelltAm: true, gestartetVon: true, vorschlaege: true } }),
  ]);
  const modus = kiModus();
  const letzte = (ort: string | null) => recherchen.find((r) => gleicherOrt(r.ort, ort)) ?? null;
  const offene = (ort: string | null) => recherchen.find((r) => r.status === "OFFEN" && gleicherOrt(r.ort, ort)) ?? null;
  const daten: Marktdatum[] = roh.map((d) => ({
    id: d.id,
    art: d.art,
    hausId: d.hausId,
    ort: d.ort,
    stadtteil: d.stadtteil,
    wert: dezimal(d.wert),
    wertVon: d.wertVon === null ? null : dezimal(d.wertVon),
    wertBis: d.wertBis === null ? null : dezimal(d.wertBis),
    link: d.link,
    abgerufenAm: isoDatum(d.abgerufenAm),
    stichtag: isoDatum(d.stichtag),
    quelle: d.quelle,
    zinsbindungJahre: d.zinsbindungJahre,
  }));
  const staedte = maerkte(
    stamm.map((h) => ({ id: h.id, name: h.bezeichnung, ort: h.ort, stadtteil: h.stadtteil, breitengrad: h.breitengrad === null ? null : dezimal(h.breitengrad), laengengrad: h.laengengrad === null ? null : dezimal(h.laengengrad), daten: haeuser.find((x) => x.id === h.id)! })),
    daten,
    stichtag,
  );
  const schreiben = darf(kontext.rechte, "haeuser", "schreiben");
  const alleHaeuser = staedte.flatMap((s) => s.haeuser);
  const mitMarkt = alleHaeuser.filter((z) => z.potenzial !== null);
  const potenzial = mitMarkt.reduce((s, z) => (z.potenzial!.greaterThan(0) ? s.plus(z.potenzial!) : s), dezimal(0));
  const stadtteile = staedte.flatMap((s) => s.stadtteile.map((x) => ({ stadt: s.name ?? tm.ortUnbekannt, ...x })));
  const fmtM2 = (w: Decimal) => `${f.betrag(w)}/m²`;
  const marktFmt = (art: MarktArt, w: Decimal) => {
    const e = marktEinheit(art);
    return e === "m2" ? fmtM2(w) : e === "stellplatz" ? f.betrag(w) : e === "faktor" ? f.faktor(w, 1) : f.prozent(w, 2);
  };
  const marktZelle = (tr: Treffer | null, art: MarktArt) =>
    tr ? (
      <>
        {marktFmt(art, tr.datum.wert)}
        <div className="text-xs text-slate-500">{spanne(tr.datum, (w) => marktFmt(art, w))}</div>
      </>
    ) : (
      <Unbekannt t={t} grund={tm.keinWert} />
    );
  const ortswerte = (ort: string | null) => daten.filter((d) => d.ort && ort && d.ort.trim().toLocaleLowerCase("de-DE") === ort.trim().toLocaleLowerCase("de-DE"));
  // „Zuletzt aktualisiert“: Tag der letzten Recherche, sonst jüngstes Abrufdatum eines erfassten Werts.
  const aktualisiert = (ort: string | null) => {
    const r = letzte(ort);
    return r ? isoDatum(r.erstelltAm) : (ortswerte(ort).flatMap((d) => (d.abgerufenAm ? [d.abgerufenAm] : [])).sort().at(-1) ?? null);
  };

  const quelle = (tr: Treffer | null, leer: string) =>
    tr ? (
      <div className="text-xs">
        <div>
          {tr.datum.quelle}
          {tr.datum.link && (
            <>
              {" "}
              <a href={tr.datum.link} target="_blank" rel="noopener noreferrer" className="text-sky-700 underline">
                {tm.link}
              </a>
            </>
          )}
        </div>
        <div className="text-slate-500">
          {f.datum(tr.datum.stichtag)} · {tv.geltung[tr.geltung]}
          {tr.datum.abgerufenAm && ` · ${fuelle(tm.abgerufen, { datum: f.datum(tr.datum.abgerufenAm) })}`} {tr.veraltet && <Marke ton="warnung">{tv.veraltet}</Marke>}
        </div>
      </div>
    ) : (
      <span className="text-xs text-slate-500">{leer}</span>
    );
  const spanne = (d: Marktdatum, fmt: (w: Decimal) => string) => (d.wertVon && d.wertBis ? fuelle(tm.spanneText, { von: fmt(d.wertVon), bis: fmt(d.wertBis) }) : "–");
  const verkehrswert = (g: MarktGruppe) =>
    g.verkehrswert === null ? (
      <Unbekannt t={t} grund={tm.verkehrswertNachtragen} ausrichtung="rechts" />
    ) : (
      <MitHerleitung
        ausrichtung="rechts"
        wert={f.betragGanz(g.verkehrswert)}
        herleitung={{ berechnung: tm.formeln.verkehrswert, fehlt: g.verkehrswertFehlt ? [fuelle(tm.verkehrswertTeil, { fehlt: g.verkehrswertFehlt, gesamt: g.haeuser.length })] : undefined, stichtag: f.datum(stichtag) }}
        t={t}
      />
    );
  const mieteM2 = (g: MarktGruppe) =>
    g.mieteM2 ? (
      <MitHerleitung ausrichtung="rechts" wert={fmtM2(g.mieteM2)} herleitung={{ berechnung: fuelle(tm.formeln.mieteM2, { miete: f.betrag(g.sollWohnenMonat), flaeche: f.flaeche(g.vermieteteWohnflaeche) }), stichtag: f.datum(stichtag) }} t={t} />
    ) : (
      <Unbekannt t={t} grund={tm.keineWohnflaeche} />
    );
  const wertM2 = (g: MarktGruppe) =>
    g.wertM2 ? (
      <MitHerleitung ausrichtung="rechts" wert={fmtM2(g.wertM2)} herleitung={{ berechnung: fuelle(tm.formeln.wertM2, { wert: f.betragGanz(g.verkehrswert!), flaeche: f.flaeche(g.flaeche) }) }} t={t} />
    ) : (
      <Unbekannt t={t} grund={g.verkehrswertFehlt ? fuelle(tm.verkehrswertTeil, { fehlt: g.verkehrswertFehlt, gesamt: g.haeuser.length }) : undefined} />
    );
  const bestandZeile = (g: MarktGruppe) => (
    <>
      <td className={rechts}>{g.haeuser.length}</td>
      <td className={rechts} data-sortwert={g.flaeche.toFixed(2)}>{f.flaeche(g.flaeche)}</td>
      <td className={rechts} data-sortwert={g.verkehrswert?.toFixed(2) ?? ""}>{verkehrswert(g)}</td>
      <td className={rechts} data-sortwert={g.wertM2?.toFixed(2) ?? ""}>{wertM2(g)}</td>
      <td className={rechts} data-sortwert={g.mieteM2?.toFixed(4) ?? ""}>{mieteM2(g)}</td>
    </>
  );
  const bestandKopf = (
    <>
      <th className={rechts}>{tm.spalten.haeuser}</th>
      <th className={rechts}>{tm.spalten.flaeche}</th>
      <th className={rechts}>{tm.spalten.verkehrswert}</th>
      <th className={rechts}>{tm.spalten.wertM2}</th>
      <th className={rechts}>{tm.spalten.mieteM2}</th>
    </>
  );
  const mitLage = staedte.filter((s) => s.lage && s.name);
  const ohneLage = staedte.filter((s) => !s.lage && s.name);

  return (
    <div className="max-w-6xl space-y-6">
      <Seitenkopf titel={tm.titel} beschreibung={tm.beschreibung} />
      <p className="text-xs text-slate-500">
        {fuelle(tm.stichtag, { datum: f.datum(stichtag) })} ·{" "}
        <Link href="/marktvergleich" className="text-teal-700 hover:underline">
          {tm.zumMarktvergleich}
        </Link>
      </p>

      {staedte.length === 0 ? (
        <Karte>
          <Leer>{tm.keineHaeuser}</Leer>
        </Karte>
      ) : (
        <>
          <Kacheln>
            <Kachel titel={tm.kacheln.staedte} wert={String(staedte.filter((s) => s.name).length)} />
            <Kachel titel={tm.kacheln.haeuser} wert={String(alleHaeuser.length)} />
            <Kachel
              titel={<Begriff k="Mietpotenzial" t={t}>{tm.kacheln.potenzial}</Begriff>}
              wert={mitMarkt.length ? <MitHerleitung wert={f.betragGanz(potenzial)} herleitung={{ berechnung: tm.potenzialFormel, stichtag: f.datum(stichtag) }} t={t} /> : <Unbekannt t={t} grund={tm.keinPotenzial} />}
              unter={mitMarkt.length < alleHaeuser.length ? <span className="text-amber-700">{fuelle(tm.potenzialTeil, { anzahl: mitMarkt.length, gesamt: alleHaeuser.length })}</span> : undefined}
            />
            <Kachel titel={tm.kacheln.ohneMarkt} wert={`${staedte.filter((s) => s.name && !s.marktMiete).length} / ${staedte.filter((s) => s.name).length}`} />
          </Kacheln>

          <div className="grid gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
            <Karte titel={tm.karte}>
              <MarktKarte t={t} staedte={mitLage.map((s) => ({ schluessel: s.schluessel, name: s.name!, haeuser: s.haeuser.length, breite: s.lage!.breite, laenge: s.lage!.laenge, mitMarktmiete: !!s.marktMiete }))} />
              {ohneLage.length > 0 && <p className="mt-2 text-xs text-amber-700">{fuelle(tm.ohneLage, { staedte: ohneLage.map((s) => s.name).join(", ") })}</p>}
            </Karte>
            <Karte titel={tm.bestand}>
              <Tabelle>
                <thead>
                  <tr>
                    <th>{tm.spalten.stadt}</th>
                    {bestandKopf}
                  </tr>
                </thead>
                <tbody>
                  {staedte.map((s) => (
                    <tr key={s.schluessel} id={`stadt-${encodeURIComponent(s.schluessel)}`} data-stadt={s.name ?? ""}>
                      <td className="font-medium">{s.name ?? <Unbekannt t={t} grund={tm.ortUnbekannt} />}</td>
                      {bestandZeile(s)}
                    </tr>
                  ))}
                </tbody>
              </Tabelle>
            </Karte>
          </div>

          <Karte titel={tr.titel}>
            <p className="mb-3 text-xs text-slate-500">{tr.hinweis}</p>
            {modus === "demo" && <p className="mb-3 text-xs text-amber-700">{tr.demoHinweis}</p>}
            {modus === "aus" && <p className="mb-3 text-xs text-amber-700">{tr.kiAus}</p>}
            <Tabelle>
              <thead>
                <tr>
                  <th>{tr.spalten.stadt}</th>
                  <th>{tr.spalten.zuletzt}</th>
                  <th>{tr.spalten.offen}</th>
                  {schreiben && modus !== "aus" && <th>{tr.spalten.aktion}</th>}
                </tr>
              </thead>
              <tbody>
                {staedte
                  .filter((s) => s.name)
                  .map((s) => {
                    const r = letzte(s.name);
                    const o = offene(s.name);
                    const anzahl = o ? (o.vorschlaege as unknown as Vorschlag[]).filter((v) => !v.entscheidung).length : 0;
                    return (
                      <tr key={s.schluessel} data-recherche-stadt={s.name}>
                        <td className="font-medium">{s.name}</td>
                        <td data-sortwert={r ? r.erstelltAm.toISOString() : ""}>
                          {r ? (
                            <Link href={`/maerkte/recherche/${r.id}`} className="text-teal-700 hover:underline">
                              {fuelle(tr.zuletztText, { datum: f.datum(isoDatum(r.erstelltAm)), name: r.gestartetVon })}
                            </Link>
                          ) : (
                            <span className="text-slate-500">{tr.nie}</span>
                          )}
                        </td>
                        <td data-sortwert={String(anzahl)}>
                          {o ? (
                            <Link href={`/maerkte/recherche/${o.id}`} className="font-medium text-amber-700 hover:underline">
                              {fuelle(tr.offenText, { anzahl })}
                            </Link>
                          ) : (
                            tr.keineOffen
                          )}
                        </td>
                        {schreiben && modus !== "aus" && <td>{!o && <Formular aktion={rechercheStarten.bind(null, s.name!)} absenden={tr.starten} art="sekundaer" className="" laeuftText={tr.laeuft} />}</td>}
                      </tr>
                    );
                  })}
              </tbody>
            </Tabelle>
            <p className="mt-3 text-xs">
              <Link href="/maerkte/quellen" className="text-teal-700 hover:underline">
                {tr.zuQuellen}
              </Link>
            </p>
          </Karte>

          <Karte titel={tm.stadtteile}>
            <p className="mb-3 text-xs text-slate-500">{tm.stadtteileHinweis}</p>
            {stadtteile.length === 0 ? (
              <Leer>{tm.keineStadtteile}</Leer>
            ) : (
              <Tabelle>
                <thead>
                  <tr>
                    <th>{tm.spalten.stadt}</th>
                    <th>{tm.spalten.stadtteil}</th>
                    {bestandKopf}
                    <th className={rechts}>{tm.spalten.markt}</th>
                  </tr>
                </thead>
                <tbody>
                  {stadtteile.map((x) => (
                    <tr key={x.schluessel} data-stadtteil={x.name ?? ""}>
                      <td>{x.stadt}</td>
                      <td className="font-medium">{x.name}</td>
                      {bestandZeile(x)}
                      <td className={rechts} data-sortwert={x.marktMiete?.datum.wert.toFixed(4) ?? ""}>
                        {x.marktMiete ? (
                          <MitHerleitung ausrichtung="rechts" wert={fmtM2(x.marktMiete.datum.wert)} herleitung={{ quelle: x.marktMiete.datum.quelle, stichtag: f.datum(x.marktMiete.datum.stichtag), hinweis: tv.geltung[x.marktMiete.geltung] }} t={t} />
                        ) : (
                          <Unbekannt t={t} grund={tm.keinMarktwert} />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Tabelle>
            )}
          </Karte>

          <Karte titel={tm.miete}>
            <p className="mb-3 text-xs text-slate-500">{tm.mieteHinweis}</p>
            <Tabelle>
              <thead>
                <tr>
                  <th>{tm.spalten.stadt}</th>
                  <th className={rechts}>{tm.spalten.mieteM2}</th>
                  <th className={rechts}>
                    <Begriff k="Marktmiete" t={t}>{tm.spalten.markt}</Begriff>
                  </th>
                  <th className={rechts}>{tm.spalten.spanne}</th>
                  <th className={rechts}>{tm.spalten.abweichung}</th>
                  <th className={rechts}>
                    <Begriff k="Mietpotenzial" t={t}>{tm.spalten.potenzial}</Begriff>
                  </th>
                  <th>{tm.spalten.quelle}</th>
                  <th>{tm.spalten.aktualisiert}</th>
                </tr>
              </thead>
              <tbody>
                {staedte
                  .filter((s) => s.name)
                  .map((s) => {
                    const stand = aktualisiert(s.name);
                    return (
                      <tr key={s.schluessel} data-miete-stadt={s.name}>
                        <td className="font-medium">{s.name}</td>
                        <td className={rechts} data-sortwert={s.mieteM2?.toFixed(4) ?? ""}>{mieteM2(s)}</td>
                        <td className={rechts} data-sortwert={s.marktMiete?.datum.wert.toFixed(4) ?? ""}>{s.marktMiete ? fmtM2(s.marktMiete.datum.wert) : <Unbekannt t={t} grund={tm.keinMarktwert} />}</td>
                        <td className={rechts}>{s.marktMiete ? spanne(s.marktMiete.datum, fmtM2) : "–"}</td>
                        <td className={rechts} data-sortwert={s.mieteAbweichung?.differenz.toFixed(4) ?? ""}>
                          {s.mieteAbweichung ? (
                            <MitHerleitung ausrichtung="rechts" wert={`${fmtM2(s.mieteAbweichung.differenz)}${s.mieteAbweichung.prozent ? ` (${f.prozent(s.mieteAbweichung.prozent, 1)})` : ""}`} herleitung={{ berechnung: tm.formeln.abweichung }} t={t} />
                          ) : (
                            <Unbekannt t={t} />
                          )}
                        </td>
                        <td className={rechts} data-sortwert={s.potenzial?.toFixed(2) ?? ""}>
                          {s.potenzial ? (
                            <MitHerleitung
                              ausrichtung="rechts"
                              wert={f.betragGanz(s.potenzial)}
                              herleitung={{ berechnung: tm.potenzialFormel, fehlt: s.potenzialHaeuser < s.haeuser.length ? [fuelle(tm.potenzialTeil, { anzahl: s.potenzialHaeuser, gesamt: s.haeuser.length })] : undefined }}
                              t={t}
                            />
                          ) : (
                            <Unbekannt t={t} grund={tm.keinMarktwert} />
                          )}
                        </td>
                        <td>{quelle(s.marktMiete, tm.keinMarktwert)}</td>
                        <td className="text-xs" data-sortwert={stand ?? ""} data-aktualisiert>
                          {stand ? f.datum(stand) : <span className="text-slate-500">{tm.nie}</span>}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </Tabelle>
          </Karte>

          <Karte titel={tm.wert}>
            <p className="mb-3 text-xs text-slate-500">{tm.wertHinweis}</p>
            <Tabelle>
              <thead>
                <tr>
                  <th>{tm.spalten.stadt}</th>
                  <th className={rechts}>{tm.spalten.verkehrswert}</th>
                  <th className={rechts}>
                    <Begriff k="JNKM" t={t}>{tm.spalten.sollJahr}</Begriff>
                  </th>
                  <th className={rechts}>
                    <Begriff k="Kaufpreisfaktor" t={t}>{tm.spalten.eigenerFaktor}</Begriff>
                  </th>
                  <th className={rechts}>{tm.spalten.marktFaktor}</th>
                  <th className={rechts}>{tm.spalten.wertLautMarkt}</th>
                  <th className={rechts}>{tm.spalten.differenz}</th>
                  <th>{tm.spalten.quelle}</th>
                </tr>
              </thead>
              <tbody>
                {staedte
                  .filter((s) => s.name)
                  .map((s) => {
                    const voll = s.verkehrswertFehlt === 0 ? s.verkehrswert : null;
                    const diff = voll && s.wertLautMarktfaktor ? voll.minus(s.wertLautMarktfaktor) : null;
                    return (
                      <tr key={s.schluessel} data-wert-stadt={s.name}>
                        <td className="font-medium">{s.name}</td>
                        <td className={rechts} data-sortwert={s.verkehrswert?.toFixed(2) ?? ""}>{verkehrswert(s)}</td>
                        <td className={rechts} data-sortwert={s.sollJahr.toFixed(2)}>{f.betragGanz(s.sollJahr)}</td>
                        <td className={rechts} data-sortwert={s.eigenerFaktor?.toFixed(4) ?? ""}>
                          {s.eigenerFaktor ? (
                            <MitHerleitung ausrichtung="rechts" wert={f.faktor(s.eigenerFaktor, 1)} herleitung={{ berechnung: fuelle(tm.formeln.eigenerFaktor, { wert: f.betragGanz(voll!), jnkm: f.betragGanz(s.sollJahr) }) }} t={t} />
                          ) : (
                            <Unbekannt t={t} grund={s.verkehrswertFehlt ? fuelle(tm.verkehrswertTeil, { fehlt: s.verkehrswertFehlt, gesamt: s.haeuser.length }) : undefined} />
                          )}
                        </td>
                        <td className={rechts} data-sortwert={s.marktFaktor?.faktor.toFixed(4) ?? ""}>
                          {s.marktFaktor ? (
                            s.marktFaktor.ausRendite ? (
                              <MitHerleitung ausrichtung="rechts" wert={f.faktor(s.marktFaktor.faktor, 1)} herleitung={{ berechnung: fuelle(tm.formeln.faktorAusRendite, { rendite: f.prozent(s.marktFaktor.treffer.datum.wert, 2) }) }} t={t} />
                            ) : (
                              <>
                                {f.faktor(s.marktFaktor.faktor, 1)}
                                <div className="text-xs text-slate-500">{spanne(s.marktFaktor.treffer.datum, (w) => f.faktor(w, 1))}</div>
                              </>
                            )
                          ) : (
                            <Unbekannt t={t} grund={tm.keinFaktor} />
                          )}
                        </td>
                        <td className={rechts} data-sortwert={s.wertLautMarktfaktor?.toFixed(2) ?? ""}>
                          {s.wertLautMarktfaktor && s.marktFaktor ? (
                            <MitHerleitung ausrichtung="rechts" wert={f.betragGanz(s.wertLautMarktfaktor)} herleitung={{ berechnung: fuelle(tm.formeln.wertLautMarkt, { jnkm: f.betragGanz(s.sollJahr), faktor: f.faktor(s.marktFaktor.faktor, 1) }), hinweis: tm.wertHinweis }} t={t} />
                          ) : (
                            <Unbekannt t={t} grund={tm.keinFaktor} />
                          )}
                        </td>
                        <td className={rechts} data-sortwert={diff?.toFixed(2) ?? ""}>{diff ? f.betragGanz(diff) : <Unbekannt t={t} />}</td>
                        <td>{quelle(s.marktFaktor?.treffer ?? null, tm.keinFaktor)}</td>
                      </tr>
                    );
                  })}
              </tbody>
            </Tabelle>
          </Karte>

          <Karte titel={tm.weitere}>
            <p className="mb-3 text-xs text-slate-500">{tm.weitereHinweis}</p>
            <Tabelle>
              <thead>
                <tr>
                  <th>{tm.spalten.stadt}</th>
                  <th className={rechts}>{tm.spalten.stellplatzEigen}</th>
                  <th className={rechts}>{tm.spalten.stellplatzMarkt}</th>
                  <th className={rechts}>
                    <Begriff k="Leerstandsquote" t={t}>{tm.spalten.leerstandEigen}</Begriff>
                  </th>
                  <th className={rechts}>{tm.spalten.leerstandMarkt}</th>
                  <th className={rechts}>
                    <Begriff k="Bodenrichtwert" t={t}>{tm.spalten.bodenrichtwert}</Begriff>
                  </th>
                  <th>{tm.spalten.quelle}</th>
                </tr>
              </thead>
              <tbody>
                {staedte
                  .filter((s) => s.name)
                  .map((s) => (
                    <tr key={s.schluessel} data-weitere-stadt={s.name}>
                      <td className="font-medium">{s.name}</td>
                      <td className={rechts} data-sortwert={s.stellplatzMiete?.toFixed(2) ?? ""}>
                        {s.stellplatzMiete ? (
                          <MitHerleitung
                            ausrichtung="rechts"
                            wert={f.betrag(s.stellplatzMiete)}
                            herleitung={{ berechnung: fuelle(tm.formeln.stellplatz, { miete: f.betrag(s.haeuser.reduce((x, z) => x.plus(z.stellplatzSollMonat), dezimal(0))), anzahl: s.haeuser.reduce((x, z) => x + z.stellplaetzeVermietet, 0) }), stichtag: f.datum(stichtag) }}
                            t={t}
                          />
                        ) : (
                          <Unbekannt t={t} grund={tm.keineStellplaetze} />
                        )}
                      </td>
                      <td className={rechts} data-sortwert={s.stellplatzMarkt?.datum.wert.toFixed(2) ?? ""}>{marktZelle(s.stellplatzMarkt, "MIETE_STELLPLATZ")}</td>
                      <td className={rechts} data-sortwert={s.leerstandProzent?.toFixed(4) ?? ""}>
                        {s.leerstandProzent ? (
                          <MitHerleitung
                            ausrichtung="rechts"
                            wert={f.prozent(s.leerstandProzent, 1)}
                            herleitung={{ berechnung: fuelle(tm.formeln.leerstand, { leer: f.flaeche(s.haeuser.reduce((x, z) => x.plus(z.leerFlaeche), dezimal(0))), flaeche: f.flaeche(s.flaeche) }), stichtag: f.datum(stichtag) }}
                            t={t}
                          />
                        ) : (
                          <Unbekannt t={t} />
                        )}
                      </td>
                      <td className={rechts} data-sortwert={s.leerstandMarkt?.datum.wert.toFixed(4) ?? ""}>{marktZelle(s.leerstandMarkt, "LEERSTAND")}</td>
                      <td className={rechts} data-sortwert={s.bodenrichtwert?.datum.wert.toFixed(2) ?? ""}>{marktZelle(s.bodenrichtwert, "BODENRICHTWERT")}</td>
                      <td>{quelle(s.bodenrichtwert ?? s.leerstandMarkt ?? s.stellplatzMarkt, tm.keinWert)}</td>
                    </tr>
                  ))}
              </tbody>
            </Tabelle>
          </Karte>

          <Karte titel={tm.potenzial}>
            <p className="mb-3 text-xs text-slate-500">{tm.potenzialHinweis}</p>
            {mitMarkt.length === 0 ? (
              <Leer>{tm.keinPotenzial}</Leer>
            ) : (
              <Tabelle>
                <thead>
                  <tr>
                    <th>{tm.spalten.haus}</th>
                    <th>{tm.spalten.stadt}</th>
                    <th>{tm.spalten.stadtteil}</th>
                    <th className={rechts}>{tm.spalten.mieteM2}</th>
                    <th className={rechts}>{tm.spalten.markt}</th>
                    <th className={rechts}>{tm.spalten.potenzial}</th>
                    <th>{tm.spalten.quelle}</th>
                  </tr>
                </thead>
                <tbody>
                  {mitMarkt.map((z) => (
                    <tr key={z.haus.id} data-potenzial-haus={z.haus.name}>
                      <td>
                        <Link href={`/haeuser/${z.haus.id}`} className="font-medium hover:underline">
                          {z.haus.name}
                        </Link>
                      </td>
                      <td>{z.haus.ort ?? "–"}</td>
                      <td>{z.haus.stadtteil ?? "–"}</td>
                      <td className={rechts} data-sortwert={z.mieteM2!.toFixed(4)}>{fmtM2(z.mieteM2!)}</td>
                      <td className={rechts} data-sortwert={z.marktMiete!.datum.wert.toFixed(4)}>{fmtM2(z.marktMiete!.datum.wert)}</td>
                      <td className={rechts} data-sortwert={z.potenzial!.toFixed(2)}>
                        <span className={z.potenzial!.greaterThan(0) ? "text-emerald-700" : z.potenzial!.lessThan(0) ? "text-amber-700" : ""}>
                          <MitHerleitung
                            ausrichtung="rechts"
                            wert={f.betragGanz(z.potenzial!)}
                            herleitung={{ berechnung: fuelle(tm.formeln.potenzial, { markt: fmtM2(z.marktMiete!.datum.wert), eigen: fmtM2(z.mieteM2!), flaeche: f.flaeche(z.vermieteteWohnflaeche) }) }}
                            t={t}
                          />
                        </span>
                      </td>
                      <td>{quelle(z.marktMiete, tm.keinMarktwert)}</td>
                    </tr>
                  ))}
                </tbody>
              </Tabelle>
            )}
          </Karte>
        </>
      )}

      <Karte titel={tm.marktwerte}>
        <p className="mb-3 text-xs text-slate-500">{tm.marktwerteHinweis}</p>
        {daten.filter((d) => d.ort).length === 0 ? (
          <Leer>{tv.keineDaten}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{tm.spalten.stadt}</th>
                <th>{tm.spalten.stadtteil}</th>
                <th>{tv.art}</th>
                <th className={rechts}>{tv.spalten.wert}</th>
                <th className={rechts}>{tm.spalten.spanne}</th>
                <th>{tv.datum}</th>
                <th>{tv.quelle}</th>
              </tr>
            </thead>
            <tbody>
              {daten
                .filter((d) => d.ort)
                .map((d) => {
                  const fmt = (w: Decimal) => marktFmt(d.art, w);
                  return (
                    <tr key={d.id} data-marktwert={d.art}>
                      <td>{d.ort}</td>
                      <td>{d.stadtteil ?? "–"}</td>
                      <td>{tv.artenKurz[d.art]}</td>
                      <td className={rechts} data-sortwert={d.wert.toFixed(4)}>{fmt(d.wert)}</td>
                      <td className={rechts}>{spanne(d, fmt)}</td>
                      <td data-sortwert={d.stichtag}>{f.datum(d.stichtag)}</td>
                      <td className="text-xs">
                        {d.quelle}
                        {d.link && (
                          <>
                            {" "}
                            <a href={d.link} target="_blank" rel="noopener noreferrer" className="text-sky-700 underline">
                              {tm.link}
                            </a>
                          </>
                        )}
                        {d.abgerufenAm && <div className="text-slate-500">{fuelle(tm.abgerufen, { datum: f.datum(d.abgerufenAm) })}</div>}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </Tabelle>
        )}
        {schreiben && (
          <div className="mt-4 border-t border-slate-100 pt-4">
            <h3 className="mb-2 text-sm font-semibold">{tm.marktwertNeu}</h3>
            <Formular aktion={marktdatumAnlegen} absenden={tv.anlegen} zuruecksetzen>
              <Felder>
                <Auswahl name="art" label={tv.art} pflicht optionen={MARKT_ARTEN_STADT.map((a) => ({ wert: a, text: tv.arten[a] }))} />
                <Auswahl name="ort" label={tm.spalten.stadt} pflicht optionen={staedte.filter((s) => s.name).map((s) => ({ wert: s.name!, text: s.name! }))} />
                <Feld name="stadtteil" label={tv.stadtteil} />
                <Feld name="wert" label={tv.wert} pflicht inputMode="decimal" hinweis={tv.wertHinweis} />
                <Feld name="wertVon" label={tv.wertVon} inputMode="decimal" />
                <Feld name="wertBis" label={tv.wertBis} inputMode="decimal" />
                <Feld name="stichtag" label={tv.datum} typ="date" pflicht />
                <Feld name="quelle" label={tv.quelle} pflicht platzhalter={tv.quellePlatzhalter} />
                <Feld name="link" label={tv.link} platzhalter="https://" />
                <Feld name="abgerufenAm" label={tv.abgerufenAm} typ="date" />
              </Felder>
            </Formular>
          </div>
        )}
      </Karte>

      <Glossar begriffe={["Marktmiete", "Mietpotenzial", "Kaufpreisfaktor", "JNKM", "NKM"]} t={t} />
    </div>
  );
}
