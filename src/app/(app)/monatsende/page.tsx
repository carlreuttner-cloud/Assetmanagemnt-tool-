import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { AufklappZeilen } from "@/components/aufklapp-zeile";
import { AuswahlFilter, FilterZeile } from "@/components/auswahl-filter";
import { Bearbeitbar } from "@/components/bearbeitbar";
import { Liniendiagramm } from "@/components/diagramme";
import { Begriff, Glossar, Hinweismarke, MitHerleitung, Unbekannt } from "@/components/herleitung";
import { quartalName, ReichtBis, reichweiteSatz } from "@/components/reichweite";
import { DeckungErgebnis, deckungNachtragen } from "@/components/deckung";
import { Formular } from "@/components/formular";
import { Feld, Felder, Kachel, Kacheln, Karte, Leer, Marke, Seitenkopf, Tabelle, rechts } from "@/components/ui";
import { fuelle, texte, type Texte } from "@/i18n";
import { ansichtStichtag, pruefeZugriff } from "@/lib/auth/kontext";
import { herleitungenBeimAufklappen } from "@/lib/herleitung-anfrage";
import { darf } from "@/lib/auth/rechte";
import { formatMonat, monatsanfang, monatsende, monatsNummer } from "@/lib/datum";
import { bearbeitenRechte, ladeWertquellen } from "@/lib/daten/bearbeiten";
import { ALT_GRENZE_TAGE, deckungAus, ladeGesellschaftsKonten, letzterMonat, rechneMonatsende, type MonatsZeile } from "@/lib/daten/monatsende";
import { hilfePfad } from "@/lib/datenhilfe";
import { deckungSortwert, vergleicheDeckung, type Deckung, type DeckungStufe, type ZeitraumWahl } from "@/lib/deckung";
import { hvUeberweisungErfassen } from "../haeuser/[id]/hv-aktionen";
import { DIAGRAMM_FARBEN } from "@/lib/farben";
import { auswahlOptionen, einParam, filterHref } from "@/lib/filter";
import { formatierer, type Formatierer } from "@/lib/format";
import { dezimal, type Decimal } from "@/lib/geld";
import { abgeglichen, AUSREISSER_PROZENT, ausblickZeitraum, fehlendeKreditbuchungen, istZufluss, REICHWEITE_HINWEIS_QUARTALE, reichweiteSortwert, type BewegungsArt } from "@/lib/gesellschaftskonto";
import { quartalsende, quartalVonDatum } from "@/lib/quartalszahlungen";
import { ExportDaten } from "@/components/export-daten";
import { exportMonatsende } from "@/lib/export/seiten/monatsende";
import { exportKopf } from "@/lib/export/seiten/kopf";

const PFAD = "/monatsende";
/** Auswahl: die letzten 24 Monate */
const MONATE = 24;

const monatSchluessel = (m: number) => monatsende(m).slice(0, 7);
const ausSchluessel = (text: string | undefined) => (text && /^\d{4}-\d{2}$/.test(text) ? monatsNummer(`${text}-01`) : null);

