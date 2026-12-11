import { ExportDaten } from "@/components/export-daten";
import { exportKreditblatt } from "@/lib/export/seiten/kreditblatt";
import { exportKopf } from "@/lib/export/seiten/kopf";
import { NotizSymbol, NotizenKarte, zaehleJeZahl } from "@/components/notizen";
import { ladeNotizen } from "@/lib/daten/notizen";
import { istIntern } from "@/lib/notizen";
import Link from "next/link";
import { Bearbeitbar } from "@/components/bearbeitbar";
import { bearbeitenFuer, bearbeitenRechte, ladeWertquellen } from "@/lib/daten/bearbeiten";
import { Merken } from "@/components/merken";
import { notFound } from "next/navigation";
import { Formular } from "@/components/formular";
import { CovenantMarke, PufferWert, SperrenMarke, ZinsbindungMarke } from "@/components/kredit-marken";
import { covenantPuffer, sperrenStatus } from "@/lib/covenant";
import { gesamtErgebnis, letzterTesttermin, testTermine, TEST_INTERVALLE, type NachweisInhalt } from "@/lib/covenant-nachweis";
import { Jahressaeulen } from "@/components/diagramme";
import { Begriff, Glossar, Hinweismarke, KapitaldienstWert, MitHerleitung, RestschuldWert, Unbekannt, ZinssatzWert, type GlossarBegriff } from "@/components/herleitung";
import { Angaben, Auswahl, Feld, Felder, Kachel, Kacheln, Karte, KnopfLink, Leer, Marke, Seitenkopf, Tabelle, rechts } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { ansichtStichtag, pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { isoDatum, monatsanfang, monatsNummer, plusMonate } from "@/lib/datum";
import { erlaubt, ladeRechengrundlage } from "@/lib/daten/portfolio";
import { dezimal } from "@/lib/geld";
import { formatierer } from "@/lib/format";
import { DokumenteKarte } from "@/components/dokumente";
import { ladeCheckliste } from "@/lib/daten/dokumente";
import { sondertilgungAusDb } from "@/lib/daten/sondertilgung";
import { SondertilgungKarte } from "./sondertilgung-karte";
import { VertragsangabenKarte } from "@/components/vertragsangaben";
import { VersicherungsauflagenKarte } from "../../../versicherungen/auflagen-karte";
import { darfAuslesen, ladeVertragsangaben } from "@/lib/daten/vertragsauslese";
import { covenantKennzahlen } from "@/lib/kennzahlen";
import { anpassungsTermin } from "@/lib/zinsanpassung";
import type { ReactNode } from "react";
import {
  gesicherterSatz,
  gueltigerTilgungsplan,
  kapitaldienstJahr,
  referenzzinsAm,
  pruefeCovenant,
  restschuldNachweis,
  saldenJahresvergleich,
  sortiereBuchungen,
  zinsbindung,
  zinssatz,
  rateAbweichung,
  vertragsrate,
  covenantWerte,
  istProzentKennzahl,
} from "@/lib/kredit";
import {
  buchungHinzufuegen,
  buchungLoeschen,
  covenantHinzufuegen,
  covenantLoeschen,
  covenantNachweisErstellen,
  covenantTestSetzen,
  saldoHinzufuegen,
  saldoLoeschen,
  tilgungsplanBerechnen,
  tilgungsplanLoeschen,
  zinssicherungHinzufuegen,
  zinssicherungLoeschen,
} from "../../aktionen";

const SICHTBARE_BUCHUNGEN = 24;

/** Covenant-Kennzahl, für die es einen Glossareintrag gibt. */
function glossarBegriff(kennzahl: string): GlossarBegriff | null {
  const k = kennzahl.trim().toUpperCase();
  return k === "LTV" || k === "DSCR" || k === "ICR" ? k : k === "DEBT_YIELD_NOI" ? "DebtYieldNoi" : null;
}

export default async function KreditSeite({ params, searchParams }: PageProps<"/gesellschaften/kredite/[id]">) {
  const { id } = await params;
  const { plan: planParam, alle } = await searchParams;
  const kontext = await pruefeZugriff("gesellschaften");
  const t = texte(kontext.mandant.sprache);
  const f = formatierer(kontext.mandant);
  const stichtag = ansichtStichtag(kontext);
  const tk = t.kredite;

  const grundlage = await ladeRechengrundlage(kontext);
  const kredit = await kontext.db.kredit.findFirst({
    where: { id, gesellschaftId: erlaubt(grundlage.sicht.gesellschaftIds) },
    include: {
      gesellschaft: { select: { id: true, name: true } },
      gesellschafter: { select: { name: true } },
      haeuser: { include: { haus: { select: { id: true, bezeichnung: true } } } },
      covenants: { orderBy: { kennzahl: "asc" } },
      buchungen: { orderBy: [{ datum: "desc" }] },
      tilgungsplaene: { orderBy: { version: "desc" }, include: { zeilen: { orderBy: { faelligAm: "asc" } } } },
      zinssicherungen: { orderBy: { beginn: "asc" } },
      sicherheiten: { include: { sicherheit: { include: { haeuser: { select: { haus: { select: { bezeichnung: true } } } } } } } },
    },
  });
  if (!kredit) notFound();
  const daten = grundlage.kredite.find((k) => k.id === id)!;
  const { haeuser, kredite, referenzwerte } = grundlage;

  const schreiben = darf(kontext.rechte, "gesellschaften", "schreiben");
  const dokumente = darf(kontext.rechte, "dokumente") ? await ladeCheckliste(kontext, { bezug: "KREDIT", id }) : null;
  const nachweis = restschuldNachweis(daten, stichtag);
  const satz = zinssatz(daten, referenzwerte, stichtag);
  const darlehen = saldenJahresvergleich(daten, "DARLEHEN");
  const guthaben = saldenJahresvergleich(daten, "GUTHABEN");
  const erfassteSalden = [...(daten.salden ?? [])].sort((a, b) => ((a.stichtag ?? "") < (b.stichtag ?? "") ? 1 : -1));
  const bs = await bearbeitenFuer(kontext, "Kreditsaldo", erfassteSalden.flatMap((x) => (x.id ? [x.id] : [])));
  const sb = (sid: string) => ({ tabelle: "Kreditsaldo" as const, id: sid, darf: bs.darf, quellen: bs.quellen, t, f });
  const kd = kapitaldienstJahr(daten, referenzwerte, stichtag);
  const werte = covenantKennzahlen(daten, haeuser, kredite, referenzwerte, stichtag);
  const tz = t.zinssicherungen;
  const refHeute = kredit.referenzzins ? referenzzinsAm(referenzwerte, kredit.referenzzins, stichtag) : null;
  const wirkung = refHeute ? gesicherterSatz(daten, refHeute.satz, stichtag, nachweis?.betrag ?? null) : null;

  // Buchungen: neueste zuerst, am selben Tag Tilgung vor Zins (umgekehrte Buchungsreihenfolge)
  const buchungen = sortiereBuchungen(kredit.buchungen.map((b) => ({ ...b, datum: isoDatum(b.datum) }))).reverse();
  const sichtbar = alle ? buchungen : buchungen.slice(0, SICHTBARE_BUCHUNGEN);

  const gueltig = gueltigerTilgungsplan(daten, stichtag);
  const plan = kredit.tilgungsplaene.find((p) => String(p.version) === planParam) ?? kredit.tilgungsplaene.find((p) => p.version === gueltig?.version);
  const neuesteVersion = kredit.tilgungsplaene[0];

  const termin = (c: (typeof kredit.covenants)[number]) => (c.ersterTest && c.testIntervallMonate ? { erster: isoDatum(c.ersterTest), monate: c.testIntervallMonate } : null);
  const letzteTests = kredit.covenants.map((c) => termin(c)).flatMap((x) => (x ? [letzterTesttermin(x.erster, x.monate, stichtag)] : [])).filter((x): x is string => x !== null);
  const nachweisVorgabe = letzteTests.sort().at(-1) ?? stichtag;
  const nachweise = await kontext.db.covenantNachweis.findMany({ where: { kreditId: id }, orderBy: { erstelltAm: "desc" }, take: 20, select: { id: true, stichtag: true, erstelltAm: true, erstelltVon: true, inhalt: true } });
  // Bearbeiten-Modus (Grundregel 3) und Abgleich der Rate laut Vertrag mit der berechneten Rate (Grundregel 1)
  const qKredit = await ladeWertquellen(kontext, "Kredit", [id]);
  const kb = { tabelle: "Kredit" as const, id, darf: bearbeitenRechte(kontext).gesellschaften, quellen: qKredit, t, f };
  const rateBerechnet = vertragsrate(daten);
  const anpassung = anpassungsTermin(daten, stichtag);
  const rateDiff = rateAbweichung(daten.ratenbetrag, rateBerechnet.rate);
  const intervallOptionen = TEST_INTERVALLE.map((m) => ({ wert: String(m), text: tk.intervalle[String(m)] }));

  const notizListe = await ladeNotizen(kontext, { bezug: { art: "kredit", id } });
  const notizen = { art: "kredit" as const, id, anzahl: zaehleJeZahl(notizListe), schreiben: istIntern(kontext.rolle) && !kontext.rechte.nurLesen };
  return (
    <div className="space-y-6">
      <ExportDaten
        modell={() =>
          exportKreditblatt({ kredit: daten, gesellschaft: kredit.gesellschaft.name, bank: kredit.bank, kreditnummer: kredit.kreditnummer, referenzwerte, stichtag, werte }, exportKopf(kontext), t, f)}
      />
      {/* Übergeordnete Gesellschaft für die Vorauswahl auf Folgeseiten (Zurück-Knopf, src/lib/herkunft.ts) */}
      <span hidden data-herkunft-bezug={`gesellschaft:${kredit.gesellschaft.id}`} />
      <Seitenkopf
        titel={<Bearbeitbar {...kb} feld="bezeichnung" wert={kredit.bezeichnung} />}
        krume={kredit.bezeichnung}
        beschreibung={
          <>
            <Bearbeitbar {...kb} feld="bank" wert={kredit.bank} anzeige={kredit.bank ?? ""} />
            {kredit.bank && kredit.kreditnummer ? " · " : " "}
            <Bearbeitbar {...kb} feld="kreditnummer" wert={kredit.kreditnummer} anzeige={kredit.kreditnummer ?? ""} />
          </>
        }
        zurueck={{ href: `/gesellschaften/${kredit.gesellschaft.id}`, text: kredit.gesellschaft.name }}
        aktionen={
          <>
            <Merken kontext={kontext} t={t} art="kredit" pfad={`/gesellschaften/kredite/${id}`} titel={kredit.bezeichnung} />
            {schreiben && (
              <>
                {darf(kontext.rechte, "import", "schreiben") && <KnopfLink href="/import?art=kredite">{t.importe.buchungenImportieren}</KnopfLink>}
                <KnopfLink href={`/gesellschaften/kredite/${id}/bearbeiten`}>{t.allgemein.bearbeiten}</KnopfLink>
              </>
            )}
          </>
        }
      />

      <Kacheln>
        <Kachel
          titel={<Begriff k="Restschuld" t={t}>{t.kennzahlen.restschuld}</Begriff>}
          wert={<><RestschuldWert nachweis={nachweis} kreditId={id} t={t} f={f} ausrichtung="links" /><NotizSymbol zahl="restschuld" n={notizen} t={t} /></>}
          unter={
            <>
              {tk.ursprungsbetrag}: <Bearbeitbar {...kb} feld="ursprungsbetrag" wert={kredit.ursprungsbetrag} />
            </>
          }
        />
        <Kachel
          titel={tk.zinssatzAktuell}
          wert={<><ZinssatzWert k={daten} referenzwerte={referenzwerte} stichtag={stichtag} t={t} f={f} ausrichtung="links" /><NotizSymbol zahl="zinssatz" n={notizen} t={t} /></>}
          unter={kredit.zinsArt === "VARIABEL" ? `${kredit.referenzzins} + ${f.prozent(kredit.marge, 2)}` : t.zinsArten.FEST}
        />
        <Kachel
          titel={<Begriff k="Kapitaldienst" t={t}>{t.kennzahlen.kapitaldienstJahr}</Begriff>}
          wert={<KapitaldienstWert kd={kd} kreditId={id} t={t} f={f} ausrichtung="links" />}
          unter={kd ? `${tk.zins} ${f.betrag(kd.zins)} · ${tk.tilgung} ${f.betrag(kd.tilgung)}` : undefined}
        />
        <Kachel
          titel={<Begriff k="Zinsbindung" t={t}>{tk.zinsbindung}</Begriff>}
          wert={<ZinsbindungMarke zb={zinsbindung(daten, stichtag)} t={t} f={f} />}
          unter={<Bearbeitbar {...kb} feld="zinsbindungBis" wert={kredit.zinsbindungBis} anzeige={kredit.zinsbindungBis ? f.datum(kredit.zinsbindungBis) : ""} />}
        />
      </Kacheln>

      {(kredit.zinsArt === "VARIABEL" || kredit.zinssicherungen.length > 0) && (
        <Karte titel={<span id="zinssicherungen">{tz.titel}</span>}>
          <p className="mb-3 text-xs text-slate-500">{kredit.zinsArt === "VARIABEL" ? tz.hinweis : tz.nurVariabel}</p>
          {kredit.zinssicherungen.length === 0 ? (
            <Leer>{tz.keine}</Leer>
          ) : (
            <Tabelle>
              <thead>
                <tr>
                  <th>{tz.art}</th>
                  <th className={rechts}>{tz.satz}</th>
                  <th className={rechts}>
                    <Begriff k="Nominal" t={t}>{tz.nominal}</Begriff>
                  </th>
                  <th>{tz.laufzeit}</th>
                  <th>{tz.status}</th>
                  <th>{tz.wirkung}</th>
                  <th>{tz.quelle}</th>
                  {schreiben && <th />}
                </tr>
              </thead>
              <tbody>
                {kredit.zinssicherungen.map((z) => {
                  const beginn = isoDatum(z.beginn);
                  const ende = isoDatum(z.ende);
                  const monate = monatsNummer(ende) - monatsNummer(stichtag);
                  const status =
                    ende < stichtag ? (
                      <Marke>{tz.stati.abgelaufen}</Marke>
                    ) : beginn > stichtag ? (
                      <Marke>{tz.stati.kuenftig}</Marke>
                    ) : monate <= 12 ? (
                      <Marke ton="warnung">{fuelle(tz.stati.endetBald, { monate })}</Marke>
                    ) : (
                      <Marke ton="gut">{tz.stati.aktiv}</Marke>
                    );
                  const teil = wirkung?.teile.find((x) => x.sicherung?.id === z.id);
                  return (
                    <tr key={z.id}>
                      <td className="font-medium">
                        <Begriff k={z.art === "CAP" ? "Cap" : "Swap"} t={t}>{tz.arten[z.art]}</Begriff>
                        {z.bank && <div className="text-xs font-normal text-slate-500">{z.bank}</div>}
                      </td>
                      <td className={rechts}>{f.prozent(z.satz, 3)}</td>
                      <td className={rechts}>{z.nominal ? f.betrag(z.nominal) : <span className="text-slate-500">{tz.nominalGanz}</span>}</td>
                      <td className="whitespace-nowrap tabular-nums">
                        {f.datum(beginn)} – {f.datum(ende)}
                      </td>
                      <td>{status}</td>
                      <td className="text-xs">
                        {teil && refHeute
                          ? fuelle(tz.wirkungTeil, { anteil: f.prozent(teil.anteil.times(100), 1), referenz: f.prozent(teil.referenz, 3), roh: f.prozent(refHeute.satz, 3) })
                          : beginn <= stichtag && ende >= stichtag && !wirkung
                            ? tz.wirkungUnbekannt
                            : tz.wirkungKeine}
                      </td>
                      <td className="text-xs text-slate-600">
                        {z.quelle}
                        {z.praemie && (
                          <div className="text-slate-500">
                            {tz.praemie}: {f.betrag(z.praemie)}
                          </div>
                        )}
                        {z.notiz && <div className="text-slate-500">{z.notiz}</div>}
                      </td>
                      {schreiben && (
                        <td className="text-right">
                          <Formular aktion={zinssicherungLoeschen.bind(null, id, z.id)} absenden={t.allgemein.loeschen} art="gefahr" bestaetigen={t.allgemein.loeschenBestaetigen} inline />
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </Tabelle>
          )}
          {schreiben && kredit.zinsArt === "VARIABEL" && (
            <details className="mt-4">
              <summary className="cursor-pointer text-sm font-medium text-slate-700">{tz.hinzufuegen}</summary>
              <div className="mt-3">
                <Formular aktion={zinssicherungHinzufuegen.bind(null, id)} absenden={tz.hinzufuegen} zuruecksetzen>
                  <Felder>
                    <Auswahl name="art" label={tz.art} wert="CAP" optionen={(["CAP", "SWAP"] as const).map((a) => ({ wert: a, text: tz.arten[a] }))} pflicht />
                    <Feld name="satz" label={tz.satz} inputMode="decimal" hinweis={tz.satzHinweis} pflicht />
                    <Feld name="nominal" label={tz.nominal} inputMode="decimal" hinweis={tz.nominalHinweis} />
                    <Feld name="bank" label={tz.bank} wert={kredit.bank} />
                    <Feld name="beginn" label={tz.beginn} typ="date" pflicht />
                    <Feld name="ende" label={tz.ende} typ="date" pflicht />
                    <Feld name="praemie" label={tz.praemie} inputMode="decimal" />
                    <Feld name="quelle" label={tz.quelle} platzhalter={tz.quelleHinweis} />
                    <Feld name="notiz" label={tz.notiz} breit />
                  </Felder>
                </Formular>
              </div>
            </details>
          )}
        </Karte>
      )}

      <Karte titel={<span id="salden">{tk.salden}</span>}>
        <p className="mb-3 text-xs text-slate-500">{tk.saldenHinweis}</p>
        {darlehen.jahre.length === 0 ? (
          <Leer>{tk.keineSalden}</Leer>
        ) : (
          <div className="space-y-6">
            <div className="max-w-3xl">
              <h3 className="mb-2 text-sm font-medium text-slate-700">{tk.saldenDiagramm}</h3>
              <Jahressaeulen
                jahre={darlehen.jahre.map((j) => ({
                  jahr: j.jahr,
                  wert: j.saldo.betrag,
                  entwurf: j.saldo.status === "ENTWURF",
                  plan: j.plan,
                  titel: `${f.datum(j.saldo.stichtag)} · ${t.saldoQuellen[j.saldo.quelle]}`,
                }))}
                format={(w) => f.betrag(w)}
                formatKurz={(w) => f.betragKurz(w)}
                legende={{ beleg: tk.saldenDiagrammBeleg, entwurf: tk.saldenDiagrammEntwurf, plan: tk.saldenDiagrammPlan }}
              />
            </div>
            <Tabelle>
              <thead>
                <tr>
                  <th>{t.allgemein.jahr}</th>
                  <th>{t.allgemein.stichtag}</th>
                  <th className={rechts}>{t.allgemein.betrag}</th>
                  <th className={rechts}>{tk.saldoVeraenderung}</th>
                  <th className={rechts}>{tk.saldoPlan}</th>
                  <th>{tk.saldoQuelle}</th>
                </tr>
              </thead>
              <tbody>
                {[...darlehen.jahre].reverse().map((j) => (
                  <tr key={j.jahr}>
                    <td className="tabular-nums">{j.jahr}</td>
                    <td className="tabular-nums">{f.datum(j.saldo.stichtag)}</td>
                    <td className={rechts}>
                      {f.betrag(j.saldo.betrag)}
                      {j.saldo.status === "ENTWURF" && (
                        <Hinweismarke>
                          <Begriff k="Entwurf" t={t}>{t.allgemein.entwurf}</Begriff>
                        </Hinweismarke>
                      )}
                      {j.entwuerfe.map((e, i) => (
                        <div key={i} className="text-xs text-slate-500">
                          {fuelle(tk.weitererEntwurf, { betrag: f.betrag(e.betrag), datum: f.datum(e.stichtag) })}
                        </div>
                      ))}
                    </td>
                    <td className={rechts}>{j.veraenderung ? f.betrag(j.veraenderung) : "–"}</td>
                    <td className={`${rechts} text-slate-500`}>{f.betrag(j.plan)}</td>
                    <td className="text-xs text-slate-600">
                      {j.saldo.herkunft === "buchung" ? tk.saldoHerkunftBuchung : t.saldoQuellen[j.saldo.quelle]}
                      {j.saldo.quelleText && <div className="text-slate-500">{j.saldo.quelleText}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Tabelle>
          </div>
        )}

        {darlehen.unklar.length > 0 && (
          <div className="mt-6">
            <h3 className="mb-2 text-sm font-medium text-amber-800">{tk.saldenUnklar}</h3>
            <Tabelle>
              <tbody>
                {darlehen.unklar.map((x) => (
                  <tr key={x.id}>
                    <td>
                      {tk.stichtagUnklar}
                      {x.stichtagHinweis && <span className="text-slate-500">: {x.stichtagHinweis}</span>}
                    </td>
                    <td className={rechts}>{f.betrag(x.betrag)}</td>
                    <td className="text-xs text-slate-600">
                      {t.saldoQuellen[x.quelle]}
                      {x.quelleText && <div className="text-slate-500">{x.quelleText}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Tabelle>
          </div>
        )}

        {(guthaben.jahre.length > 0 || guthaben.unklar.length > 0) && (
          <div className="mt-6">
            <h3 className="mb-2 text-sm font-medium text-slate-700">
              <Begriff k="Guthaben" t={t}>{tk.guthaben}</Begriff>
            </h3>
            <Tabelle>
              <tbody>
                {[...guthaben.jahre].reverse().map((j) => (
                  <tr key={j.jahr}>
                    <td className="tabular-nums">{f.datum(j.saldo.stichtag)}</td>
                    <td className={rechts}>
                      {f.betrag(j.saldo.betrag)}
                      {j.saldo.status === "ENTWURF" && <Hinweismarke>{t.allgemein.entwurf}</Hinweismarke>}
                    </td>
                    <td className="text-xs text-slate-600">
                      {t.saldoQuellen[j.saldo.quelle]}
                      {j.saldo.quelleText && <div className="text-slate-500">{j.saldo.quelleText}</div>}
                    </td>
                  </tr>
                ))}
                {guthaben.unklar.map((x) => (
                  <tr key={x.id}>
                    <td>{tk.stichtagUnklar}{x.stichtagHinweis && `: ${x.stichtagHinweis}`}</td>
                    <td className={rechts}>{f.betrag(x.betrag)}</td>
                    <td className="text-xs text-slate-600">{t.saldoQuellen[x.quelle]}</td>
                  </tr>
                ))}
              </tbody>
            </Tabelle>
          </div>
        )}

        {schreiben && (
          <details className="mt-6">
            <summary className="cursor-pointer text-sm font-medium text-slate-700">{tk.saldoNeu}</summary>
            <div className="mt-3">
              <Formular aktion={saldoHinzufuegen.bind(null, id)} absenden={t.allgemein.speichern} zuruecksetzen>
                <Felder>
                  <Feld name="stichtag" label={tk.saldoStichtag} typ="date" />
                  <Feld name="stichtagHinweis" label={tk.saldoStichtagHinweis} />
                  <Feld name="betrag" label={t.allgemein.betrag} inputMode="decimal" pflicht />
                  <Auswahl name="art" label={tk.saldoArt} wert="DARLEHEN" optionen={Object.entries(t.saldoArten).map(([wert, text]) => ({ wert, text }))} pflicht />
                  <Auswahl name="quelle" label={tk.saldoQuelle} optionen={Object.entries(t.saldoQuellen).map(([wert, text]) => ({ wert, text }))} pflicht />
                  <Auswahl name="status" label={tk.saldoStatus} wert="BELEGT" optionen={Object.entries(t.saldoStatus).map(([wert, text]) => ({ wert, text }))} pflicht />
                  <Feld name="quelleText" label={tk.saldoQuelleText} breit />
                  <Feld name="notiz" label={t.allgemein.notiz} breit />
                </Felder>
              </Formular>
            </div>
          </details>
        )}
        {schreiben && erfassteSalden.length > 0 && (
          <details className="mt-4">
            <summary className="cursor-pointer text-sm font-medium text-slate-700">{fuelle(tk.alleSalden, { anzahl: erfassteSalden.length })}</summary>
            <div className="mt-3">
              <Tabelle>
                <tbody>
                  {erfassteSalden.map((x) => (
                    <tr key={x.id}>
                      <td className="tabular-nums">
                        <Bearbeitbar {...sb(x.id!)} feld="stichtag" wert={x.stichtag} anzeige={x.stichtag ? f.datum(x.stichtag) : `${tk.stichtagUnklar}${x.stichtagHinweis ? `: ${x.stichtagHinweis}` : ""}`} />
                      </td>
                      <td>{t.saldoArten[x.art]}</td>
                      <td className={rechts}>
                        <Bearbeitbar {...sb(x.id!)} feld="betrag" wert={x.betrag} anzeige={f.betrag(x.betrag)} rechts />
                      </td>
                      <td>{t.saldoStatus[x.status]}</td>
                      <td className="text-xs text-slate-600">{t.saldoQuellen[x.quelle]}</td>
                      <td className="text-right">
                        <Formular aktion={saldoLoeschen.bind(null, x.id!)} absenden={t.allgemein.loeschen} art="gefahr" bestaetigen={t.allgemein.loeschenBestaetigen} inline />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Tabelle>
            </div>
          </details>
        )}
      </Karte>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Karte titel={t.gesellschaften.stammdaten}>
          <Angaben
            eintraege={[
              [tk.gesellschaft, <Link key="g" href={`/gesellschaften/${kredit.gesellschaft.id}`} className="hover:underline">{kredit.gesellschaft.name}</Link>],
              [tk.kreditart, kredit.kreditart === "BANK" ? t.kreditarten.BANK : <Marke key="a" ton="warnung">{t.kreditarten[kredit.kreditart]}</Marke>],
              ...(kredit.kreditart !== "BANK" ? ([[tk.rang, kredit.rang === null ? t.waterfall.ohneRang : fuelle(t.waterfall.rangWert, { rang: String(kredit.rang) })]] as Array<[string, string]>) : []),
              ...(kredit.gesellschafter ? ([[tk.darlehensgeber, kredit.gesellschafter.name]] as Array<[string, string]>) : []),
              [tk.iban, <Bearbeitbar key="ib" {...kb} feld="iban" wert={kredit.iban} />],
              [tk.auszahlungsdatum, <Bearbeitbar key="ad" {...kb} feld="auszahlungsdatum" wert={kredit.auszahlungsdatum} anzeige={f.datum(kredit.auszahlungsdatum)} />],
              [tk.laufzeitBis, <Bearbeitbar key="lz" {...kb} feld="laufzeitBis" wert={kredit.laufzeitBis} />],
              [tk.zinsArt, t.zinsArten[kredit.zinsArt]],
              [
                kredit.zinsArt === "FEST" ? tk.sollzins : tk.referenzzins,
                kredit.zinsArt === "FEST" ? (
                  <Bearbeitbar key="sz" {...kb} feld="sollzins" wert={kredit.sollzins} anzeige={f.prozent(kredit.sollzins, 3)} />
                ) : (
                  <span key="rz">
                    {kredit.referenzzins} + <Bearbeitbar {...kb} feld="marge" wert={kredit.marge} anzeige={f.prozent(kredit.marge, 2)} />
                  </span>
                ),
              ],
              ...(kredit.zinsArt === "VARIABEL"
                ? ([
                    [
                      <Begriff key="fl" k="Floor" t={t}>{tk.zinsFloor}</Begriff>,
                      <Bearbeitbar key="flw" {...kb} feld="zinsFloor" wert={kredit.zinsFloor} anzeige={kredit.zinsFloor === null ? t.zinsanpassungen.floorStandard : f.prozent(kredit.zinsFloor, 2)} />,
                    ],
                    [
                      <Begriff key="za" k="Zinsanpassung" t={t}>{t.zinsanpassungen.naechste}</Begriff>,
                      <span key="zaw" className="inline-flex flex-col">
                        <Link href={`/zinsanpassungen#kredit-${kredit.id}`} className="hover:underline">
                          {anpassung.termin ? f.datum(anpassung.termin.naechste) : <Unbekannt t={t} grund={anpassung.fehlt.map((x) => t.zinsanpassungen.fehlt[x]).join(", ")} />}
                        </Link>
                        {anpassung.termin && (
                          <span className="text-xs font-normal text-slate-500">
                            {fuelle(t.zinsanpassungen.alle, { monate: anpassung.termin.monate })} · {t.zinsanpassungen.intervallHerkunft[anpassung.termin.intervallHerkunft]}
                          </span>
                        )}
                      </span>,
                    ],
                  ] as Array<[ReactNode, ReactNode]>)
                : []),
              [tk.zahlweise, t.zahlweisen[kredit.zahlweise]],
              [tk.tilgungsart, t.tilgungsarten[kredit.tilgungsart]],
              [tk.anfaenglicheTilgung, <Bearbeitbar key="at" {...kb} feld="anfaenglicheTilgung" wert={kredit.anfaenglicheTilgung} anzeige={f.prozent(kredit.anfaenglicheTilgung)} />],
              [
                tk.ratenbetragLautVertrag,
                <span key="rb" className="inline-flex flex-col">
                  <Bearbeitbar {...kb} feld="ratenbetrag" wert={kredit.ratenbetrag} anzeige={f.betrag(kredit.ratenbetrag)} />
                  {kredit.tilgungsart !== "ENDFAELLIG" && (
                    <span className="text-xs font-normal text-slate-500">
                      {tk.rateBerechnet}:{" "}
                      <MitHerleitung
                        wert={rateBerechnet.rate ? f.betrag(rateBerechnet.rate) : <Unbekannt t={t} />}
                        herleitung={{
                          berechnung: kredit.tilgungsart === "ANNUITAET" ? tk.rateFormelAnnuitaet : tk.rateFormelRatentilgung,
                          werte: [
                            [tk.ursprungsbetrag, f.betrag(kredit.ursprungsbetrag)],
                            [tk.sollzins, f.prozent(kredit.sollzins, 3)],
                            [tk.anfaenglicheTilgung, f.prozent(kredit.anfaenglicheTilgung)],
                            [tk.zahlweise, t.zahlweisen[kredit.zahlweise]],
                          ],
                          quelle: tk.rateQuelle,
                          fehlt: rateBerechnet.fehlt.map((x) => fuelle(tk.rateFehlt, { angabe: x === "sollzins" ? tk.sollzins : tk.anfaenglicheTilgung })),
                        }}
                        t={t}
                      />
                      {rateDiff && <span className="block text-amber-700" data-abweichung>{fuelle(tk.rateAbweichung, { betrag: f.betrag(rateDiff) })}</span>}
                    </span>
                  )}
                </span>,
              ],
              [t.allgemein.notiz, kredit.notiz],
            ]}
          />
        </Karte>

        <Karte titel={tk.haeuser}>
          {kredit.haeuser.length === 0 ? (
            <Leer>{t.allgemein.keineDaten}</Leer>
          ) : (
            <Tabelle>
              <thead>
                <tr>
                  <th>{t.allgemein.bezeichnung}</th>
                  <th className={rechts}>{tk.anteil}</th>
                  <th className={rechts}>{t.kennzahlen.restschuld}</th>
                </tr>
              </thead>
              <tbody>
                {kredit.haeuser.map((x) => (
                  <tr key={x.id}>
                    <td>
                      <Link href={`/haeuser/${x.haus.id}`} className="hover:underline">
                        {x.haus.bezeichnung}
                      </Link>
                    </td>
                    <td className={rechts}>{f.prozent(x.anteilProzent, 2)}</td>
                    <td className={rechts}>
                      <RestschuldWert nachweis={nachweis} anteilProzent={dezimal(x.anteilProzent)} t={t} f={f} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </Tabelle>
          )}
        </Karte>

        <Karte titel={<span id="sicherheiten">{t.sicherheiten.aufKreditseite}</span>}>
          {kredit.sicherheiten.length === 0 ? (
            <Leer>{t.sicherheiten.keineZumKredit}</Leer>
          ) : (
            <ul className="space-y-1 text-sm" data-kredit-sicherheiten>
              {kredit.sicherheiten.map(({ sicherheit: s }) => (
                <li key={s.id} className={s.geloeschtAm ? "text-slate-500 line-through" : ""}>
                  {t.sicherheiten.arten[s.art]}
                  {s.rang ? ` · ${t.sicherheiten.spalten.rang} ${s.rang}` : ""} · {s.glaeubiger}
                  {s.betrag !== null ? ` · ${f.betragGanz(s.betrag)}` : ""}
                  {s.haeuser.length > 0 ? ` · ${s.haeuser.map((h) => h.haus.bezeichnung).join(", ")}` : ""}
                  <span className="text-xs text-slate-500">
                    {" "}
                    ({t.sicherheiten.quellen[s.quelle]}
                    {s.stand ? `, ${f.datum(s.stand)}` : ""})
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-sm">
            <Link href="/sicherheiten" className="text-teal-700 hover:underline">
              {t.navigation.sicherheiten} →
            </Link>
          </p>
        </Karte>
      </div>

      <Karte titel={<Begriff k="Covenant" t={t}>{tk.covenantsUndSperren}</Begriff>}>
        <p className="mb-3 text-xs text-slate-500">{tk.covenantHinweis}</p>
        {kredit.covenants.length === 0 ? (
          <Leer>{t.allgemein.keineDaten}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{tk.folge}</th>
                <th>{tk.kennzahl}</th>
                <th>{tk.vergleich}</th>
                <th className={rechts}>{tk.schwellenwert}</th>
                <th className={rechts}>{tk.aktuellerWert}</th>
                <th className={rechts}>{tk.puffer}</th>
                <th>{tk.status}</th>
                <th>{tk.pruefrhythmus}</th>
                {schreiben && <th />}
              </tr>
            </thead>
            <tbody>
              {kredit.covenants.map((c) => {
                const schwelle = c.schwellenwert ? dezimal(c.schwellenwert) : null;
                const p = pruefeCovenant({ kennzahl: c.kennzahl, vergleich: c.vergleich, schwellenwert: schwelle }, covenantWerte(werte));
                const puffer = covenantPuffer({ kennzahl: c.kennzahl, vergleich: c.vergleich, schwellenwert: schwelle }, werte);
                const istProzent = istProzentKennzahl(c.kennzahl);
                const zeige = (w: typeof schwelle) => (istProzent ? f.prozent(w, 1) : f.faktor(w));
                const sperre = c.folge === "AUSSCHUETTUNGSSPERRE";
                return (
                  <tr key={c.id}>
                    <td className="text-xs">{tk.folgen[c.folge]}</td>
                    <td className="font-medium">
                      {glossarBegriff(c.kennzahl) ? <Begriff k={glossarBegriff(c.kennzahl)!} t={t}>{c.kennzahl}</Begriff> : c.kennzahl}
                      {c.beschreibung && <div className="text-xs font-normal text-slate-500">{c.beschreibung}</div>}
                    </td>
                    <td>{c.vergleich ? t.vergleiche[c.vergleich] : "–"}</td>
                    <td className={rechts}>{zeige(schwelle)}</td>
                    <td className={rechts}>
                      {p.wert === null ? (
                        <Unbekannt t={t} />
                      ) : (
                        <MitHerleitung
                          wert={zeige(p.wert)}
                          herleitung={{
                            berechnung: t.kredite.covenantHinweis,
                            werte: [
                              [t.kennzahlen.restschuld, f.betrag(werte.restschuld)],
                              [t.kennzahlen.verkehrswert, f.betrag(werte.verkehrswert)],
                              [t.kennzahlen.istMieteJahr, f.betrag(werte.istJahr)],
                              [t.kennzahlen.kapitaldienstJahr, f.betrag(werte.kapitaldienstJahr)],
                            ],
                            stichtag: `${t.herleitung.stichtagAnsicht}: ${f.datum(stichtag)}`,
                          }}
                          t={t}
                          ausrichtung="rechts"
                        />
                      )}
                    </td>
                    <td className={rechts}>
                      {c.vergleich && schwelle !== null ? <PufferWert puffer={puffer} kennzahl={c.kennzahl} kz={werte} stichtag={stichtag} t={t} f={f} /> : "–"}
                    </td>
                    <td>{sperre ? <SperrenMarke status={sperrenStatus(puffer)} t={t} /> : <CovenantMarke eingehalten={p.eingehalten} t={t} />}</td>
                    <td className="text-sm">
                      {c.pruefrhythmus}
                      {(() => {
                        const x = termin(c);
                        const naechster = x ? testTermine(x.erster, x.monate, stichtag, plusMonate(stichtag, x.monate))[0] : null;
                        return x ? (
                          <div className="text-xs text-slate-600" data-naechster-test>
                            {tk.intervalle[String(x.monate)] ?? x.monate} · {tk.naechsterTest}: {naechster ? f.datum(naechster) : "–"}
                          </div>
                        ) : (
                          <div className="text-xs italic text-slate-500">
                            {tk.testtermine}: {tk.keinIntervall}
                          </div>
                        );
                      })()}
                      {schreiben && (
                        <details className="mt-1">
                          <summary className="cursor-pointer text-xs text-sky-700">{tk.testtermine}</summary>
                          <Formular aktion={covenantTestSetzen.bind(null, c.id)} absenden={t.allgemein.speichern} className="mt-2">
                            <Felder>
                              <Feld name="ersterTest" label={tk.ersterTest} typ="date" wert={c.ersterTest ? isoDatum(c.ersterTest) : undefined} />
                              <Auswahl name="testIntervallMonate" label={tk.testIntervall} wert={c.testIntervallMonate ? String(c.testIntervallMonate) : undefined} optionen={intervallOptionen} leerText="–" />
                            </Felder>
                          </Formular>
                        </details>
                      )}
                    </td>
                    {schreiben && (
                      <td className="text-right">
                        <Formular aktion={covenantLoeschen.bind(null, c.id)} absenden={t.allgemein.loeschen} art="gefahr" bestaetigen={t.allgemein.loeschenBestaetigen} inline />
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </Tabelle>
        )}
        {schreiben && (
          <details className="mt-4">
            <summary className="cursor-pointer text-sm font-medium text-slate-700">{t.allgemein.hinzufuegen}</summary>
            <div className="mt-3">
              <Formular aktion={covenantHinzufuegen.bind(null, id)} absenden={t.allgemein.hinzufuegen} zuruecksetzen>
                <Felder>
                  <Auswahl name="folge" label={tk.folge} wert="COVENANT" optionen={Object.entries(tk.folgen).map(([wert, text]) => ({ wert, text }))} pflicht />
                  <Feld name="kennzahl" label={tk.kennzahl} platzhalter="LTV, DSCR, ICR, DEBT_YIELD_NOI" pflicht />
                  <Auswahl name="vergleich" label={tk.vergleich} optionen={Object.entries(t.vergleiche).map(([wert, text]) => ({ wert, text }))} leerText="–" />
                  <Feld name="schwellenwert" label={tk.schwellenwert} inputMode="decimal" />
                  <Feld name="pruefrhythmus" label={tk.pruefrhythmus} />
                  <Feld name="ersterTest" label={tk.ersterTest} typ="date" />
                  <Auswahl name="testIntervallMonate" label={tk.testIntervall} optionen={intervallOptionen} leerText="–" />
                  <Feld name="beschreibung" label={tk.beschreibung} breit />
                </Felder>
              </Formular>
            </div>
          </details>
        )}
      </Karte>

      <VersicherungsauflagenKarte kontext={kontext} kreditId={kredit.id} t={t} f={f} />

      {kredit.covenants.length > 0 && (
        <Karte titel={<span id="covenant-nachweis">{t.covenantNachweis.karte}</span>}>
          <p className="mb-3 text-sm text-slate-600">{t.covenantNachweis.beschreibung}</p>
          {schreiben && (
            <Formular aktion={covenantNachweisErstellen.bind(null, id)} absenden={t.covenantNachweis.erstellen} laeuftText={t.covenantNachweis.laeuft}>
              <Felder>
                <Feld name="stichtag" label={t.covenantNachweis.stichtag} typ="date" wert={nachweisVorgabe} hinweis={t.covenantNachweis.stichtagHinweis} pflicht />
              </Felder>
            </Formular>
          )}
          <h3 className="mb-2 mt-4 text-sm font-semibold text-slate-800">{t.covenantNachweis.bisher}</h3>
          {nachweise.length === 0 ? (
            <Leer>{t.covenantNachweis.keine}</Leer>
          ) : (
            <Tabelle>
              <thead>
                <tr>
                  <th>{t.covenantNachweis.stichtag}</th>
                  <th>{t.covenantNachweis.pdf.ergebnis}</th>
                  <th>{t.covenantNachweis.erstelltSpalte}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {nachweise.map((n) => {
                  const e = gesamtErgebnis(n.inhalt as unknown as NachweisInhalt);
                  return (
                    <tr key={n.id} data-nachweis>
                      <td>{f.datum(n.stichtag)}</td>
                      <td>
                        <Marke ton={e === "verletzt" ? "schlecht" : e === "eingehalten" ? "gut" : "warnung"}>{t.covenantNachweis.ergebnis[e]}</Marke>
                      </td>
                      <td className="text-sm">
                        {f.datumZeit(n.erstelltAm)}
                        {n.erstelltVon && ` · ${n.erstelltVon}`}
                      </td>
                      <td className="text-right">
                        <a href={`/api/covenant-nachweis/${n.id}`} target="_blank" rel="noopener" className="text-teal-700 hover:underline">
                          {t.covenantNachweis.oeffnen}
                        </a>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Tabelle>
          )}
        </Karte>
      )}

      <VertragsangabenKarte art="KREDITVERTRAG" zielId={kredit.id} daten={await ladeVertragsangaben(kontext, { art: "KREDITVERTRAG", id: kredit.id })} auslesen={darfAuslesen(kontext, "KREDITVERTRAG")} t={t} f={f} />
      <SondertilgungKarte kreditId={kredit.id} eingabe={sondertilgungAusDb(kredit)} stichtag={stichtag} schreiben={schreiben} t={t} f={f} />

      <Karte titel={<span id="buchungen">{tk.buchungen}</span>}>
        {schreiben && (
          <details className="mb-4">
            <summary className="cursor-pointer text-sm font-medium text-slate-700">{tk.buchungNeu}</summary>
            <div className="mt-3">
              <Formular aktion={buchungHinzufuegen.bind(null, id)} absenden={t.allgemein.speichern} zuruecksetzen>
                <Felder>
                  <Feld name="datum" label={t.allgemein.datum} typ="date" pflicht />
                  <Auswahl name="art" label={tk.art} optionen={Object.entries(t.buchungsArten).map(([wert, text]) => ({ wert, text }))} pflicht />
                  <Feld name="betrag" label={t.allgemein.betrag} inputMode="decimal" pflicht />
                  <Feld name="saldoNach" label={tk.saldoNach} inputMode="decimal" />
                  <Feld name="notiz" label={t.allgemein.notiz} breit />
                </Felder>
              </Formular>
            </div>
          </details>
        )}
        {buchungen.length === 0 ? (
          <Leer>{tk.keineBuchungen}</Leer>
        ) : (
          <>
            <Tabelle>
              <thead>
                <tr>
                  <th>{t.allgemein.datum}</th>
                  <th>{tk.art}</th>
                  <th className={rechts}>{t.allgemein.betrag}</th>
                  <th className={rechts}>{tk.saldoNach}</th>
                  <th>{t.allgemein.notiz}</th>
                  {schreiben && <th />}
                </tr>
              </thead>
              <tbody>
                {sichtbar.map((b) => (
                  <tr key={b.id}>
                    <td className="tabular-nums">{f.datum(b.datum)}</td>
                    <td>{t.buchungsArten[b.art]}</td>
                    <td className={rechts}>{f.betrag(b.betrag)}</td>
                    <td className={rechts}>{f.betrag(b.saldoNach)}</td>
                    <td className="text-slate-500">{b.notiz}</td>
                    {schreiben && (
                      <td className="text-right">
                        <Formular aktion={buchungLoeschen.bind(null, b.id)} absenden={t.allgemein.loeschen} art="gefahr" bestaetigen={t.allgemein.loeschenBestaetigen} inline />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </Tabelle>
            {!alle && buchungen.length > SICHTBARE_BUCHUNGEN && (
              <Link href={`/gesellschaften/kredite/${id}?alle=1`} className="mt-3 inline-block text-sm text-slate-600 hover:underline">
                {fuelle(tk.alleBuchungen, { anzahl: buchungen.length })}
              </Link>
            )}
          </>
        )}
      </Karte>

      {dokumente && <DokumenteKarte checkliste={dokumente} bezug="KREDIT" id={id} t={t} />}

      <Glossar begriffe={["Restschuld", "Kapitaldienst", "Zinsbindung", "Covenant", "Ausschuettungssperre", "Headroom", "LTV", "DSCR", "ICR", "Entwurf", "Guthaben", "Cap", "Swap", "Nominal"]} t={t} />

      <Karte titel={<span id="tilgungsplaene">{tk.tilgungsplaene}</span>}>
        {kredit.tilgungsplaene.length === 0 ? (
          <Leer>{tk.keinTilgungsplan}</Leer>
        ) : (
          <>
            <div className="mb-4 flex flex-wrap gap-2">
              {kredit.tilgungsplaene.map((p) => (
                <Link
                  key={p.id}
                  href={`/gesellschaften/kredite/${id}?plan=${p.version}#tilgungsplaene`}
                  className={`rounded-md px-3 py-1.5 text-sm ring-1 ring-inset ${p.id === plan?.id ? "bg-knopf text-knopf-text ring-knopf" : "ring-slate-300 hover:bg-slate-50"}`}
                >
                  {tk.version} {p.version} · {tk.gueltigAb} {f.datum(p.gueltigAb)}
                  {p.bezeichnung && <span className="opacity-70"> · {p.bezeichnung}</span>}
                </Link>
              ))}
            </div>
            {plan && (
              <div className="max-h-[28rem] overflow-y-auto">
                <Tabelle>
                  <thead className="sticky top-0 bg-white">
                    <tr>
                      <th>{tk.faelligAm}</th>
                      <th className={rechts}>{tk.zins}</th>
                      <th className={rechts}>{tk.tilgung}</th>
                      <th className={rechts}>{tk.rate}</th>
                      <th className={rechts}>{t.kennzahlen.restschuld}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {plan.zeilen.map((z) => (
                      <tr key={z.id} className={isoDatum(z.faelligAm) <= stichtag ? "text-slate-500" : ""}>
                        <td className="tabular-nums">{f.datum(z.faelligAm)}</td>
                        <td className={rechts}>{f.betrag(z.zins)}</td>
                        <td className={rechts}>{f.betrag(z.tilgung)}</td>
                        <td className={rechts}>{f.betrag(z.rate)}</td>
                        <td className={rechts}>{f.betrag(z.restschuld)}</td>
                      </tr>
                    ))}
                  </tbody>
                </Tabelle>
              </div>
            )}
            {schreiben && plan && plan.id === neuesteVersion?.id && kredit.tilgungsplaene.length > 0 && (
              <div className="mt-3">
                <Formular
                  aktion={tilgungsplanLoeschen.bind(null, id, plan.id)}
                  absenden={`${tk.version} ${plan.version} ${t.allgemein.loeschen.toLowerCase()}`}
                  art="gefahr"
                  bestaetigen={t.allgemein.loeschenBestaetigen}
                />
              </div>
            )}
          </>
        )}
        {schreiben && (
          <details className="mt-6">
            <summary className="cursor-pointer text-sm font-medium text-slate-700">{tk.planNeu}</summary>
            <p className="mt-2 text-xs text-slate-500">{tk.planNeuHinweis}</p>
            <div className="mt-3">
              <Formular aktion={tilgungsplanBerechnen.bind(null, id)} absenden={tk.planNeu}>
                <Felder>
                  <Feld name="ab" label={tk.gueltigAb} typ="date" wert={monatsanfang(monatsNummer(stichtag) + 1)} pflicht />
                  <Feld name="bezeichnung" label={t.allgemein.bezeichnung} />
                  <Feld name="zinssatz" label={tk.sollzins} wert={f.eingabe(satz)} inputMode="decimal" pflicht />
                  <div className="text-sm sm:col-span-2" data-plan-startsaldo>
                    <span className="text-slate-500">{tk.planStartsaldoBerechnet}: </span>
                    <RestschuldWert nachweis={nachweis} t={t} f={f} ausrichtung="links" />
                    {!nachweis && (
                      <a href="#salden" className="ml-2 text-xs text-teal-700 hover:underline">
                        {tk.planStartsaldoNachtragen}
                      </a>
                    )}
                  </div>
                  <Auswahl name="zahlweise" label={tk.zahlweise} wert={kredit.zahlweise} optionen={Object.entries(t.zahlweisen).map(([wert, text]) => ({ wert, text }))} pflicht />
                  <Auswahl name="tilgungsart" label={tk.tilgungsart} wert={kredit.tilgungsart} optionen={Object.entries(t.tilgungsarten).map(([wert, text]) => ({ wert, text }))} pflicht />
                  <Feld name="ratenbetrag" label={tk.ratenbetrag} wert={f.eingabe(kredit.ratenbetrag, 2)} inputMode="decimal" hinweis={tk.ratenbetragHinweis} />
                  <Feld name="tilgungProzent" label={tk.anfaenglicheTilgung} inputMode="decimal" />
                  <Feld name="bis" label={tk.planBis} typ="date" wert={isoDatum(kredit.zinsbindungBis)} />
                </Felder>
              </Formular>
            </div>
          </details>
        )}
      </Karte>
      <NotizenKarte kontext={kontext} t={t} f={f} art="kredit" id={id} vorgeladen={notizListe} gesellschaftId={kredit.gesellschaft.id} />
    </div>
  );
}
