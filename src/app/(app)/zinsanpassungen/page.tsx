import Link from "next/link";
import type { ReactNode } from "react";
import { AuswahlFilter, FilterZeile } from "@/components/auswahl-filter";
import { Begriff, Glossar, Hinweismarke, MitHerleitung, RestschuldWert, Unbekannt, type HerleitungDaten } from "@/components/herleitung";
import { Kachel, Kacheln, Karte, Leer, Marke, Seitenkopf, Tabelle, rechts } from "@/components/ui";
import { fuelle, texte, type Texte } from "@/i18n";
import { ansichtStichtag, pruefeZugriff } from "@/lib/auth/kontext";
import { plusTage } from "@/lib/datum";
import { ladeRechengrundlage } from "@/lib/daten/portfolio";
import { auswahlOptionen, einParam } from "@/lib/filter";
import { formatierer, type Formatierer } from "@/lib/format";
import { dezimal, type Decimal } from "@/lib/geld";
import type { GesicherterSatz, KreditDaten } from "@/lib/kredit";
import { mitZinsanpassung, ZINSANPASSUNG_HINWEIS_TAGE, zinsanpassungPrognose, type ZinsanpassungPrognose } from "@/lib/zinsanpassung";
import { ExportDaten } from "@/components/export-daten";
import { exportKopf } from "@/lib/export/seiten/kopf";
import { exportZinsanpassungen } from "@/lib/export/seiten/finanzierung";

const PFAD = "/zinsanpassungen";

