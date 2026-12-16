import Link from "next/link";
import type { ReactNode } from "react";
import { AuswahlFilter, FilterZeile } from "@/components/auswahl-filter";
import { Bearbeitbar } from "@/components/bearbeitbar";
import { Begriff, Glossar, Hinweismarke, MitHerleitung, Unbekannt, type HerleitungDaten } from "@/components/herleitung";
import { Kachel, Kacheln, Karte, Leer, Marke, Seitenkopf, Tabelle, rechts } from "@/components/ui";
import { fuelle, texte, type Texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { bearbeitenRechte, ladeWertquellen } from "@/lib/daten/bearbeiten";
import { ladeVerkaeufe, type VerkauftesHaus } from "@/lib/daten/verkaeufe";
import { auswahlOptionen, einParam } from "@/lib/filter";
import { formatierer, type Formatierer } from "@/lib/format";
import { herleitungenBeimAufklappen } from "@/lib/herleitung-anfrage";
import { summeErgebnisse, type Ergebnis, type VerkaufLuecke } from "@/lib/verkauf";

const PFAD = "/verkaufte-haeuser";

/** Wo eine fehlende Ausgangsangabe nachgetragen wird. */
function nachtragenHref(hausId: string, l: VerkaufLuecke): string {
  if (l === "verkehrswert") return `/haeuser/${hausId}#wertentwicklung`;
  if (l === "miete") return "/import";
  return `/haeuser/${hausId}/bearbeiten${l === "kaufdatum" || l === "kaufpreis" ? "" : "#verkauf"}`;
}

/** Berechneter Wert mit ⓘ (Formel, Werte, Quellen, Stichtage) oder „unbekannt“ mit fehlender Angabe und Link. */
function Wert({ e, h, anzeige, herleitung, t }: { e: Ergebnis; h: VerkauftesHaus; anzeige: (w: NonNullable<Ergebnis["wert"]>) => ReactNode; herleitung: HerleitungDaten; t: Texte }) {
  const tv = t.verkauf;
  if (e.wert === null && e.fehlt.length)
    return (
      <MitHerleitung
        wert={<Unbekannt t={t} />}
        herleitung={{ ...herleitung, fehlt: e.fehlt.map((l) => tv.luecken[l]), nachtragen: e.fehlt.map((l) => ({ href: nachtragenHref(h.id, l), text: tv.luecken[l] })) }}
        t={t}
        ausrichtung="rechts"
      />
    );
  if (e.wert === null) return <Unbekannt t={t} />;
  return <MitHerleitung wert={anzeige(e.wert)} herleitung={herleitung} t={t} ausrichtung="rechts" />;
}

function quelle(h: VerkauftesHaus, t: Texte): string {
  return h.verkaufQuelle ?? t.verkauf.quelleVertrag;
}

function Summe({ werte, f, t, titel }: { werte: Ergebnis[]; f: Formatierer; t: Texte; titel: string }) {
  const s = summeErgebnisse(werte);
  if (s.wert === null) return <Unbekannt t={t} />;
  return (
    <MitHerleitung
      wert={
        <>
          {f.betragGanz(s.wert)}
          {s.unvollstaendig && <Hinweismarke>{t.allgemein.unvollstaendig}</Hinweismarke>}
        </>
      }
      herleitung={{ berechnung: `${titel}: ${t.verkauf.formel.summe}`, werte: [[t.verkauf.anzahlBekannt, `${s.bekannt} / ${werte.length}`]] }}
      t={t}
    />
  );
}

export default async function VerkaufteHaeuserSeite({ searchParams }: PageProps<"/verkaufte-haeuser">) {
  const kontext = await pruefeZugriff("haeuser");
  await herleitungenBeimAufklappen();
  const t = texte(kontext.mandant.sprache);
  const tv = t.verkauf;
  const f = formatierer(kontext.mandant);
  const sp = await searchParams;
  const { stichtag, haeuser: alle } = await ladeVerkaeufe(kontext);

  const gesellschaften = [...new Map(alle.map((h) => [h.gesellschaftId, h.gesellschaft])).entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, "de"));
  const jahre = [...new Set(alle.map((h) => h.eingabe.verkaufsdatum.slice(0, 4)))].sort().reverse();
  const filter = { g: gesellschaften.find((g) => g.id === einParam(sp.g))?.id, j: jahre.find((j) => j === einParam(sp.j)) };
  const haeuser = alle.filter((h) => (!filter.g || h.gesellschaftId === filter.g) && (!filter.j || h.eingabe.verkaufsdatum.startsWith(filter.j)));
  const verkauft = haeuser.filter((h) => !h.vereinbart);
  const vereinbart = haeuser.filter((h) => h.vereinbart);

  // Bearbeiten-Modus (Grundregel 3): Ausgangsdaten des Verkaufs direkt in der Liste
  const recht = bearbeitenRechte(kontext).haeuser;
  const q = await ladeWertquellen(kontext, "Haus", haeuser.map((h) => h.id));
  const hb = (h: VerkauftesHaus) => ({ tabelle: "Haus" as const, id: h.id, darf: recht, quellen: q, t, f });

  const vw = tv.werte;
  const fz = tv.formel;

  return (
    <div className="max-w-7xl space-y-6">
      <Seitenkopf titel={tv.titel} beschreibung={<>{t.seiten.verkaufteHaeuser} {fuelle(tv.stand, { datum: f.datum(stichtag) })}</>} />
      {alle.length > 0 && (
        <FilterZeile>
          {gesellschaften.length > 1 && <AuswahlFilter name="g" label={tv.filter.gesellschaft} optionen={auswahlOptionen(PFAD, filter, "g", t.listen.alleGesellschaften, gesellschaften)} />}
          {jahre.length > 1 && <AuswahlFilter name="j" label={tv.filter.jahr} optionen={auswahlOptionen(PFAD, filter, "j", tv.filter.alleJahre, jahre.map((j) => ({ id: j, name: j })))} />}
        </FilterZeile>
      )}

      {alle.length === 0 ? (
        <Leer>{tv.leer}</Leer>
      ) : (
        <>
          <Kacheln>
            <Kachel titel={tv.kacheln.anzahl} wert={verkauft.length} unter={fuelle(tv.kacheln.anzahlUnter, { datum: f.datum(stichtag) })} />
            {vereinbart.length > 0 && <Kachel titel={tv.kacheln.vereinbart} wert={vereinbart.length} unter={tv.kacheln.vereinbartUnter} />}
            <Kachel titel={tv.kacheln.erloes} wert={<Summe werte={verkauft.map((h) => ({ wert: h.eingabe.verkaufspreis, fehlt: h.eingabe.verkaufspreis ? [] : ["verkaufspreis"] }))} f={f} t={t} titel={tv.kacheln.erloes} />} unter={tv.kacheln.erloesUnter} />
            <Kachel titel={<Begriff k="Veraeusserungsergebnis" t={t}>{tv.kacheln.gewinn}</Begriff>} wert={<Summe werte={verkauft.map((h) => h.kennzahlen.gewinn)} f={f} t={t} titel={tv.kacheln.gewinn} />} unter={tv.kacheln.gewinnUnter} />
            <Kachel titel={tv.kacheln.zufluss} wert={<Summe werte={verkauft.map((h) => h.kennzahlen.zufluss)} f={f} t={t} titel={tv.kacheln.zufluss} />} unter={tv.kacheln.zuflussUnter} />
          </Kacheln>

          <Karte titel={tv.titel}>
            {haeuser.length === 0 ? (
              <Leer>{tv.leerGefiltert}</Leer>
            ) : (
              <Tabelle>
                <thead>
                  <tr>
                    <th>{tv.spalten.haus}</th>
                    <th>{tv.spalten.gesellschaft}</th>
                    <th>{tv.spalten.kaufdatum}</th>
                    <th className={rechts}>{tv.spalten.kaufpreis}</th>
                    <th>
                      <Begriff k="Uebergang" t={t}>{tv.spalten.verkaufsdatum}</Begriff>
                    </th>
                    <th className={rechts}>{tv.spalten.haltedauer}</th>
                    <th className={rechts}>{tv.spalten.verkaufspreis}</th>
                    <th className={rechts}>{tv.spalten.verkehrswert}</th>
                    <th className={rechts}>{tv.spalten.abweichung}</th>
                    <th className={rechts}>
                      <Begriff k="Verkaufsfaktor" t={t}>{tv.spalten.faktor}</Begriff>
                    </th>
                    <th className={rechts}>{tv.spalten.wertaenderung}</th>
                    <th className={rechts}>
                      <Begriff k="Veraeusserungsergebnis" t={t}>{tv.spalten.gewinn}</Begriff>
                    </th>
                    <th className={rechts}>{tv.spalten.zufluss}</th>
                    <th>{tv.spalten.kaeufer}</th>
                  </tr>
                </thead>
                <tbody>
                  {haeuser.map((h) => {
                    const e = h.eingabe;
                    const k = h.kennzahlen;
                    const kaufWerte: Array<[ReactNode, ReactNode]> = [
                      [vw.kaufpreis, e.kaufpreis ? f.betrag(e.kaufpreis) : t.allgemein.unbekannt],
                      [vw.kaufnebenkosten, e.kaufnebenkosten ? f.betrag(e.kaufnebenkosten) : t.allgemein.unbekannt],
                      [vw.investitionen, f.betrag(e.investitionen)],
                    ];
                    const verkaufWerte: Array<[ReactNode, ReactNode]> = [
                      [vw.verkaufspreis, e.verkaufspreis ? f.betrag(e.verkaufspreis) : t.allgemein.unbekannt],
                      [vw.verkaufskosten, e.verkaufskosten ? f.betrag(e.verkaufskosten) : t.allgemein.unbekannt],
                    ];
                    const stichtagVerkauf = `${vw.verkaufsdatum} ${f.datum(e.verkaufsdatum)}`;
                    return (
                      <tr key={h.id}>
                        <td className="min-w-40 whitespace-normal">
                          <Link href={`/haeuser/${h.id}`} className="font-medium hover:underline">
                            {h.bezeichnung}
                          </Link>
                          {h.ort && <div className="text-xs text-slate-500">{h.ort}</div>}
                          {h.vereinbart && (
                            <div title={tv.vereinbartHinweis}>
                              <Marke ton="warnung">{fuelle(tv.vereinbart, { datum: f.datum(e.verkaufsdatum) })}</Marke>
                            </div>
                          )}
                        </td>
                        <td className="whitespace-normal">
                          <Link href={`/gesellschaften/${h.gesellschaftId}`} className="hover:underline">
                            {h.gesellschaft}
                          </Link>
                        </td>
                        <td data-sortwert={e.kaufdatum ?? ""}>
                          <Bearbeitbar {...hb(h)} feld="kaufdatum" wert={e.kaufdatum} />
                        </td>
                        <td className={rechts} data-sortwert={e.kaufpreis?.toFixed(2) ?? ""}>
                          <Bearbeitbar {...hb(h)} feld="kaufpreis" wert={e.kaufpreis} anzeige={e.kaufpreis ? f.betragGanz(e.kaufpreis) : undefined} rechts />
                        </td>
                        <td data-sortwert={e.verkaufsdatum}>
                          <Bearbeitbar {...hb(h)} feld="verkaufsdatum" wert={e.verkaufsdatum} />
                        </td>
                        <td className={rechts} data-sortwert={k.haltedauer.wert?.toFixed(4) ?? ""}>
                          <Wert e={k.haltedauer} h={h} t={t} anzeige={(w) => fuelle(tv.jahre, { jahre: f.faktor(w, 1) })} herleitung={{ berechnung: fz.haltedauer, werte: [[vw.kaufdatum, e.kaufdatum ? f.datum(e.kaufdatum) : t.allgemein.unbekannt], [vw.verkaufsdatum, f.datum(e.verkaufsdatum)]] }} />
                        </td>
                        <td className={rechts} data-sortwert={e.verkaufspreis?.toFixed(2) ?? ""}>
                          <Bearbeitbar {...hb(h)} feld="verkaufspreis" wert={e.verkaufspreis} anzeige={e.verkaufspreis ? f.betragGanz(e.verkaufspreis) : undefined} rechts />
                        </td>
                        <td className={rechts} data-sortwert={e.verkehrswert?.wert.toFixed(2) ?? ""}>
                          {e.verkehrswert ? (
                            <MitHerleitung wert={f.betragGanz(e.verkehrswert.wert)} herleitung={{ quelle: h.verkehrswertQuelle ?? undefined, stichtag: f.datum(e.verkehrswert.stichtag) }} t={t} ausrichtung="rechts" />
                          ) : (
                            <Unbekannt t={t} grund={tv.luecken.verkehrswert} />
                          )}
                        </td>
                        <td className={rechts} data-sortwert={k.abweichungVerkehrswert.wert?.toFixed(4) ?? ""}>
                          <Wert
                            e={k.abweichungVerkehrswert}
                            h={h}
                            t={t}
                            anzeige={(w) => `${w.isPositive() && !w.isZero() ? "+" : ""}${f.prozent(w, 1)}`}
                            herleitung={{
                              berechnung: fz.abweichung,
                              werte: [verkaufWerte[0], [vw.verkehrswert, e.verkehrswert ? f.betrag(e.verkehrswert.wert) : t.allgemein.unbekannt]],
                              quelle: [quelle(h, t), h.verkehrswertQuelle].filter(Boolean).join(" · "),
                              stichtag: e.verkehrswert ? `${stichtagVerkauf} · ${vw.verkehrswert} ${f.datum(e.verkehrswert.stichtag)}` : stichtagVerkauf,
                            }}
                          />
                        </td>
                        <td className={rechts} data-sortwert={k.faktor.wert?.toFixed(4) ?? ""}>
                          <Wert
                            e={k.faktor}
                            h={h}
                            t={t}
                            anzeige={(w) => (
                              <>
                                {f.faktor(w, 1)}
                                {k.faktor.mieteUnvollstaendig && <Hinweismarke>{tv.mieteUnvollstaendig}</Hinweismarke>}
                              </>
                            )}
                            herleitung={{
                              berechnung: fz.faktor,
                              werte: [verkaufWerte[0], [vw.jnkm, k.faktor.jnkm ? f.betrag(k.faktor.jnkm) : t.allgemein.unbekannt]],
                              quelle: [quelle(h, t), h.mieteQuelle].filter(Boolean).join(" · "),
                              stichtag: e.miete ? `${stichtagVerkauf} · ${tv.mieterliste} ${f.datum(e.miete.stichtag)}` : stichtagVerkauf,
                            }}
                          />
                        </td>
                        <td className={rechts} data-sortwert={k.wertaenderungPa.wert?.toFixed(4) ?? ""}>
                          <Wert
                            e={k.wertaenderungPa}
                            h={h}
                            t={t}
                            anzeige={(w) => f.prozent(w, 1)}
                            herleitung={{ berechnung: fz.wertaenderung, werte: [kaufWerte[0], verkaufWerte[0], [t.verkauf.spalten.haltedauer, k.haltedauer.wert ? fuelle(tv.jahre, { jahre: f.faktor(k.haltedauer.wert, 2) }) : t.allgemein.unbekannt]], quelle: quelle(h, t) }}
                          />
                        </td>
                        <td className={rechts} data-sortwert={k.gewinn.wert?.toFixed(2) ?? ""}>
                          <Wert
                            e={k.gewinn}
                            h={h}
                            t={t}
                            anzeige={(w) => <span className={w.isNegative() ? "text-rose-700" : undefined}>{f.betragGanz(w)}</span>}
                            herleitung={{ berechnung: fz.gewinn, werte: [...verkaufWerte, ...kaufWerte], quelle: quelle(h, t), stichtag: stichtagVerkauf }}
                          />
                        </td>
                        <td className={rechts} data-sortwert={k.zufluss.wert?.toFixed(2) ?? ""}>
                          <Wert
                            e={k.zufluss}
                            h={h}
                            t={t}
                            anzeige={(w) => f.betragGanz(w)}
                            herleitung={{
                              berechnung: fz.zufluss,
                              werte: [
                                ...verkaufWerte,
                                [vw.kreditabloese, e.kreditabloese ? f.betrag(e.kreditabloese) : t.allgemein.unbekannt],
                                [vw.vorfaelligkeit, e.vorfaelligkeit ? f.betrag(e.vorfaelligkeit) : t.allgemein.unbekannt],
                              ],
                              quelle: quelle(h, t),
                              stichtag: stichtagVerkauf,
                            }}
                          />
                        </td>
                        <td className="min-w-32 whitespace-normal">
                          <Bearbeitbar {...hb(h)} feld="kaeufer" wert={h.kaeufer} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </Tabelle>
            )}
          </Karte>
        </>
      )}
      <p className="text-xs text-slate-500">{tv.ertraegeHinweis}</p>
      <Glossar begriffe={["Uebergang", "Veraeusserungsergebnis", "Verkaufsfaktor", "JNKM"]} t={t} />
    </div>
  );
}
