import Link from "next/link";
import type { ReactNode } from "react";
import { AuswahlFilter, FilterZeile } from "@/components/auswahl-filter";
import { Begriff, Glossar, MitHerleitung, Unbekannt } from "@/components/herleitung";
import { NutzungsartMarke } from "@/components/nutzungsart";
import { Kachel, Kacheln, Karte, Leer, MieteZelle, Reiter, Seitenkopf, Tabelle, rechts } from "@/components/ui";
import { fuelle, texte, type Texte } from "@/i18n";
import { ansichtStichtag, pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { type IsoDatum } from "@/lib/datum";
import { ladeLeerstandDaten } from "@/lib/daten/leerstand";
import { auswahlOptionen, einParam, filterHref } from "@/lib/filter";
import { formatierer, type Formatierer } from "@/lib/format";
import { dezimal, type Decimal } from "@/lib/geld";
import { leerSeit } from "@/lib/hausverwaltung";
import { aktuelleLeerstaende, ehemaligeLeerstaende, summeImZeitraum, type HausDurchschnitt, type Vormiete } from "@/lib/leerstand";
import { inFlaeche, NUTZUNGSARTEN, nutzungsartAus } from "@/lib/nutzungsart";
import { darfEinheitNotiz, notizFilterAus, notizSortwert, NotizSpalteZelle, passtNotizFilter } from "@/components/notiz-spalte";
import { ladeEinheitNotizen } from "@/lib/daten/notizen";

const PFAD = "/leerstaende";

/** Wert je m² mit Herleitung. */
function JeM2({ wert, miete, flaeche, t, f }: { wert: Decimal | null; miete: Decimal | null; flaeche: Decimal | null; t: Texte; f: Formatierer }) {
  const tl = t.leerstaende;
  if (!wert) return null;
  return (
    <div className="text-xs text-slate-500">
      <MitHerleitung
        wert={fuelle(tl.jeM2, { wert: f.betrag(wert) })}
        herleitung={{ berechnung: tl.formelJeM2, werte: [[t.allgemein.monat, f.betrag(miete)], [tl.nutzung, f.flaeche(flaeche)]] }}
        t={t}
        ausrichtung="rechts"
      />
    </div>
  );
}

function Prozent({ wert, formel, f, t, text }: { wert: Decimal | null; formel: string; f: Formatierer; t: Texte; text: string }) {
  if (!wert) return null;
  const ton = wert.isNegative() ? "text-red-700" : "text-emerald-700";
  return (
    <div className={`text-xs ${ton}`}>
      <MitHerleitung wert={`${wert.isNegative() ? "" : "+"}${f.prozent(wert, 1)} ${text}`} herleitung={{ berechnung: formel }} t={t} ausrichtung="rechts" />
    </div>
  );
}

function VormieteZelle({ v, mieterSichtbar, t, f }: { v: Vormiete | null; mieterSichtbar: boolean; t: Texte; f: Formatierer }) {
  const tl = t.leerstaende;
  if (!v || !v.sollMiete) return <Unbekannt t={t} grund={tl.keineVormiete} />;
  const quelle =
    v.mieteQuelle === "mietvertrag"
      ? fuelle(tl.quelleVertrag, { mieter: mieterSichtbar && v.mieter ? v.mieter : "–", von: f.datum(v.beginn), bis: f.datum(v.ende) })
      : v.flaecheQuelle.art === "mieterliste"
        ? fuelle(tl.quelleListe, { quelle: v.flaecheQuelle.quelle, datum: f.datum(v.flaecheQuelle.stichtag) })
        : "–";
  const flaecheText = v.flaecheQuelle.art === "mieterliste" ? fuelle(tl.flaecheListe, { quelle: v.flaecheQuelle.quelle, datum: f.datum(v.flaecheQuelle.stichtag) }) : tl.flaecheStammdaten;
  return (
    <div className="text-right">
      <MitHerleitung
        wert={<MieteZelle monat={f.betrag(v.sollMiete)} jahr={f.jahresmiete(v.sollMiete)} />}
        herleitung={{
          werte: [
            [t.nutzungsarten[v.art], f.flaeche(v.flaeche)],
            [tl.jeM2.replace("{wert}", "€"), f.betrag(v.mieteJeM2)],
          ],
          quelle: quelle,
          hinweis: flaecheText,
          stichtag: v.ende ? f.datum(v.ende) : undefined,
        }}
        t={t}
        ausrichtung="rechts"
      />
      <div className="text-xs text-slate-500">
        {t.nutzungsarten[v.art]} · {f.flaeche(v.flaeche)}
      </div>
      <JeM2 wert={v.mieteJeM2} miete={v.sollMiete} flaeche={v.flaeche} t={t} f={f} />
    </div>
  );
}

function HausZelle({ h, stichtag, t, f }: { h: HausDurchschnitt; stichtag: IsoDatum; t: Texte; f: Formatierer }) {
  const tl = t.leerstaende;
  if (!h.jeM2) return <Unbekannt t={t} grund={tl.keinDurchschnitt} />;
  return (
    <MitHerleitung
      wert={fuelle(tl.jeM2, { wert: f.betrag(h.jeM2) })}
      herleitung={{
        berechnung: tl.formelHaus,
        werte: [
          [t.kennzahlen.sollMiete, f.betrag(h.sollMonat)],
          [tl.nutzung, f.flaeche(h.flaeche)],
          [tl.einheit, fuelle(tl.einheitenAnzahl, { anzahl: h.einheiten, flaeche: f.flaeche(h.flaeche) })],
        ],
        stichtag: f.datum(stichtag),
        hinweis: h.ohneFlaeche ? fuelle(tl.ohneFlaeche, { anzahl: h.ohneFlaeche }) : undefined,
      }}
      t={t}
      ausrichtung="rechts"
    />
  );
}

export default async function LeerstaendeSeite({ searchParams }: PageProps<"/leerstaende">) {
  const sp = await searchParams;
  const kontext = await pruefeZugriff("haeuser");
  const t = texte(kontext.mandant.sprache);
  const f = formatierer(kontext.mandant);
  const tl = t.leerstaende;
  const stichtag = ansichtStichtag(kontext);
  const ansicht = sp.ansicht === "ehemalig" ? "ehemalig" : "aktuell";
  const filter = { ansicht: ansicht === "ehemalig" ? "ehemalig" : undefined, g: einParam(sp.g), h: einParam(sp.h), art: nutzungsartAus(sp.art), notiz: notizFilterAus(sp.notiz) };
  const daten = await ladeLeerstandDaten(kontext, { g: filter.g, h: filter.h, art: filter.art });
  const mieterSichtbar = darf(kontext.rechte, "mieter", "lesen");
  const gesellschaften = [...new Map(daten.haeuser.map((h) => [h.gesellschaftId, { id: h.gesellschaftId, name: h.gesellschaft }])).values()].sort((a, b) => a.name.localeCompare(b.name));
  const haeuserAuswahl = daten.haeuser.filter((h) => !filter.g || h.gesellschaftId === filter.g);
  const zuEinheit = new Map(daten.einheiten.map((e) => [e.id, e]));
  const investSumme = (id: string) => (daten.investitionen.get(id) ?? []).reduce((s, i) => s.plus(i.betrag), dezimal(0));

  // Notizen je Einheit (Spalte „Notizen“, Filter mit/ohne Notiz); der Filter wirkt auf beide Reiter
  const notizen = await ladeEinheitNotizen(kontext, daten.einheiten.map((e) => e.id));
  const notizSchreiben = darfEinheitNotiz(kontext);
  const passt = (id: string) => passtNotizFilter(filter.notiz, notizen, id);
  const aktuell = aktuelleLeerstaende(daten.einheiten, stichtag).filter((x) => passt(x.einheit.id));
  const ehemalig = daten.einheiten.flatMap((e) => ehemaligeLeerstaende(e, stichtag)).filter((x) => passt(x.einheit.id)).sort((a, b) => (a.bis < b.bis ? 1 : -1));
  const notizZelle = (id: string) => (
    <td data-sortwert={notizSortwert(notizen, id) ?? ""}>
      <NotizSpalteZelle einheitId={id} notizen={notizen} schreiben={notizSchreiben} t={t} f={f} />
    </td>
  );

  const einheitZelle = (id: string) => {
    const e = zuEinheit.get(id)!;
    return (
      <td>
        <Link href={`/haeuser/${e.hausId}#einheiten`} className="font-medium hover:underline">
          {e.bezeichnung}
        </Link>
        {e.lage && <span className="text-xs text-slate-500"> {e.lage}</span>}
        <div className="text-xs text-slate-500">{e.haus}</div>
      </td>
    );
  };
  const investZelle = (id: string, inhalt?: ReactNode, anzahl?: number) => {
    const liste = daten.investitionen.get(id) ?? [];
    const n = anzahl ?? liste.length;
    if (n === 0) return <td className={`${rechts} text-slate-400`}>–</td>;
    return (
      <td className={rechts}>
        {inhalt ?? (
          <Link href={`/investitionen?ansicht=einheit${filter.h ? `&h=${filter.h}` : ""}#e-${id}`} className="hover:underline">
            {f.betragGanz(investSumme(id))}
          </Link>
        )}
        <div className="text-xs text-slate-500">{n} ×</div>
      </td>
    );
  };

  // Kacheln
  const leerFlaeche = aktuell.filter((x) => inFlaeche(x.einheit.art)).reduce((s, x) => s.plus(x.einheit.flaeche), dezimal(0));
  const mitSoll = aktuell.filter((x) => x.soll);
  const sollSumme = mitSoll.reduce((s, x) => s.plus(x.soll!), dezimal(0));
  const mitVor = aktuell.filter((x) => x.vormiete?.sollMiete);
  const vorSumme = mitVor.reduce((s, x) => s.plus(x.vormiete!.sollMiete!), dezimal(0));
  const dauerSumme = ehemalig.reduce((s, x) => s + x.monate, 0);

  return (
    <div className="space-y-6">
      <Seitenkopf titel={t.navigation.leerstaende} beschreibung={t.seiten.leerstaende} />
      <FilterZeile>
        {gesellschaften.length > 1 && <AuswahlFilter name="g" label={t.listen.gesellschaft} optionen={auswahlOptionen(PFAD, filter, "g", t.listen.alleGesellschaften, gesellschaften, ["h"])} />}
        {haeuserAuswahl.length > 1 && (
          <AuswahlFilter name="h" label={t.listen.haus} optionen={auswahlOptionen(PFAD, filter, "h", t.listen.alleHaeuser, haeuserAuswahl.map((h) => ({ id: h.id, name: h.bezeichnung })))} />
        )}
        <AuswahlFilter
          name="art"
          label={t.nutzung.nutzungsart}
          optionen={auswahlOptionen(PFAD, filter, "art", t.nutzung.alle, NUTZUNGSARTEN.map((a) => ({ id: a, name: t.nutzungsarten[a] })))}
        />
        <AuswahlFilter
          name="notiz"
          label={t.notizSpalte.filter}
          optionen={auswahlOptionen(PFAD, filter, "notiz", t.notizSpalte.filterAlle, [
            { id: "mit", name: t.notizSpalte.filterMit },
            { id: "ohne", name: t.notizSpalte.filterOhne },
          ])}
        />
      </FilterZeile>
      <Reiter
        eintraege={[
          { href: filterHref(PFAD, filter, "ansicht", undefined), text: `${tl.reiterAktuell} (${aktuell.length})`, aktiv: ansicht === "aktuell" },
          { href: filterHref(PFAD, filter, "ansicht", "ehemalig"), text: `${tl.reiterEhemalig} (${ehemalig.length})`, aktiv: ansicht === "ehemalig" },
        ]}
      />

      {ansicht === "aktuell" ? (
        <>
          <Kacheln>
            <Kachel titel={tl.kacheln.anzahl} wert={aktuell.length} />
            <Kachel titel={tl.kacheln.flaeche} wert={f.flaeche(leerFlaeche)} />
            <Kachel
              titel={tl.kacheln.soll}
              wert={<MieteZelle monat={f.betrag(sollSumme)} jahr={f.jahresmiete(sollSumme)} />}
              unter={mitSoll.length < aktuell.length ? fuelle(tl.sollUnvollstaendig, { anzahl: aktuell.length - mitSoll.length }) : undefined}
              ton={mitSoll.length < aktuell.length ? "warnung" : undefined}
            />
            <Kachel
              titel={<Begriff k="Vormiete" t={t}>{tl.kacheln.vormiete}</Begriff>}
              wert={<MieteZelle monat={f.betrag(vorSumme)} jahr={f.jahresmiete(vorSumme)} />}
              unter={mitVor.length < aktuell.length ? fuelle(tl.vormieteUnvollstaendig, { anzahl: aktuell.length - mitVor.length }) : undefined}
              ton={mitVor.length < aktuell.length ? "warnung" : undefined}
            />
          </Kacheln>
          <Karte>
            {aktuell.length === 0 ? (
              <Leer>{tl.keineAktuell}</Leer>
            ) : (
              <Tabelle>
                <thead>
                  <tr>
                    <th>{tl.einheit}</th>
                    <th>{tl.nutzung}</th>
                    <th>{tl.leerSeit}</th>
                    <th className={rechts}>
                      <Begriff k="Vormiete" t={t}>{tl.vormiete}</Begriff>
                    </th>
                    <th className={rechts}>{tl.soll}</th>
                    <th className={rechts}>
                      <Begriff k="Hausdurchschnitt" t={t}>{tl.hausDurchschnitt}</Begriff>
                    </th>
                    <th className={rechts}>{tl.investitionen}</th>
                    <th>{t.notizSpalte.titel}</th>
                  </tr>
                </thead>
                <tbody>
                  {aktuell.map((x) => {
                    const e = x.einheit;
                    const seit = leerSeit(
                      e.mietverhaeltnisse.map((m) => m.ende),
                      e.staende.map((z) => ({ stichtag: z.stichtag, leer: z.leer })),
                      stichtag,
                    );
                    return (
                      <tr key={e.id}>
                        {einheitZelle(e.id)}
                        <td>
                          <NutzungsartMarke art={e.art} t={t} />
                          <div className="text-xs text-slate-500 tabular-nums">{f.flaeche(e.flaeche)}</div>
                        </td>
                        <td data-sortwert={seit?.datum ?? ""}>
                          {seit ? (
                            <>
                              {seit.art === "spaetestens" && <span className="text-xs text-slate-500">{tl.spaetestens} </span>}
                              {f.datum(seit.datum)}
                              <div className="text-xs text-slate-500">{fuelle(tl.monate, { anzahl: seit.monate })}</div>
                            </>
                          ) : (
                            <Unbekannt t={t} />
                          )}
                        </td>
                        <td className={rechts} data-sortwert={x.vormiete?.sollMiete?.toString() ?? ""}>
                          <VormieteZelle v={x.vormiete} mieterSichtbar={mieterSichtbar} t={t} f={f} />
                        </td>
                        <td className={rechts} data-sortwert={x.soll?.toString() ?? ""}>
                          {x.soll ? (
                            <>
                              <MieteZelle monat={f.betrag(x.soll)} jahr={f.jahresmiete(x.soll)} />
                              <JeM2 wert={x.sollJeM2} miete={x.soll} flaeche={e.flaeche} t={t} f={f} />
                              <Prozent wert={x.gegenVormiete} formel={tl.formelGegenVormiete} text={tl.gegenVormiete} t={t} f={f} />
                            </>
                          ) : (
                            <Unbekannt t={t} grund={tl.keineSoll} />
                          )}
                        </td>
                        <td className={rechts} data-sortwert={x.haus.jeM2?.toString() ?? ""}>
                          <HausZelle h={x.haus} stichtag={stichtag} t={t} f={f} />
                          <Prozent wert={x.gegenHaus} formel={tl.formelGegenHaus} text={tl.gegenHaus} t={t} f={f} />
                        </td>
                        {investZelle(e.id)}
                        {notizZelle(e.id)}
                      </tr>
                    );
                  })}
                </tbody>
              </Tabelle>
            )}
          </Karte>
        </>
      ) : (
        <>
          <Kacheln>
            <Kachel titel={tl.kacheln.ehemalig} wert={ehemalig.length} />
            <Kachel
              titel={tl.kacheln.dauer}
              wert={ehemalig.length ? <MitHerleitung wert={fuelle(tl.monate, { anzahl: f.zahl(dezimal(dauerSumme).dividedBy(ehemalig.length), 1) })} herleitung={{ berechnung: tl.dauerFormel }} t={t} /> : "–"}
            />
          </Kacheln>
          <Karte>
            {ehemalig.length === 0 ? (
              <Leer>{tl.keineEhemalig}</Leer>
            ) : (
              <Tabelle>
                <thead>
                  <tr>
                    <th>{tl.einheit}</th>
                    <th>{tl.nutzung}</th>
                    <th>{tl.zeitraum}</th>
                    <th className={rechts}>{tl.dauer}</th>
                    <th className={rechts}>
                      <Begriff k="Vormiete" t={t}>{tl.vormiete}</Begriff>
                    </th>
                    <th className={rechts}>{tl.neuvermietung}</th>
                    <th className={rechts}>{tl.imLeerstand}</th>
                    <th>{t.notizSpalte.titel}</th>
                  </tr>
                </thead>
                <tbody>
                  {ehemalig.map((x) => {
                    const e = x.einheit;
                    const imLeer = summeImZeitraum(daten.investitionen.get(e.id) ?? [], x.von, x.bis);
                    return (
                      <tr key={`${e.id}-${x.von}`}>
                        {einheitZelle(e.id)}
                        <td>
                          <NutzungsartMarke art={e.art} t={t} />
                          <div className="text-xs text-slate-500 tabular-nums">{f.flaeche(e.flaeche)}</div>
                        </td>
                        <td data-sortwert={x.bis}>
                          {x.vonSpaetestens ? (
                            <MitHerleitung wert={`${tl.spaetestens} ${f.datum(x.von)}`} herleitung={{ hinweis: tl.spaetestensHinweis }} t={t} />
                          ) : (
                            f.datum(x.von)
                          )}{" "}
                          – {f.datum(x.bis)}
                          <div className="text-xs text-slate-500">
                            {x.quelle === "mietvertraege" ? tl.quelleLuecke : tl.quelleMieterliste}
                            {x.listen.length > 0 && ` · ${fuelle(tl.listenHinweis, { listen: x.listen.map((l) => `${l.quelle} (${f.datum(l.stichtag)})`).join(", ") })}`}
                          </div>
                        </td>
                        <td className={rechts} data-sortwert={String(x.monate)}>
                          {fuelle(tl.monate, { anzahl: x.monate })}
                        </td>
                        <td className={rechts} data-sortwert={x.vormiete?.sollMiete?.toString() ?? ""}>
                          <VormieteZelle v={x.vormiete} mieterSichtbar={mieterSichtbar} t={t} f={f} />
                        </td>
                        <td className={rechts} data-sortwert={x.nachmiete.miete.toString()}>
                          <MitHerleitung
                            wert={<MieteZelle monat={f.betrag(x.nachmiete.miete)} jahr={f.jahresmiete(x.nachmiete.miete)} />}
                            herleitung={{
                              quelle: fuelle(tl.quelleVertrag, { mieter: mieterSichtbar ? x.nachmiete.mieter : "–", von: f.datum(x.nachmiete.beginn), bis: "" }),
                              hinweis: x.nachmiete.mieteArt === "anfangsmiete" ? tl.anfangsmiete : tl.heutigeSoll,
                            }}
                            t={t}
                            ausrichtung="rechts"
                          />
                          <div className="text-xs text-slate-500">
                            {f.datum(x.nachmiete.beginn)} · {x.nachmiete.mieteArt === "anfangsmiete" ? tl.anfangsmiete : tl.heutigeSoll.split(" (")[0]}
                          </div>
                          <JeM2 wert={x.nachmiete.jeM2} miete={x.nachmiete.miete} flaeche={e.flaeche} t={t} f={f} />
                          <Prozent wert={x.veraenderung} formel={tl.formelGegenVormiete} text={tl.gegenVormiete} t={t} f={f} />
                        </td>
                        {investZelle(e.id, f.betragGanz(imLeer.summe), imLeer.anzahl)}
                        {notizZelle(e.id)}
                      </tr>
                    );
                  })}
                </tbody>
              </Tabelle>
            )}
          </Karte>
        </>
      )}
      <Glossar begriffe={["Leerstand", "Vormiete", "Hausdurchschnitt"]} t={t} />
    </div>
  );
}