export default async function ZinsanpassungenSeite({ searchParams }: PageProps<"/zinsanpassungen">) {
  const kontext = await pruefeZugriff("gesellschaften");
  const t = texte(kontext.mandant.sprache);
  const tz = t.zinsanpassungen;
  const f = formatierer(kontext.mandant);
  const sp = await searchParams;
  const filter = { g: einParam(sp.g) };
  const stichtag = ansichtStichtag(kontext);

  const basis = await ladeRechengrundlage(kontext, { bereich: true });
  const variable = basis.kredite.filter((k) => mitZinsanpassung(k, stichtag));
  const angabenDb = await kontext.db.kredit.findMany({
    where: { id: { in: variable.map((k) => k.id) } },
    select: { id: true, bank: true, gesellschaft: { select: { id: true, name: true } } },
  });
  const angabe = new Map(angabenDb.map((a) => [a.id, a]));
  const gesellschaften = [...new Map(angabenDb.map((a) => [a.gesellschaft.id, a.gesellschaft])).values()].sort((a, b) => a.name.localeCompare(b.name, "de"));
  const zeilen = variable
    .filter((k) => !filter.g || k.gesellschaftId === filter.g)
    .map((k) => ({ k, p: zinsanpassungPrognose(k, basis.referenzwerte, stichtag) }))
    .sort((a, b) => (a.p.termin?.naechste ?? "9999").localeCompare(b.p.termin?.naechste ?? "9999") || a.k.bezeichnung.localeCompare(b.k.bezeichnung, "de"));

  const grenze = plusTage(stichtag, ZINSANPASSUNG_HINWEIS_TAGE);
  const bald = zeilen.filter((z) => z.p.termin && z.p.termin.naechste <= grenze).length;
  const naechste = zeilen.find((z) => z.p.termin)?.p.termin?.naechste ?? null;
  const mitJahr = zeilen.filter((z) => z.p.veraenderungZinsJahr !== null);
  const summeJahr = mitJahr.reduce((s, z) => s.plus(z.p.veraenderungZinsJahr!), dezimal(0));
  const ohneJahr = zeilen.length - mitJahr.length;
  const referenz = zeilen.find((z) => z.p.referenzHeute)?.p.referenzHeute ?? null;

  return (
    <div className="space-y-6">
      {zeilen.length > 0 && (
        <ExportDaten
          modell={() =>
          exportZinsanpassungen(
            zeilen.map(({ k, p }) => ({ kredit: k.bezeichnung, gesellschaft: angabe.get(k.id)?.gesellschaft.name ?? "", bank: angabe.get(k.id)?.bank ?? null, p })),
            { stichtag, grenze, filter: filter.g ? [gesellschaften.find((g) => g.id === filter.g)?.name ?? ""] : [] },
            exportKopf(kontext),
            t,
            f,
          )}
        />
      )}
      <Seitenkopf titel={t.navigation.zinsanpassungen} beschreibung={t.seiten.zinsanpassungen} />
      {gesellschaften.length > 1 && (
        <FilterZeile>
          <AuswahlFilter name="g" label={tz.gesellschaft} optionen={auswahlOptionen(PFAD, filter, "g", t.listen.alleGesellschaften, gesellschaften)} />
        </FilterZeile>
      )}
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" data-prognose-hinweis>
        <strong>
          <Begriff k="PrognoseHeute" t={t}>{tz.prognose}</Begriff>:
        </strong>{" "}
        {referenz ? fuelle(tz.prognoseHinweis, { referenz: referenz.referenz, datum: f.datum(referenz.stichtag) }) : tz.prognoseHinweis.replace(/\s*\(.*?\)/, "")}
      </div>

      {zeilen.length === 0 ? (
        <Leer>{tz.keine}</Leer>
      ) : (
        <>
          <Kacheln>
            <Kachel titel={tz.kacheln.anzahl} wert={zeilen.length} unter={fuelle(tz.kacheln.anzahlUnter, { bald })} ton={bald > 0 ? "warnung" : undefined} />
            <Kachel titel={tz.kacheln.naechste} wert={naechste ? f.datum(naechste) : <Unbekannt t={t} />} />
            <Kachel
              titel={tz.kacheln.zinsJahr}
              wert={
                mitJahr.length === 0 ? (
                  <Unbekannt t={t} />
                ) : (
                  <>
                    {vorzeichen(summeJahr, f, true)}
                    {ohneJahr > 0 && <Hinweismarke>{t.kreditspiegel.unvollstaendig}</Hinweismarke>}
                  </>
                )
              }
              unter={tz.kacheln.zinsJahrUnter}
              ton={summeJahr.greaterThan(0) ? "warnung" : undefined}
            />
          </Kacheln>

          <Karte titel={tz.tabelle}>
            <Tabelle className="text-xs">
              <thead>
                <tr>
                  <th>{tz.kredit}</th>
                  <th>{tz.gesellschaft}</th>
                  <th>
                    <Begriff k="Zinsanpassung" t={t}>{tz.naechste}</Begriff>
                  </th>
                  <th className={rechts}>
                    <Begriff k="Referenzzins" t={t}>{tz.referenzHeute}</Begriff>
                  </th>
                  <th className={rechts}>
                    <Begriff k="Marge" t={t}>{tz.marge}</Begriff>
                  </th>
                  <th className={rechts}>
                    <Begriff k="Floor" t={t}>{tz.floor}</Begriff>
                  </th>
                  <th className={rechts}>{tz.satzAktuell}</th>
                  <th className={rechts}>{tz.satzNeu}</th>
                  <th className={rechts}>{tz.restschuld}</th>
                  <th className={rechts}>{tz.rateAktuell}</th>
                  <th className={rechts}>{tz.rateNeu}</th>
                  <th className={rechts}>{tz.veraenderung}</th>
                  <th className={rechts}>{tz.veraenderungJahr}</th>
                </tr>
              </thead>
              <tbody>
                {zeilen.map(({ k, p }) => {
                  const a = angabe.get(k.id);
                  return (
                    <tr key={k.id} id={`kredit-${k.id}`} className={p.termin && p.termin.naechste <= grenze ? "bg-amber-50/40" : undefined}>
                      <td>
                        <Link href={`/gesellschaften/kredite/${k.id}`} className="font-medium hover:underline">
                          {k.bezeichnung}
                        </Link>
                        {a?.bank && <div className="text-slate-500">{a.bank}</div>}
                      </td>
                      <td>{a && <Link href={`/gesellschaften/${a.gesellschaft.id}`} className="hover:underline">{a.gesellschaft.name}</Link>}</td>
                      <td data-sortwert={p.termin?.naechste ?? ""}>
                        <TerminWert k={k} p={p} t={t} f={f} />
                      </td>
                      <td className={rechts} data-sortwert={p.referenzHeute?.satz.toFixed(6) ?? ""}>
                        {p.referenzHeute ? (
                          <MitHerleitung
                            wert={f.prozent(p.referenzHeute.satz, 3)}
                            herleitung={{ berechnung: `${p.referenzHeute.referenz}`, quelle: tz.herleitung.quelleReferenz, stichtag: f.datum(p.referenzHeute.stichtag) }}
                            t={t}
                            ausrichtung="rechts"
                          />
                        ) : (
                          <Unbekannt t={t} grund={tz.fehlt.referenzwert} />
                        )}
                        <div className="text-slate-500">{k.referenzzins}</div>
                      </td>
                      <td className={rechts} data-sortwert={k.marge?.toFixed(6) ?? ""}>{k.marge ? f.prozent(k.marge, 2) : <Unbekannt t={t} />}</td>
                      <td className={rechts} data-sortwert={p.floor.toFixed(6)}>
                        {p.floorErfasst ? f.prozent(p.floor, 2) : <span className="text-slate-500" title={tz.floorStandard}>{f.prozent(p.floor, 2)}*</span>}
                      </td>
                      <td className={rechts} data-sortwert={p.satzAktuell?.satz.toFixed(6) ?? ""}>
                        <SatzWert s={p.satzAktuell} p={p} k={k} art="aktuell" t={t} f={f} />
                      </td>
                      <td className={rechts} data-sortwert={p.satzNeu?.satz.toFixed(6) ?? ""}>
                        <SatzWert s={p.satzNeu} p={p} k={k} art="neu" t={t} f={f} />
                      </td>
                      <td className={rechts} data-sortwert={p.restschuld?.betrag.toFixed(2) ?? ""}>
                        <RestschuldWert nachweis={p.restschuld} kreditId={k.id} t={t} f={f} />
                      </td>
                      <td className={rechts} data-sortwert={p.rateAktuell?.toFixed(2) ?? ""}>
                        <RateWert rate={p.rateAktuell} zins={p.zinsAktuell} p={p} k={k} t={t} f={f} />
                      </td>
                      <td className={rechts} data-sortwert={p.rateNeu?.toFixed(2) ?? ""}>
                        <RateWert rate={p.rateNeu} zins={p.zinsNeu} p={p} k={k} t={t} f={f} prognose />
                      </td>
                      <td className={rechts} data-sortwert={p.veraenderungRate?.toFixed(2) ?? ""}>
                        {p.veraenderungRate === null ? <Unbekannt t={t} /> : <DeltaText d={p.veraenderungRate} f={f} />}
                        {p.zinsAktuell && p.zinsNeu && (
                          <div className="text-slate-500">
                            {tz.zinsNeu}: <DeltaText d={p.zinsNeu.minus(p.zinsAktuell)} f={f} />
                          </div>
                        )}
                      </td>
                      <td className={rechts} data-sortwert={p.veraenderungZinsJahr?.toFixed(2) ?? ""}>
                        {p.veraenderungZinsJahr === null ? (
                          <Unbekannt t={t} />
                        ) : (
                          <MitHerleitung
                            wert={<DeltaText d={p.veraenderungZinsJahr} f={f} />}
                            herleitung={{
                              berechnung: fuelle(tz.herleitung.jahr, { n: p.zahlungenJeJahr }),
                              werte: [
                                [tz.zinsAktuell, f.betrag(p.zinsAktuell)],
                                [tz.zinsNeu, f.betrag(p.zinsNeu)],
                              ],
                              hinweis: tz.prognose,
                            }}
                            t={t}
                            ausrichtung="rechts"
                          />
                        )}
                        <div>
                          <Marke ton="warnung">{tz.prognose}</Marke>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Tabelle>
            <p className="mt-2 text-xs text-slate-500">* {tz.floorStandard}</p>
          </Karte>
          <Glossar begriffe={["Zinsanpassung", "Referenzzins", "Marge", "Floor", "PrognoseHeute", "Cap", "Swap", "Restschuld"]} t={t} />
        </>
      )}
    </div>
  );
}

function vorzeichen(w: Decimal, f: Formatierer, ganz = false) {
  return `${w.greaterThan(0) ? "+" : ""}${ganz ? f.betragGanz(w) : f.betrag(w)}`;
}

function DeltaText({ d, f }: { d: Decimal; f: Formatierer }) {
  return <span className={d.greaterThan(0) ? "text-red-700" : d.lessThan(0) ? "text-emerald-700" : "text-slate-500"}>{vorzeichen(d, f)}</span>;
}

function fehltText(p: ZinsanpassungPrognose, t: Texte) {
  return p.fehlt.map((x) => t.zinsanpassungen.fehlt[x]);
}

function TerminWert({ k, p, t, f }: { k: KreditDaten; p: ZinsanpassungPrognose; t: Texte; f: Formatierer }) {
  const tz = t.zinsanpassungen;
  if (!p.termin) {
    return (
      <MitHerleitung
        wert={<Unbekannt t={t} />}
        herleitung={{ fehlt: fehltText(p, t), nachtragen: [{ href: `/gesellschaften/kredite/${k.id}/bearbeiten`, text: tz.herleitung.nachtragen }] }}
        t={t}
      />
    );
  }
  const x = p.termin;
  return (
    <>
      <MitHerleitung
        wert={<span className="font-medium">{f.datum(x.naechste)}</span>}
        herleitung={{
          berechnung: fuelle(tz.herleitung.termin, { basis: f.datum(x.basis), monate: x.monate }),
          werte: [
            [tz.alle.replace("{monate}", String(x.monate)), tz.intervallHerkunft[x.intervallHerkunft]],
            [tz.naechste, fuelle(tz.terminHerkunft[x.terminHerkunft], { datum: f.datum(x.basis) })],
          ],
        }}
        t={t}
      />
      {x.letzte && <div className="text-slate-500">{fuelle(tz.letzte, { datum: f.datum(x.letzte) })}</div>}
    </>
  );
}

function SatzWert({ s, p, k, art, t, f }: { s: GesicherterSatz | null; p: ZinsanpassungPrognose; k: KreditDaten; art: "aktuell" | "neu"; t: Texte; f: Formatierer }) {
  const tz = t.zinsanpassungen;
  const ref = art === "neu" ? p.referenzHeute : p.referenzLetzte;
  const werte: Array<[ReactNode, ReactNode]> = [];
  if (ref) werte.push([`${ref.referenz} (${f.datum(ref.stichtag)})`, f.prozent(ref.satz, 3)]);
  werte.push([tz.floor, p.floorErfasst ? f.prozent(p.floor, 2) : tz.floorStandard]);
  werte.push([tz.marge, f.prozent(k.marge, 2)]);
  for (const teil of s?.teile ?? []) {
    if (!teil.sicherung) continue;
    werte.push([`${t.zinssicherungen.arten[teil.sicherung.art]} ${f.prozent(teil.sicherung.satz, 2)}`, `${f.prozent(teil.anteil.times(100), 0)}: ${f.prozent(teil.satz, 3)}`]);
  }
  const fehlt = s ? undefined : fehltText(p, t);
  const herleitung: HerleitungDaten = {
    berechnung: `${tz.herleitung.satz}. ${art === "neu" ? tz.herleitung.satzNeu : fuelle(tz.herleitung.satzAktuell, { datum: f.datum(p.termin?.letzte) })}`,
    werte,
    quelle: tz.herleitung.quelleReferenz,
    stichtag: ref ? f.datum(ref.stichtag) : undefined,
    fehlt,
    hinweis: art === "neu" ? tz.prognose : undefined,
    nachtragen: !ref ? [{ href: "/gesellschaften/referenzzinsen", text: tz.herleitung.nachtragenReferenz }] : undefined,
  };
  return <MitHerleitung wert={s ? <span className={art === "neu" ? "font-semibold" : undefined}>{f.prozent(s.satz, 3)}</span> : <Unbekannt t={t} />} herleitung={herleitung} t={t} ausrichtung="rechts" />;
}

function RateWert({ rate, zins, p, k, t, f, prognose = false }: { rate: Decimal | null; zins: Decimal | null; p: ZinsanpassungPrognose; k: KreditDaten; t: Texte; f: Formatierer; prognose?: boolean }) {
  const tz = t.zinsanpassungen;
  const formel = k.tilgungsart === "ANNUITAET" ? tz.herleitung.rateAnnuitaet : k.tilgungsart === "RATENTILGUNG" ? tz.herleitung.rateRatentilgung : tz.herleitung.rateEndfaellig;
  return (
    <>
      <MitHerleitung
        wert={rate === null ? <Unbekannt t={t} /> : f.betrag(rate)}
        herleitung={{
          berechnung: `${fuelle(tz.herleitung.zins, { n: p.zahlungenJeJahr })}. ${formel}`,
          werte: [
            [tz.restschuld, p.restschuld ? `${f.betrag(p.restschuld.betrag)} (${f.datum(p.restschuld.stichtag)})` : t.allgemein.unbekannt],
            [prognose ? tz.zinsNeu : tz.zinsAktuell, f.betrag(zins)],
          ],
          fehlt: rate === null ? fehltText(p, t) : undefined,
          hinweis: prognose ? tz.prognose : undefined,
        }}
        t={t}
        ausrichtung="rechts"
      />
      {zins !== null && <div className="text-slate-500">{prognose ? tz.zinsNeu : tz.zinsAktuell}: {f.betrag(zins)}</div>}
    </>
  );
}