export default async function MonatsendeSeite({ searchParams }: PageProps<"/monatsende">) {
  const kontext = await pruefeZugriff("gesellschaften");
  await herleitungenBeimAufklappen();
  const t = texte(kontext.mandant.sprache);
  const tm = t.monatsende;
  const td = tm.deckung;
  const f = formatierer(kontext.mandant);
  const sp = await searchParams;
  const stichtag = ansichtStichtag(kontext);
  const standard = letzterMonat(stichtag);
  const wahl = ausSchluessel(einParam(sp.m));
  const monat = wahl !== null && wahl <= standard && wahl > standard - MONATE ? wahl : standard;
  const zeitraumWahl: ZeitraumWahl = einParam(sp.z) === "quartal" ? "quartal" : "periode";
  const filter = { m: monat === standard ? undefined : monatSchluessel(monat), g: einParam(sp.g), z: zeitraumWahl === "quartal" ? "quartal" : undefined };
  const ende = monatsende(monat);
  const z = ausblickZeitraum(monat);
  const qEnde = monatsende(z.bisMonat);

  const { liste, referenzwerte } = await ladeGesellschaftsKonten(kontext);
  const zeilen = liste
    .filter((g) => !filter.g || g.id === filter.g)
    .map((g) => rechneMonatsende(g, monat, referenzwerte))
    .sort((a, b) => kritisch(a) - kritisch(b) || a.g.name.localeCompare(b.g.name, "de"));
  const deckung = new Map(zeilen.map((x) => [x.g.id, deckungAus(x, referenzwerte, zeitraumWahl)]));
  const dk = (x: MonatsZeile) => deckung.get(x.g.id)!;
  const deckungsZeilen = [...zeilen].sort((a, b) => vergleicheDeckung(dk(a), dk(b)) || a.g.name.localeCompare(b.g.name, "de"));
  const darfHaeuser = darf(kontext.rechte, "haeuser");
  const darfHvErfassen = darf(kontext.rechte, "haeuser", "schreiben");
  const darfBearbeiten = bearbeitenRechte(kontext).gesellschaften;
  const quellen = await ladeWertquellen(kontext, "Gesellschaft", zeilen.map((x) => x.g.id));

  // Summen (unbekannte Teile machen die Summe unvollständig, nie 0)
  const summe = (w: (x: MonatsZeile) => Decimal | null | undefined) => {
    const werte = zeilen.map(w);
    const bekannt = werte.filter((x): x is Decimal => !!x);
    return { betrag: bekannt.length ? bekannt.reduce((s, x) => s.plus(x), dezimal(0)) : null, fehlt: werte.length - bekannt.length };
  };
  const sKonto = summe((x) => x.aktuell?.stand?.betrag);
  const sVeraenderung = summe((x) => x.veraenderung);
  const sHv = summe((x) => x.hv.summe.summe);
  const sErwartet = summe((x) => x.me.ausblick?.ende);
  const mitUebertrag = zeilen.filter((x) => x.me.ausblick?.ergebnis.art === "uebertrag");
  const uebertragSumme = mitUebertrag.reduce((s, x) => (x.me.ausblick?.ergebnis.art === "uebertrag" ? s.plus(x.me.ausblick.ergebnis.fehlbetrag) : s), dezimal(0));
  const kurz = zeilen.filter((x) => x.me.reichweite.art === "endet" && x.me.reichweite.quartaleBisLuecke < REICHWEITE_HINWEIS_QUARTALE);
  const abweichungen = zeilen.filter((x) => x.aktuell?.abweichung && !abgeglichen(x.aktuell.abweichung));

  // Deckung: Kacheln und Summen
  const alleD = deckungsZeilen.map(dk);
  const nach = (s: DeckungStufe) => deckungsZeilen.filter((x) => dk(x).ergebnis.stufe === s);
  const dReicht = nach("reicht");
  const dUebertrag = nach("uebertrag");
  const dEinzahlung = nach("einzahlung");
  const dUnbekannt = nach("unbekannt");
  const uebertraegeSumme = dUebertrag.reduce((s, x) => { const e = dk(x).ergebnis; return e.stufe === "uebertrag" ? s.plus(e.fehlbetrag) : s; }, dezimal(0));
  const einzahlungenSumme = dEinzahlung.reduce((s, x) => { const e = dk(x).ergebnis; return e.stufe === "einzahlung" ? s.plus(e.betrag) : s; }, dezimal(0));
  const termine = alleD.map((d) => d.zeitraum.zahltermin).filter((n): n is number => n !== null);
  const naechsterTermin = termine.length ? Math.min(...termine) : null;
  const terminDatum = naechsterTermin === null ? null : monatsende(naechsterTermin);
  const amTermin = terminDatum ? alleD.flatMap((d) => d.kredite.map((k) => ({ k, raten: k.raten.filter((r) => r.monat === terminDatum), fehlt: k.fehlt.includes(terminDatum) }))) : [];
  const terminSumme = amTermin.reduce((s, x) => x.raten.reduce((t2, r) => t2.plus(r.zins).plus(r.tilgung).plus(r.schlusszahlung), s), dezimal(0));
  const terminFehlt = amTermin.filter((x) => x.fehlt).length;
  const ersteLuecke = dUnbekannt[0] ? deckungNachtragen(dk(dUnbekannt[0]), dUnbekannt[0].g.id, t)[0] ?? null : null;
  const dSumme = (w: (d: Deckung) => Decimal | null) => {
    const werte = alleD.map(w);
    const bekannt = werte.filter((x): x is Decimal => !!x);
    return { betrag: bekannt.length ? bekannt.reduce((s, x) => s.plus(x), dezimal(0)) : null, fehlt: werte.length - bekannt.length };
  };
  const sZins = dSumme((d) => (d.faellig ? d.zins : null));
  const sTilgung = dSumme((d) => (d.faellig ? d.tilgung.plus(d.schlusszahlung) : null));
  const sUeberdeckung = dSumme((d) => d.ueberdeckung);
  const sHvVerfuegbar = dSumme((d) => (d.hv.length && d.hvFehlt.length === d.hv.length ? null : d.hvSumme));

  const monatsOptionen = Array.from({ length: MONATE }, (_, i) => standard - i).map((m) => ({
    href: filterHref(PFAD, filter, "m", m === standard ? undefined : monatSchluessel(m)),
    text: formatMonat(monatsende(m), f.sprache),
    aktiv: m === monat,
  }));
  const zeitraumOptionen = [
    { href: filterHref(PFAD, filter, "z", undefined), text: td.zeitraumPeriode, aktiv: zeitraumWahl === "periode" },
    { href: filterHref(PFAD, filter, "z", "quartal"), text: td.zeitraumQuartal, aktiv: zeitraumWahl === "quartal" },
  ];

  return (
    <div className="max-w-7xl space-y-6">
      {zeilen.length > 0 && (
        <ExportDaten
          modell={() =>
          exportMonatsende(
            {
              monat,
              wahl: zeitraumWahl,
              zeilen: deckungsZeilen.map((x) => ({ name: x.g.name, d: dk(x) })),
              filter: [filter.g ? (liste.find((g) => g.id === filter.g)?.name ?? "") : "", zeitraumWahl === "quartal" ? td.zeitraumQuartal : ""].filter(Boolean),
            },
            exportKopf(kontext),
            t,
            f,
          )}
        />
      )}
      <Seitenkopf titel={t.navigation.monatsende} beschreibung={t.seiten.monatsende} />
      <FilterZeile>
        <AuswahlFilter name="m" label={tm.monat} optionen={monatsOptionen} />
        <AuswahlFilter name="z" label={td.zeitraum} optionen={zeitraumOptionen} />
        {liste.length > 1 && <AuswahlFilter name="g" label={tm.gesellschaft} optionen={auswahlOptionen(PFAD, filter, "g", t.listen.alleGesellschaften, liste.map((g) => ({ id: g.id, name: g.name })))} />}
      </FilterZeile>
      <p className="text-sm text-slate-600">{fuelle(td.hinweis, { datum: f.datum(ende) })}</p>

      {zeilen.length === 0 ? (
        <Leer>{tm.keine}</Leer>
      ) : (
        <>
          <Kacheln>
            <Kachel titel={td.kacheln.reicht} wert={dReicht.length} unter={fuelle(td.kacheln.gesellschaften, { anzahl: dReicht.length })} ton={dReicht.length > 0 ? "gut" : undefined} />
            <Kachel
              titel={<Begriff k="Uebertrag" t={t}>{td.kacheln.uebertrag}</Begriff>}
              wert={f.betragGanz(uebertraegeSumme)}
              unter={fuelle(td.kacheln.zusammen, { anzahl: dUebertrag.length })}
              ton={dUebertrag.length > 0 ? "warnung" : undefined}
            />
            <Kachel
              titel={<Begriff k="EinzahlungNoetig" t={t}>{td.kacheln.einzahlung}</Begriff>}
              wert={f.betragGanz(einzahlungenSumme)}
              unter={fuelle(td.kacheln.zusammen, { anzahl: dEinzahlung.length })}
              ton={dEinzahlung.length > 0 ? "schlecht" : undefined}
            />
            <Kachel
              titel={<Begriff k="Zahltermin" t={t}>{td.kacheln.termin}</Begriff>}
              wert={terminDatum ? f.datum(terminDatum) : <Unbekannt t={t} />}
              unter={
                terminDatum ? (
                  <MitHerleitung
                    wert={<>{fuelle(td.kacheln.faellig, { betrag: f.betragGanz(terminSumme) })}{terminFehlt > 0 && <Hinweismarke>{fuelle(td.unvollstaendig, { anzahl: terminFehlt })}</Hinweismarke>}</>}
                    herleitung={{ berechnung: td.formeln.termin, stichtag: f.datum(terminDatum) }}
                    t={t}
                  />
                ) : undefined
              }
            />
            <Kachel
              titel={td.kacheln.unbekannt}
              wert={dUnbekannt.length}
              unter={ersteLuecke ? <Link href={ersteLuecke.href} className="underline">{fuelle(td.kacheln.ersteLuecke, { name: dUnbekannt[0].g.name })}</Link> : undefined}
            />
          </Kacheln>

          <Karte titel={td.titel}>
            <p className="mb-2 text-xs text-slate-500">{td.sortierung}</p>
            <Tabelle>
              <thead>
                <tr>
                  <th>{td.spalten.gesellschaft}</th>
                  <th>
                    <Begriff k="Zahltermin" t={t}>{td.spalten.zahltermin}</Begriff>
                  </th>
                  <th className={rechts}>{td.spalten.zins}</th>
                  <th className={rechts}>{td.spalten.tilgung}</th>
                  <th className={rechts}>{td.spalten.konto}</th>
                  <th className={rechts}>
                    <Begriff k="Ueberdeckung" t={t}>{td.spalten.ueberdeckung}</Begriff>
                  </th>
                  <th className={rechts}>
                    <Begriff k="HvVerfuegbar" t={t}>{td.spalten.hv}</Begriff>
                  </th>
                  <th>{td.spalten.ergebnis}</th>
                </tr>
              </thead>
              <tbody>
                {deckungsZeilen.map((x) => {
                  const d = dk(x);
                  const stufe = d.ergebnis.stufe;
                  return (
                    <AufklappZeilen
                      key={x.g.id}
                      id={`g-${x.g.id}`}
                      spalten={8}
                      texte={{ auf: tm.aufklappen, zu: tm.zuklappen }}
                      ton={stufe === "einzahlung" ? "schlecht" : stufe === "uebertrag" ? "warnung" : undefined}
                      erste={<span className="font-medium">{x.g.name}</span>}
                      zellen={
                        <>
                          <td data-sortwert={d.zeitraum.zahltermin === null ? "" : monatsende(d.zeitraum.zahltermin)}>
                            <ZahlterminZelle d={d} t={t} f={f} />
                          </td>
                          <td className={rechts} data-sortwert={d.faellig ? d.zins.toFixed(2) : ""}>
                            <FaelligZelle d={d} art="zins" t={t} f={f} />
                          </td>
                          <td className={rechts} data-sortwert={d.faellig ? d.tilgung.plus(d.schlusszahlung).toFixed(2) : ""}>
                            <FaelligZelle d={d} art="tilgung" t={t} f={f} />
                          </td>
                          <td className={rechts} data-sortwert={x.aktuell?.stand?.betrag.toFixed(2) ?? ""}>
                            <StandZelle x={x} t={t} f={f} />
                          </td>
                          <td className={rechts} data-sortwert={d.ueberdeckung?.toFixed(2) ?? ""}>
                            <UeberdeckungZelle d={d} t={t} f={f} />
                          </td>
                          <td className={rechts} data-sortwert={d.hv.length && d.hvFehlt.length === d.hv.length ? "" : d.hvSumme.toFixed(2)}>
                            <HvVerfuegbarZelle d={d} t={t} f={f} />
                          </td>
                          <td className="min-w-48 max-w-xs whitespace-normal" data-sortwert={deckungSortwert(d)}>
                            <DeckungErgebnis d={d} gesellschaftId={x.g.id} t={t} f={f} />
                          </td>
                        </>
                      }
                      detail={
                        <div className="space-y-6">
                          <DeckungDetail x={x} d={d} t={t} f={f} darfHaeuser={darfHaeuser} darfHvErfassen={darfHvErfassen} stichtag={stichtag} />
                          <div>
                            <h3 className="px-2 text-sm font-semibold">{td.ausblickTitel}</h3>
                            <Detail x={x} t={t} f={f} darfHaeuser={darfHaeuser} darfBearbeiten={darfBearbeiten} quellen={quellen} />
                          </div>
                        </div>
                      }
                    />
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="font-medium">
                  <td>{fuelle(td.summe, { anzahl: zeilen.length })}</td>
                  <td />
                  <DeckungSummenZelle s={sZins} t={t} f={f} />
                  <DeckungSummenZelle s={sTilgung} t={t} f={f} />
                  <DeckungSummenZelle s={sKonto} t={t} f={f} />
                  <DeckungSummenZelle s={sUeberdeckung} t={t} f={f} mitVorzeichen />
                  <DeckungSummenZelle s={sHvVerfuegbar} t={t} f={f} />
                  <td className="whitespace-normal">
                    {dEinzahlung.length > 0 && <Marke ton="schlecht">{fuelle(td.einzahlungSumme, { betrag: f.betragGanz(einzahlungenSumme) })}</Marke>}{" "}
                    {dUebertrag.length > 0 && <Marke ton="warnung">{fuelle(tm.uebertragNoetig, { betrag: f.betragGanz(uebertraegeSumme) })}</Marke>}
                  </td>
                </tr>
              </tfoot>
            </Tabelle>
          </Karte>

          <Karte titel={td.zweiteKarte} anfangsZu>
            <p className="mb-3 text-sm text-slate-600">{td.zweiteHinweis}</p>
            <p className="mb-3 text-xs text-slate-500">{fuelle(tm.hinweis, { von: f.datum(monatsanfang(z.vonMonat)), bis: f.datum(qEnde), tage: ALT_GRENZE_TAGE })}</p>
            <div className="mb-4">
              <Kacheln>
                <Kachel
                  titel={fuelle(tm.kacheln.konten, { datum: f.datum(ende) })}
                  wert={sKonto.betrag ? f.betragGanz(sKonto.betrag) : <Unbekannt t={t} />}
                  unter={sVeraenderung.betrag ? `${tm.veraenderung}: ${vorzeichen(f, sVeraenderung.betrag)}` : undefined}
                />
                <Kachel titel={fuelle(tm.kacheln.hv, { datum: f.datum(ende) })} wert={sHv.betrag ? f.betragGanz(sHv.betrag) : <Unbekannt t={t} />} unter={sHv.fehlt ? tm.unvollstaendig : undefined} />
                <Kachel
                  titel={<Begriff k="Uebertrag" t={t}>{tm.kacheln.uebertrag}</Begriff>}
                  wert={f.betragGanz(uebertragSumme)}
                  unter={fuelle(tm.kacheln.uebertragUnter, { anzahl: mitUebertrag.length })}
                  ton={mitUebertrag.length > 0 ? "warnung" : undefined}
                />
                <Kachel titel={fuelle(tm.kacheln.reichweite, { anzahl: REICHWEITE_HINWEIS_QUARTALE })} wert={kurz.length} ton={kurz.length > 0 ? "warnung" : undefined} />
                <Kachel titel={<Begriff k="Kontoabgleich" t={t}>{tm.kacheln.abweichungen}</Begriff>} wert={abweichungen.length} ton={abweichungen.length > 0 ? "warnung" : undefined} />
              </Kacheln>
            </div>
            <p className="mb-2 text-xs text-slate-500">{tm.kritischZuerst}</p>
            <Tabelle>
              <thead>
                <tr>
                  <th>{tm.gesellschaft}</th>
                  <th className={rechts}>
                    <Begriff k="Kontoabgleich" t={t}>{fuelle(tm.standMonatsende, { datum: f.datum(ende) })}</Begriff>
                  </th>
                  <th className={rechts}>{tm.veraenderung}</th>
                  <th className={rechts}>
                    <Begriff k="HvKonto" t={t}>{tm.hvKonten}</Begriff>
                  </th>
                  <th className={rechts}>
                    <Begriff k="Ausblick" t={t}>{fuelle(tm.erwartet, { datum: f.datum(qEnde) })}</Begriff>
                  </th>
                  <th>
                    <Begriff k="Uebertrag" t={t}>{fuelle(tm.ergebnis, { datum: f.datum(qEnde) })}</Begriff>
                  </th>
                  <th>
                    <Begriff k="Reichweite" t={t}>{tm.reichtBis}</Begriff>
                  </th>
                </tr>
              </thead>
              <tbody>
                {zeilen.map((x) => (
                  <tr key={x.g.id} className={x.me.ausblick?.ergebnis.art === "uebertrag" ? "bg-amber-50/40" : undefined}>
                    <td>
                      <Link href={`#g-${x.g.id}`} className="font-medium hover:underline">
                        {x.g.name}
                      </Link>
                    </td>
                    <td className={rechts} data-sortwert={x.aktuell?.stand?.betrag.toFixed(2) ?? ""}>
                      <StandZelle x={x} t={t} f={f} />
                    </td>
                    <td className={rechts} data-sortwert={x.veraenderung?.toFixed(2) ?? ""}>
                      {x.veraenderung ? (
                        <MitHerleitung
                          wert={<span className={x.veraenderung.isNegative() ? "text-red-700" : undefined}>{vorzeichen(f, x.veraenderung)}</span>}
                          herleitung={{
                            berechnung: tm.formelVeraenderung,
                            werte: [
                              [tm.zufluesse, f.betrag(x.aktuell!.zufluesse)],
                              [tm.abfluesse, f.betrag(x.aktuell!.abfluesse)],
                            ],
                          }}
                          t={t}
                          ausrichtung="rechts"
                        />
                      ) : (
                        <Unbekannt t={t} ausrichtung="rechts" />
                      )}
                    </td>
                    <td className={rechts} data-sortwert={x.hv.summe.summe?.toFixed(2) ?? ""}>
                      <HvZelle x={x} t={t} f={f} />
                    </td>
                    <td className={rechts} data-sortwert={x.me.ausblick?.ende?.toFixed(2) ?? ""}>
                      <ErwartetZelle x={x} t={t} f={f} />
                    </td>
                    <td className="min-w-52 max-w-xs whitespace-normal" data-sortwert={String(-kritisch(x))}>
                      <ErgebnisZelle x={x} t={t} f={f} />
                    </td>
                    <td data-sortwert={reichweiteSortwert(x.me.reichweite)?.toString() ?? ""}>
                      <ReichtBis s={x.me.reichweite} t={t} />
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-medium">
                  <td>{fuelle(tm.summe, { anzahl: zeilen.length })}</td>
                  <SummenZelle s={sKonto} t={t} f={f} />
                  <SummenZelle s={sVeraenderung} t={t} f={f} mitVorzeichen />
                  <SummenZelle s={sHv} t={t} f={f} />
                  <SummenZelle s={sErwartet} t={t} f={f} />
                  <td>{mitUebertrag.length > 0 && <Marke ton="schlecht">{fuelle(tm.uebertragNoetig, { betrag: f.betragGanz(uebertragSumme) })}</Marke>}</td>
                  <td />
                </tr>
              </tfoot>
            </Tabelle>
            <p className="mt-2 text-xs text-slate-500">{tm.ohneSchlusszahlung}</p>
          </Karte>
          <Glossar begriffe={["Zahltermin", "Ueberdeckung", "HvVerfuegbar", "MindestbestandHv", "EinzahlungNoetig", "Kapitaldienst", "Uebertrag", "HvKonto", "Kontoabgleich", "Ausblick", "Zufluss", "Reichweite"]} t={t} />
        </>
      )}
    </div>
  );
}

function DeckungSummenZelle({ s, t, f, mitVorzeichen = false }: { s: { betrag: Decimal | null; fehlt: number }; t: Texte; f: Formatierer; mitVorzeichen?: boolean }) {
  return (
    <td className={rechts}>
      {s.betrag ? <span className={mitVorzeichen && s.betrag.isNegative() ? "text-red-700" : undefined}>{mitVorzeichen ? vorzeichen(f, s.betrag) : f.betrag(s.betrag)}</span> : <Unbekannt t={t} />}
      {s.fehlt > 0 && s.betrag && (
        <div className="text-xs">
          <Hinweismarke>{fuelle(t.monatsende.deckung.unvollstaendig, { anzahl: s.fehlt })}</Hinweismarke>
        </div>
      )}
    </td>
  );
}

function ZahlterminZelle({ d, t, f }: { d: Deckung; t: Texte; f: Formatierer }) {
  const td = t.monatsende.deckung;
  const z = d.zeitraum;
  if (z.zahltermin === null) return <span className="text-xs text-slate-500">{td.keinTermin}</span>;
  const bis = monatsende(z.bisMonat);
  return (
    <div>
      <div className="tabular-nums">{f.datum(monatsende(z.zahltermin))}</div>
      <div className="text-xs text-slate-500">
        {z.periode && td.periode[z.periode]}
        {z.bisQuartalsende ? ` · ${fuelle(td.bisQuartalsende, { datum: f.datum(bis) })}` : z.bisMonat !== z.zahltermin ? ` · ${fuelle(td.bisDatum, { datum: f.datum(bis) })}` : ""}
      </div>
    </div>
  );
}

function FaelligZelle({ d, art, t, f }: { d: Deckung; art: "zins" | "tilgung"; t: Texte; f: Formatierer }) {
  const td = t.monatsende.deckung;
  if (d.zeitraum.zahltermin === null && d.kredite.length === 0) return <span className="text-slate-500">–</span>;
  if (!d.faellig) {
    const fehlt = d.kredite.filter((k) => k.fehlt.length > 0);
    return (
      <MitHerleitung
        wert={<Unbekannt t={t} grund={fuelle(td.unbekanntRate, { kredite: fehlt.map((k) => k.bezeichnung).join(", ") })} />}
        herleitung={{
          fehlt: fehlt.map((k) => `${k.bezeichnung}: ${fuelle(td.rateFehlt, { grund: k.grund ? td.grund[k.grund] : t.allgemein.unbekannt })}`),
          nachtragen: fehlt.map((k) => ({ href: `/gesellschaften/kredite/${k.kreditId}`, text: `${td.nachtragenKredit}: ${k.bezeichnung}` })),
        }}
        t={t}
        ausrichtung="rechts"
      />
    );
  }
  const wert = art === "zins" ? d.zins : d.tilgung.plus(d.schlusszahlung);
  const werte = d.kredite.map((k): [ReactNode, ReactNode] => [k.bezeichnung, art === "zins" ? f.betrag(k.zins) : `${f.betrag(k.tilgung)}${k.schlusszahlung.isZero() ? "" : ` + ${td.werte.schluss} ${f.betrag(k.schlusszahlung)}`}`]);
  return (
    <div>
      <MitHerleitung
        wert={f.betrag(wert)}
        herleitung={{
          berechnung: fuelle(td.formeln.faellig, { von: f.datum(monatsanfang(d.zeitraum.monat + 1)), bis: f.datum(monatsende(d.zeitraum.bisMonat)) }),
          werte,
          quelle: [...new Set(d.kredite.flatMap((k) => k.raten.map((r) => (r.quelle ? td.herkunft[r.quelle] : null))).filter(Boolean))].join(", ") || undefined,
          stichtag: f.datum(d.zeitraum.ende),
          hinweis: d.kredite.some((k) => k.raten.some((r) => r.annahme)) ? tmo(t).nachZinsbindung : undefined,
        }}
        t={t}
        ausrichtung="rechts"
      />
      {art === "tilgung" && d.schlusszahlung.greaterThan(0) && (
        <div className="text-xs">
          <Hinweismarke>{td.werte.schluss}</Hinweismarke>
        </div>
      )}
    </div>
  );
}

const tmo = (t: Texte) => t.monatsende;

function UeberdeckungZelle({ d, t, f }: { d: Deckung; t: Texte; f: Formatierer }) {
  const td = t.monatsende.deckung;
  if (d.ergebnis.stufe === "keineRate") return <span className="text-slate-500">–</span>;
  if (!d.ueberdeckung) return <Unbekannt t={t} grund={!d.konto ? td.unbekanntKonto : undefined} ausrichtung="rechts" />;
  return (
    <MitHerleitung
      wert={<span className={d.ueberdeckung.isNegative() ? "font-medium text-red-700" : undefined}>{vorzeichen(f, d.ueberdeckung)}</span>}
      herleitung={{
        berechnung: td.formeln.ueberdeckung,
        werte: [
          [td.werte.konto, `${f.betrag(d.konto!.betrag)} (${d.konto!.art === "belegt" ? t.monatsende.belegt : t.monatsende.berechnet})`],
          [td.werte.faellig, `−${f.betrag(d.faellig)}`],
        ],
        stichtag: f.datum(d.zeitraum.ende),
      }}
      t={t}
      ausrichtung="rechts"
    />
  );
}

function hvWerte(d: Deckung, t: Texte, f: Formatierer): Array<[ReactNode, ReactNode]> {
  const w = t.monatsende.deckung.werte;
  return d.hv.map((k): [ReactNode, ReactNode] => [
    k.haus,
    k.stand
      ? [
          `${w.stand} ${f.betrag(k.stand.betrag)} (${f.datum(k.stand.stichtag)})`,
          k.schonUeberwiesen.isZero() ? null : `− ${w.schonUeberwiesen} ${f.betrag(k.schonUeberwiesen)}`,
          `− ${w.mindest} ${k.mindestbestand ? f.betrag(k.mindestbestand) : w.nichtFestgelegt}`,
          `= ${w.verfuegbar} ${f.betrag(k.verfuegbar)}`,
          k.stand.kautionen ? `${w.kautionen}: ${f.betrag(k.stand.kautionen)}` : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : t.allgemein.unbekannt,
  ]);
}

function HvVerfuegbarZelle({ d, t, f }: { d: Deckung; t: Texte; f: Formatierer }) {
  const td = t.monatsende.deckung;
  if (d.hv.length === 0)
    return (
      <span className="text-slate-500" title={tmo(t).keineHvKonten}>
        –
      </span>
    );
  if (d.hvFehlt.length === d.hv.length) return <Unbekannt t={t} grund={t.hvKonten.keinStand} ausrichtung="rechts" />;
  return (
    <div>
      <MitHerleitung
        wert={f.betrag(d.hvSumme)}
        herleitung={{
          berechnung: td.formeln.hv,
          werte: hvWerte(d, t, f),
          stichtag: f.datum(d.zeitraum.ende),
          fehlt: d.hvFehlt.length ? d.hvFehlt : undefined,
          nachtragen: d.hv.filter((k) => !k.stand).map((k) => ({ href: `/haeuser/${k.hausId}#hv-konten`, text: `${td.nachtragenHv}: ${k.haus}` })),
        }}
        t={t}
        ausrichtung="rechts"
      />
      {(d.hvFehlt.length > 0 || d.veraltet.length > 0) && (
        <div className="text-xs">
          {d.hvFehlt.length > 0 && <Hinweismarke>{fuelle(tmo(t).ohneStand, { anzahl: d.hvFehlt.length })}</Hinweismarke>}
          {d.veraltet.length > 0 && <Hinweismarke>{fuelle(tmo(t).alt, { tage: ALT_GRENZE_TAGE })}</Hinweismarke>}
        </div>
      )}
    </div>
  );
}

/** Aufgeklappt: fällige Raten je Kredit und HV-Konten mit Übertragsvorschlag. */
function DeckungDetail({ x, d, t, f, darfHaeuser, darfHvErfassen, stichtag }: { x: MonatsZeile; d: Deckung; t: Texte; f: Formatierer; darfHaeuser: boolean; darfHvErfassen: boolean; stichtag: string }) {
  const td = t.monatsende.deckung;
  const e = d.ergebnis;
  const vorschlag = new Map((e.stufe === "uebertrag" || e.stufe === "einzahlung" || e.stufe === "unbekannt" ? e.uebertraege : []).map((u) => [u.hvKontoId, u.betrag]));
  const raten = d.kredite.flatMap((k) => k.raten.map((r) => ({ k, r })));
  return (
    <div className="grid gap-6 p-2 text-sm">
      <section>
        <h3 className="mb-1 font-medium">{fuelle(td.ratenTitel, { von: f.datum(monatsanfang(d.zeitraum.monat + 1)), bis: f.datum(monatsende(d.zeitraum.bisMonat)) })}</h3>
        {raten.length === 0 && d.kredite.every((k) => k.fehlt.length === 0) ? (
          <p className="text-xs text-slate-500">{td.keineRaten}</p>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{td.raten.kredit}</th>
                <th>{td.raten.zahlweise}</th>
                <th>{td.raten.faellig}</th>
                <th className={rechts}>{td.raten.zins}</th>
                <th className={rechts}>{td.raten.tilgung}</th>
                <th className={rechts}>{td.raten.summe}</th>
                <th>{td.raten.herkunft}</th>
              </tr>
            </thead>
            <tbody>
              {raten.map(({ k, r }) => (
                <tr key={`${k.kreditId}-${r.monat}`}>
                  <td>
                    <Link href={`/gesellschaften/kredite/${k.kreditId}`} className="hover:underline">
                      {k.bezeichnung}
                    </Link>
                  </td>
                  <td>{td.zahlweise[k.zahlweise]}</td>
                  <td data-sortwert={r.monat}>{f.datum(r.monat)}</td>
                  <td className={rechts} data-sortwert={r.zins.toFixed(2)}>{f.betrag(r.zins)}</td>
                  <td className={rechts} data-sortwert={r.tilgung.plus(r.schlusszahlung).toFixed(2)}>
                    {f.betrag(r.tilgung)}
                    {r.schlusszahlung.greaterThan(0) && (
                      <div className="text-xs">
                        + {td.werte.schluss} {f.betrag(r.schlusszahlung)}
                      </div>
                    )}
                  </td>
                  <td className={rechts} data-sortwert={r.zins.plus(r.tilgung).plus(r.schlusszahlung).toFixed(2)}>{f.betrag(r.zins.plus(r.tilgung).plus(r.schlusszahlung))}</td>
                  <td className="text-xs">
                    {r.quelle ? td.herkunft[r.quelle] : ""}
                    {r.annahme && <Hinweismarke>{td.annahme}</Hinweismarke>}
                  </td>
                </tr>
              ))}
              {d.kredite
                .filter((k) => k.fehlt.length > 0)
                .flatMap((k) =>
                  k.fehlt.map((m) => (
                    <tr key={`${k.kreditId}-f-${m}`}>
                      <td>
                        <Link href={`/gesellschaften/kredite/${k.kreditId}`} className="hover:underline">
                          {k.bezeichnung}
                        </Link>
                      </td>
                      <td>{td.zahlweise[k.zahlweise]}</td>
                      <td data-sortwert={m}>{f.datum(m)}</td>
                      <td className={rechts} data-sortwert="">
                        <Unbekannt t={t} />
                      </td>
                      <td className={rechts} data-sortwert="">
                        <Unbekannt t={t} />
                      </td>
                      <td className={rechts} data-sortwert="">
                        <Unbekannt t={t} />
                      </td>
                      <td className="text-xs text-amber-800">{fuelle(td.rateFehlt, { grund: k.grund ? td.grund[k.grund] : t.allgemein.unbekannt })}</td>
                    </tr>
                  )),
                )}
            </tbody>
          </Tabelle>
        )}
        {d.spaeter.length > 0 && (
          <ul className="mt-2 space-y-0.5 text-xs text-slate-600">
            {d.spaeter.map((s) => (
              <li key={s.kreditId}>{fuelle(td.spaeter[s.zahlweise as "HALBJAEHRLICH" | "JAEHRLICH"], { datum: f.datum(s.monat), betrag: s.betrag ? f.betrag(s.betrag) : t.allgemein.unbekannt, kredit: s.bezeichnung })}</li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <h3 className="mb-1 font-medium">
          <Begriff k="HvVerfuegbar" t={t}>{td.hvTitel}</Begriff>
        </h3>
        {d.hv.length === 0 ? (
          <p className="text-xs text-slate-500">{td.keineHv}</p>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{td.hvSpalten.haus}</th>
                <th className={rechts}>{td.hvSpalten.stand}</th>
                <th>{td.hvSpalten.stichtag}</th>
                <th className={rechts}>
                  <Begriff k="MindestbestandHv" t={t}>{td.hvSpalten.mindest}</Begriff>
                </th>
                <th className={rechts}>{td.hvSpalten.verfuegbar}</th>
                <th className={rechts}>
                  <Begriff k="Uebertrag" t={t}>{td.hvSpalten.vorschlag}</Begriff>
                </th>
              </tr>
            </thead>
            <tbody>
              {d.hv.map((k) => {
                const betrag = vorschlag.get(k.hvKontoId) ?? null;
                return (
                  <tr key={k.hvKontoId}>
                    <td>
                      {darfHaeuser ? (
                        <Link href={`/haeuser/${k.hausId}#hv-konten`} className="hover:underline">
                          {k.haus}
                        </Link>
                      ) : (
                        k.haus
                      )}
                      {k.stand?.kautionen && <div className="text-xs text-slate-500">{`${td.werte.kautionen}: ${f.betrag(k.stand.kautionen)}`}</div>}
                    </td>
                    <td className={rechts} data-sortwert={k.stand?.betrag.toFixed(2) ?? ""}>
                      {k.stand ? <MitHerleitung wert={f.betrag(k.stand.betrag)} herleitung={{ quelle: k.stand.quelle, stichtag: f.datum(k.stand.stichtag) }} t={t} ausrichtung="rechts" /> : <Unbekannt t={t} grund={t.hvKonten.keinStand} />}
                    </td>
                    <td data-sortwert={k.stand?.stichtag ?? ""}>
                      {k.stand ? f.datum(k.stand.stichtag) : ""}
                      {k.veraltet && <Hinweismarke>{fuelle(tmo(t).alt, { tage: ALT_GRENZE_TAGE })}</Hinweismarke>}
                    </td>
                    <td className={rechts} data-sortwert={k.mindestbestand?.toFixed(2) ?? ""}>
                      {k.mindestbestand ? (
                        f.betrag(k.mindestbestand)
                      ) : (
                        <Link href={hilfePfad({ feld: "mindestbestandHv", id: k.hausId })} className="text-xs text-teal-700 hover:underline">
                          {td.werte.nichtFestgelegt}
                        </Link>
                      )}
                    </td>
                    <td className={rechts} data-sortwert={k.verfuegbar?.toFixed(2) ?? ""}>
                      {k.verfuegbar ? (
                        <MitHerleitung wert={f.betrag(k.verfuegbar)} herleitung={{ berechnung: td.formeln.hv, werte: hvWerte({ ...d, hv: [k] }, t, f) }} t={t} ausrichtung="rechts" />
                      ) : (
                        <Unbekannt t={t} ausrichtung="rechts" />
                      )}
                    </td>
                    <td className={rechts} data-sortwert={betrag?.toFixed(2) ?? ""}>
                      {betrag ? <span className="font-medium">{f.betrag(betrag)}</span> : <span className="text-slate-500">–</span>}
                      {betrag && darfHvErfassen && (
                        <details className="mt-1 text-left">
                          <summary className="cursor-pointer text-xs text-teal-700 hover:underline">{td.erledigt}</summary>
                          <div className="mt-2 w-72">
                            <Formular aktion={hvUeberweisungErfassen.bind(null, k.hvKontoId)} absenden={td.erledigt} zuruecksetzen>
                              <p className="text-xs text-slate-500">{td.erledigtHinweis}</p>
                              <Felder>
                                <Feld name="datum" label={t.hvKonten.datum} typ="date" wert={stichtag} pflicht />
                                <Feld name="betrag" label={t.hvKonten.betrag} inputMode="decimal" wert={f.zahl(betrag, 2)} pflicht />
                                <Feld name="verwendungszweck" label={t.hvKonten.verwendungszweck} wert={`${td.gesellschaftsTitel} ${x.g.name}`} breit />
                                <Feld name="quelle" label={t.hvKonten.quelle} hinweis={t.hvKonten.quelleHinweis} breit />
                              </Felder>
                            </Formular>
                          </div>
                        </details>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Tabelle>
        )}
      </section>
    </div>
  );
}

/** Sortierung „kritisch zuerst“: Übertrag (größter zuerst), dann kürzeste Reichweite, dann kleinster Puffer, unbekannt am Ende. */
function kritisch(x: MonatsZeile): number {
  const e = x.me.ausblick?.ergebnis;
  if (e?.art === "uebertrag") return -1e13 - e.fehlbetrag.toNumber();
  const r = reichweiteSortwert(x.me.reichweite);
  if (r === null || !e) return 1e13;
  return r * 1e11 + (e.art === "reicht" ? e.puffer.toNumber() : 0);
}

const vorzeichen = (f: Formatierer, w: Decimal) => (w.isNegative() ? f.betrag(w) : `+${f.betrag(w)}`);

function SummenZelle({ s, t, f, mitVorzeichen = false }: { s: { betrag: Decimal | null; fehlt: number }; t: Texte; f: Formatierer; mitVorzeichen?: boolean }) {
  return (
    <td className={rechts}>
      {s.betrag ? (mitVorzeichen ? vorzeichen(f, s.betrag) : f.betrag(s.betrag)) : <Unbekannt t={t} />}
      {s.fehlt > 0 && s.betrag && <Hinweismarke>{t.monatsende.unvollstaendig}</Hinweismarke>}
    </td>
  );
}

function StandZelle({ x, t, f }: { x: MonatsZeile; t: Texte; f: Formatierer }) {
  const tm = t.monatsende;
  const a = x.aktuell;
  if (!a?.stand)
    return (
      <MitHerleitung
        wert={<Unbekannt t={t} grund={tm.unbekanntKonto} />}
        herleitung={{ fehlt: [tm.unbekanntKonto, ...(a?.fehlendeKonten ?? [])], nachtragen: [{ href: `/gesellschaftskonten?g=${x.g.id}`, text: tm.kontoNachtragen }] }}
        t={t}
        ausrichtung="rechts"
      />
    );
  const werte: Array<[ReactNode, ReactNode]> = [];
  if (a.anfang) werte.push([tm.anfang, `${f.betrag(a.anfang.betrag)} (${a.anfang.art === "belegt" ? tm.belegt : tm.berechnet})`]);
  werte.push([tm.zufluesse, f.betrag(a.zufluesse)], [tm.abfluesse, f.betrag(a.abfluesse)]);
  if (a.berechnet) werte.push([tm.endeBerechnet, f.betrag(a.berechnet)]);
  if (a.belegt) werte.push([tm.endeBelegt, f.betrag(a.belegt.betrag)]);
  if (a.abweichung && !abgeglichen(a.abweichung)) werte.push([<Begriff key="a" k="Kontoabgleich" t={t}>{t.gesellschaftskonto.abweichung}</Begriff>, vorzeichen(f, a.abweichung)]);
  return (
    <div>
      <MitHerleitung
        wert={f.betrag(a.stand.betrag)}
        herleitung={{
          berechnung: tm.formelStand,
          werte,
          quelle: a.belegt ? a.belegt.quellen.join("; ") : tm.berechnetHinweis,
          stichtag: a.belegt ? (a.belegt.vonStichtag === a.belegt.stichtag ? f.datum(a.belegt.stichtag) : `${f.datum(a.belegt.vonStichtag)} – ${f.datum(a.belegt.stichtag)}`) : f.datum(a.ende),
          fehlt: a.fehlendeKonten.length ? a.fehlendeKonten : undefined,
        }}
        t={t}
        ausrichtung="rechts"
      />
      <div className="text-xs">
        {a.stand.art === "berechnet" ? (
          <Hinweismarke>{tm.berechnet}</Hinweismarke>
        ) : a.abweichung && !abgeglichen(a.abweichung) ? (
          <Hinweismarke>{fuelle(tm.abweichung, { betrag: vorzeichen(f, a.abweichung) })}</Hinweismarke>
        ) : a.abweichung ? (
          <span className="text-slate-500">{tm.abgeglichen}</span>
        ) : null}
      </div>
    </div>
  );
}

function HvZelle({ x, t, f }: { x: MonatsZeile; t: Texte; f: Formatierer }) {
  const tm = t.monatsende;
  const s = x.hv.summe;
  if (x.hv.konten.length === 0 || s.summe === null) return <Unbekannt t={t} grund={t.hvKonten.keinStand} ausrichtung="rechts" />;
  return (
    <div>
      <MitHerleitung
        wert={f.betrag(s.summe)}
        herleitung={{
          berechnung: tm.formelHv,
          stichtag: s.vonStichtag === s.bisStichtag ? f.datum(s.bisStichtag) : `${f.datum(s.vonStichtag)} – ${f.datum(s.bisStichtag)}`,
          fehlt: s.ohneStand > 0 ? x.hv.konten.filter((k) => !k.stand).map((k) => k.haus) : undefined,
        }}
        t={t}
        ausrichtung="rechts"
      />
      {(s.ohneStand > 0 || s.veraltet > 0) && (
        <div className="text-xs">
          {s.ohneStand > 0 && <Hinweismarke>{fuelle(tm.ohneStand, { anzahl: s.ohneStand })}</Hinweismarke>}
          {s.veraltet > 0 && <Hinweismarke>{fuelle(tm.alt, { tage: ALT_GRENZE_TAGE })}</Hinweismarke>}
        </div>
      )}
    </div>
  );
}

function ErwartetZelle({ x, t, f }: { x: MonatsZeile; t: Texte; f: Formatierer }) {
  const tm = t.monatsende;
  const a = x.me.ausblick;
  if (!a || a.ende === null) return <Unbekannt t={t} grund={x.me.reichweite.art === "unbekannt" && x.me.reichweite.grund === "zufluss" ? tm.unbekanntZufluss : tm.unbekanntKonto} ausrichtung="rechts" />;
  return (
    <div>
      <MitHerleitung
        wert={<span className={a.ende.isNegative() ? "text-red-700" : undefined}>{f.betrag(a.ende)}</span>}
        herleitung={{
          berechnung: tm.formelErwartet,
          werte: [
            [tm.standMonatsende.replace("{datum}", f.datum(monatsende(x.monat))), f.betrag(x.me.start!.betrag)],
            [tm.erwarteteHv, `+${f.betrag(a.hv)}`],
            ...(a.einnahmen.isZero() ? [] : ([[tm.einnahmen, `+${f.betrag(a.einnahmen)}`]] as Array<[ReactNode, ReactNode]>)),
            [tm.zinsen, `−${f.betrag(a.zins)}`],
            [tm.tilgung, `−${f.betrag(a.tilgung)}`],
            ...[...a.ausgaben].map(([art, w]): [ReactNode, ReactNode] => [`${tm.arten[art]} (${w.herkunft === "plan" ? tm.plan : tm.durchschnitt})`, `−${f.betrag(w.betrag)}`]),
          ],
          stichtag: f.datum(quartalsende(a.quartal)),
          hinweis: [a.unvollstaendig ? tm.kapitaldienstLuecke : null, a.annahme ? tm.nachZinsbindung : null, a.schlusszahlung.isZero() ? null : fuelle(tm.schlusszahlung, { betrag: f.betragGanz(a.schlusszahlung) })].filter(Boolean).join(" · ") || undefined,
        }}
        t={t}
        ausrichtung="rechts"
      />
      {(a.unvollstaendig || a.annahme) && (
        <div className="text-xs">
          {a.unvollstaendig && <Hinweismarke>{tm.unvollstaendig}</Hinweismarke>}
          {a.annahme && <Hinweismarke>{tm.annahme}</Hinweismarke>}
        </div>
      )}
    </div>
  );
}

function ErgebnisZelle({ x, t, f }: { x: MonatsZeile; t: Texte; f: Formatierer }) {
  const tm = t.monatsende;
  const a = x.me.ausblick;
  if (!a) return <Unbekannt t={t} grund={x.me.reichweite.art === "unbekannt" && x.me.reichweite.grund === "zufluss" ? tm.unbekanntZufluss : tm.unbekanntKonto} />;
  const e = a.ergebnis;
  const herleitung = {
    berechnung: tm.formelErgebnis,
    werte: a.monate.map((m): [ReactNode, ReactNode] => [f.datum(m.ende), f.betrag(m.bestand)]),
  };
  if (e.art === "reicht")
    return (
      <div>
        <Marke ton="gut">{tm.reicht}</Marke> <MitHerleitung wert={fuelle(tm.puffer, { betrag: f.betragGanz(e.puffer) })} herleitung={herleitung} t={t} />
        {a.tiefster && <div className="text-xs text-slate-500">{fuelle(tm.pufferHinweis, { datum: f.datum(a.tiefster.ende) })}</div>}
      </div>
    );
  if (e.art === "unbekannt") return <Unbekannt t={t} />;
  return (
    <div>
      <Marke ton="schlecht">
        <MitHerleitung wert={fuelle(tm.uebertragNoetig, { betrag: f.betragGanz(e.fehlbetrag) })} herleitung={herleitung} t={t} />
      </Marke>
      <ul className="mt-1 space-y-0.5 text-xs">
        {e.uebertraege.map((u) => (
          <li key={u.hvKontoId}>
            <MitHerleitung wert={fuelle(tm.uebertrag, { haus: u.haus, betrag: f.betragGanz(u.betrag) })} herleitung={{ werte: [[t.hvKonten.stand, `${f.betrag(u.stand)} (${f.datum(u.stichtag)})`]] }} t={t} />
          </li>
        ))}
        {e.uebertraege.length === 0 && <li className="text-slate-500">{tm.keinUebertrag}</li>}
        {e.rest.greaterThan(0) && e.uebertraege.length > 0 && <li className="text-red-700">{fuelle(tm.uebertragRest, { betrag: f.betragGanz(e.rest) })}</li>}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Aufgeklappte Zeile

function Detail({
  x,
  t,
  f,
  darfHaeuser,
  darfBearbeiten,
  quellen,
}: {
  x: MonatsZeile;
  t: Texte;
  f: Formatierer;
  darfHaeuser: boolean;
  darfBearbeiten: boolean;
  quellen: Awaited<ReturnType<typeof ladeWertquellen>>;
}) {
  const tm = t.monatsende;
  const a = x.aktuell;
  const name = quartalName(t);
  const fehlend = fehlendeKreditbuchungen(x.g.kredite, [], monatsende(x.monat + 1), x.monat, x.monat);
  const jeArt = a ? [...a.jeArt].sort(([p], [q]) => Number(istZufluss(q)) - Number(istZufluss(p))) : [];
  const ausschuettungenMonat = x.g.ausschuettungen.filter((u) => monatsNummer(u.datum) === x.monat);
  const ab = x.me.ausblick;
  const satz = reichweiteSatz(x.me.reichweite, t, f);
  const z = x.me.zufluss;
  const kreditName = new Map(x.g.kredite.map((k) => [k.id, k.bezeichnung]));
  return (
    <div className="space-y-4 p-2 text-sm">
      <div className="grid gap-4 lg:grid-cols-3">
        {/* Gesellschaftskonto im Monat */}
        <section>
          <h3 className="mb-1 font-medium">{fuelle(tm.monatTitel, { monat: formatMonat(monatsende(x.monat), f.sprache) })}</h3>
          {!a ? (
            <Unbekannt t={t} grund={tm.unbekanntKonto} />
          ) : (
            <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5">
              <dt className="text-slate-600">{tm.anfang}</dt>
              <dd className={rechts}>{a.anfang ? f.betrag(a.anfang.betrag) : <Unbekannt t={t} />}</dd>
              {jeArt.map(([art, betrag]) => (
                <Zeile key={art} art={art} betrag={betrag} t={t} f={f} />
              ))}
              {jeArt.length === 0 && <dd className="col-span-2 text-xs text-slate-500">{tm.keineBewegungen}</dd>}
              <dt className="border-t border-slate-200 text-slate-600">{tm.endeBerechnet}</dt>
              <dd className={`border-t border-slate-200 ${rechts}`}>{a.berechnet ? f.betrag(a.berechnet) : <Unbekannt t={t} />}</dd>
              <dt className="text-slate-600">{tm.endeBelegt}</dt>
              <dd className={rechts}>
                {a.belegt ? (
                  <MitHerleitung wert={f.betrag(a.belegt.betrag)} herleitung={{ quelle: a.belegt.quellen.join("; "), stichtag: f.datum(a.belegt.stichtag), werte: a.belegt.staende.map((s): [ReactNode, ReactNode] => [s.konto, f.betrag(s.betrag)]) }} t={t} ausrichtung="rechts" />
                ) : (
                  <Unbekannt t={t} />
                )}
              </dd>
              {a.abweichung && (
                <>
                  <dt className="text-slate-600">
                    <Begriff k="Kontoabgleich" t={t}>{t.gesellschaftskonto.abweichung}</Begriff>
                  </dt>
                  <dd className={`${rechts} ${abgeglichen(a.abweichung) ? "text-slate-500" : "font-medium text-amber-700"}`}>{abgeglichen(a.abweichung) ? tm.abgeglichen : vorzeichen(f, a.abweichung)}</dd>
                </>
              )}
            </dl>
          )}
          {fehlend.length > 0 && <p className="mt-1 text-xs text-amber-700">{fuelle(tm.fehlendeBuchungen, { liste: [...new Set(fehlend.map((b) => b.bezeichnung))].join(", ") })}</p>}
          <Link href={`/gesellschaftskonten?g=${x.g.id}`} className="mt-1 inline-block text-xs text-teal-700 hover:underline">
            {tm.zumKonto}
          </Link>
        </section>

        {/* HV-Konten je Haus */}
        <section>
          <h3 className="mb-1 font-medium">{tm.hvTitel}</h3>
          {x.hv.konten.length === 0 ? (
            <p className="text-xs text-slate-500">{tm.keineHvKonten}</p>
          ) : (
            <ul className="space-y-0.5">
              {x.hv.konten.map((k) => {
                const aus = ausschuettungenMonat.filter((u) => u.hvKontoId === k.hvKontoId);
                return (
                  <li key={k.hvKontoId} className="flex justify-between gap-2">
                    <span>
                      {darfHaeuser ? (
                        <Link href={`/haeuser/${k.hausId}#hv-konten`} className="hover:underline">
                          {k.haus}
                        </Link>
                      ) : (
                        k.haus
                      )}
                      {aus.length > 0 && (
                        <span className="block text-xs text-slate-500">
                          {tm.hvAusschuettungenMonat}: {aus.map((u) => `${f.betrag(u.betrag)} (${f.datum(u.datum)})`).join(", ")}
                        </span>
                      )}
                    </span>
                    <span className={`${rechts} ${k.veraltet ? "text-amber-800" : ""}`}>
                      {k.stand ? (
                        <MitHerleitung wert={f.betrag(k.stand.betrag)} herleitung={{ quelle: k.stand.quelle, stichtag: f.datum(k.stand.stichtag) }} t={t} ausrichtung="rechts" />
                      ) : (
                        <Unbekannt t={t} grund={t.hvKonten.keinStand} />
                      )}
                      {k.stand && <span className="block text-xs text-slate-500">{f.datum(k.stand.stichtag)}</span>}
                      {k.veraltet && <Hinweismarke>{fuelle(tm.alt, { tage: ALT_GRENZE_TAGE })}</Hinweismarke>}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Ausblick */}
        <section>
          <h3 className="mb-1 font-medium">
            <Begriff k="Ausblick" t={t}>{fuelle(tm.ausblickTitel, { datum: f.datum(monatsende(ausblickZeitraum(x.monat).bisMonat)) })}</Begriff>
          </h3>
          {!ab ? (
            <Unbekannt t={t} grund={x.me.reichweite.art === "unbekannt" && x.me.reichweite.grund === "zufluss" ? tm.unbekanntZufluss : tm.unbekanntKonto} />
          ) : (
            <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5">
              <dt className="text-slate-600">{tm.standMonatsende.replace("{datum}", f.datum(monatsende(x.monat)))}</dt>
              <dd className={rechts}>{f.betrag(x.me.start!.betrag)}</dd>
              <dt className="text-slate-600">
                <Begriff k="Zufluss" t={t}>{tm.erwarteteHv}</Begriff>
              </dt>
              <dd className={rechts}>
                <MitHerleitung
                  wert={
                    <>
                      +{f.betrag(ab.hv)}
                      {z.ausschuettungen.some((u) => u.ausreisser) && x.me.hvQuelle === "durchschnitt" && <Hinweismarke>{tm.ausreisser}</Hinweismarke>}
                    </>
                  }
                  herleitung={{
                    berechnung: x.me.hvQuelle === "annahme" ? tm.zuflussAnnahme : fuelle(tm.formelHvZufluss, { quartale: z.quartale, monate: ab.bisMonat - ab.vonMonat + 1 }),
                    werte:
                      x.me.hvQuelle === "annahme"
                        ? [[tm.zuflussLabel, f.betrag(x.me.hvJeQuartal)]]
                        : [
                            [fuelle(tm.zuflussDurchschnitt, { anzahl: z.ausschuettungen.length }), f.betrag(z.jeQuartal)],
                            ...z.ausschuettungen.map((u): [ReactNode, ReactNode] => [
                              `${f.datum(u.datum)} ${u.haus}`,
                              <span key={u.id} className={u.ausreisser ? "text-amber-800" : undefined}>
                                {f.betrag(u.betrag)}
                                {u.ausreisser && ` · ${tm.ausreisser}: ${fuelle(tm.ausreisserText, { prozent: AUSREISSER_PROZENT, median: f.betrag(u.median) })}`}
                              </span>,
                            ]),
                          ],
                    stichtag: `${f.datum(z.von)} – ${f.datum(z.bis)}`,
                    hinweis: z.kurz && z.ersteAusschuettung ? fuelle(tm.zuflussKurz, { datum: f.datum(z.ersteAusschuettung), quartale: z.quartale }) : undefined,
                  }}
                  t={t}
                  ausrichtung="rechts"
                />
              </dd>
              {!ab.einnahmen.isZero() && (
                <>
                  <dt className="text-slate-600">{tm.einnahmen}</dt>
                  <dd className={rechts}>+{f.betrag(ab.einnahmen)}</dd>
                </>
              )}
              <dt className="text-slate-600">
                <Begriff k="Kapitaldienst" t={t}>{tm.zinsen}</Begriff>
              </dt>
              <dd className={rechts}>
                <MitHerleitung
                  wert={`−${f.betrag(ab.zins)}`}
                  herleitung={{ werte: [...ab.jeKredit].map(([id, w]): [ReactNode, ReactNode] => [kreditName.get(id) ?? id, `${tm.zinsen} ${f.betrag(w.zins)} · ${tm.tilgung} ${f.betrag(w.tilgung)}`]) }}
                  t={t}
                  ausrichtung="rechts"
                />
              </dd>
              <dt className="text-slate-600">{tm.tilgung}</dt>
              <dd className={rechts}>−{f.betrag(ab.tilgung)}</dd>
              {[...ab.ausgaben].map(([art, w]) => (
                <Fragment key={art}>
                  <dt className="text-slate-600">
                    {tm.arten[art]} <span className="text-xs text-slate-500">({w.herkunft === "plan" ? tm.plan : tm.durchschnitt})</span>
                  </dt>
                  <dd className={rechts}>
                    <MitHerleitung
                      wert={`−${f.betrag(w.betrag)}`}
                      herleitung={{
                        berechnung: tm.formelArt,
                        werte:
                          w.herkunft === "plan"
                            ? w.positionen.map((p, i): [ReactNode, ReactNode] => [String(i + 1), p])
                            : x.me.durchschnitte.filter((d) => d.art === art).map((d): [ReactNode, ReactNode] => [fuelle(tm.durchschnittKurz, { monate: d.monate }), `${f.betrag(d.summe)} ÷ ${d.monate}`]),
                      }}
                      t={t}
                      ausrichtung="rechts"
                    />
                  </dd>
                </Fragment>
              ))}
              <dt className="border-t border-slate-200 font-medium">{tm.erwartetEnde}</dt>
              <dd className={`border-t border-slate-200 font-medium ${rechts} ${ab.ende?.isNegative() ? "text-red-700" : ""}`}>{f.betrag(ab.ende)}</dd>
              {ab.tiefster && (
                <>
                  <dt className="text-slate-600">{tm.tiefster}</dt>
                  <dd className={`${rechts} ${ab.tiefster.betrag.isNegative() ? "text-red-700" : ""}`}>
                    {f.betrag(ab.tiefster.betrag)} <span className="text-xs text-slate-500">({f.datum(ab.tiefster.ende)})</span>
                  </dd>
                </>
              )}
            </dl>
          )}
        </section>
      </div>

      {/* Reichweite */}
      <section className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div>
          <h3 className="mb-1 font-medium">
            <Begriff k="Reichweite" t={t}>{tm.reichweiteTitel}</Begriff>
          </h3>
          {satz ? <p className="mb-2">{satz}</p> : <ReichtBis s={x.me.reichweite} t={t} />}
          {x.me.quartale.length > 0 && x.me.start && (
            <figure>
              <figcaption className="mb-1 text-xs text-slate-600">{tm.diagramm}</figcaption>
              <Liniendiagramm
                reihen={[{ name: tm.reihe, farbe: DIAGRAMM_FARBEN[0], punkte: [{ x: x.me.start.stichtag, y: x.me.start.betrag }, ...x.me.quartale.map((q) => ({ x: quartalsende(q.quartal), y: q.bestand }))] }]}
                nullLinie
                formatY={(w) => f.betragKurz(w)}
                formatX={(d) => name(quartalVonDatum(d))}
              />
            </figure>
          )}
        </div>
        <div className="space-y-2">
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            <dt className="text-slate-600">
              <Begriff k="Zufluss" t={t}>{tm.zuflussLabel}</Begriff>
            </dt>
            <dd>
              <Bearbeitbar
                tabelle="Gesellschaft"
                id={x.g.id}
                feld="zuflussJeQuartal"
                wert={x.g.zuflussJeQuartal}
                anzeige={x.g.zuflussJeQuartal ? <>{f.betrag(x.g.zuflussJeQuartal)}</> : z.jeQuartal ? <span className="text-slate-500">{f.betrag(z.jeQuartal)} ({tm.durchschnitt})</span> : <Unbekannt t={t} grund={tm.unbekanntZufluss} />}
                darf={darfBearbeiten}
                quellen={quellen}
                t={t}
                f={f}
              />
            </dd>
          </dl>
          <p className="text-xs text-slate-500">{tm.annahmenHinweis}</p>
          {x.me.quartale.length > 0 && (
            <details>
              <summary className="cursor-pointer text-sky-700">{tm.fortschreibung}</summary>
              <Tabelle>
                <thead>
                  <tr>
                    <th>{tm.quartal}</th>
                    <th className={rechts}>{tm.erwarteteHv}</th>
                    <th className={rechts}>{tm.kapitaldienst}</th>
                    <th className={rechts}>{tm.ausgaben}</th>
                    <th className={rechts}>{tm.bestand}</th>
                  </tr>
                </thead>
                <tbody>
                  {x.me.quartale.map((q) => (
                    <tr key={q.quartal}>
                      <td data-sortwert={String(q.quartal)}>
                        {name(q.quartal)}
                        {q.luecke && <Hinweismarke>{tm.kapitaldienstLuecke}</Hinweismarke>}
                      </td>
                      <td className={rechts}>{f.betrag(q.hv.plus(q.einnahmen))}</td>
                      <td className={rechts}>{f.betrag(q.kapitaldienst)}</td>
                      <td className={rechts}>{f.betrag(q.ausgaben)}</td>
                      <td className={rechts} data-sortwert={q.bestand.toFixed(2)}>
                        <MitHerleitung wert={<span className={q.reicht ? undefined : "font-medium text-red-700"}>{f.betrag(q.bestand)}</span>} herleitung={{ berechnung: tm.formelBestand, stichtag: f.datum(quartalsende(q.quartal)) }} t={t} ausrichtung="rechts" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Tabelle>
            </details>
          )}
        </div>
      </section>
    </div>
  );
}

function Zeile({ art, betrag, t, f }: { art: BewegungsArt; betrag: Decimal; t: Texte; f: Formatierer }) {
  const zu = istZufluss(art);
  return (
    <>
      <dt className="text-slate-600">{t.monatsende.arten[art]}</dt>
      <dd className={`${rechts} ${zu ? "text-emerald-700" : ""}`}>{zu ? `+${f.betrag(betrag)}` : `−${f.betrag(betrag)}`}</dd>
    </>
  );
}
