import Link from "next/link";
import { MitHerleitung, Hinweismarke, Unbekannt } from "@/components/herleitung";
import { EntwicklungMarke, RueckstandVerlauf, entwicklungTooltip } from "@/components/rueckstand";
import { ExportDaten } from "@/components/export-daten";
import { exportKopf } from "@/lib/export/seiten/kopf";
import { exportRueckstaende } from "@/lib/export/seiten/vermietungslisten";
import { Seitennavigation } from "@/components/seitennavigation";
import { Kachel, Kacheln, Leer, Reiter, Seitenkopf, Tabelle, knopfKlasse, rechts } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { bereichsSicht } from "@/lib/auth/auswahl";
import { darf } from "@/lib/auth/rechte";
import { formatMonat, istIsoDatum } from "@/lib/datum";
import { erlaubt } from "@/lib/daten/portfolio";
import { ladeRueckstaende, vergleichGrundText } from "@/lib/daten/rueckstaende";
import { formatierer } from "@/lib/format";
import type { Decimal } from "@/lib/geld";
import {
  ENTWICKLUNGEN,
  RUECKSTAND_FILTER,
  VERGLEICH_ZURUECK,
  nachVeraenderung,
  passtFilter,
  rueckstandSummen,
  type RueckstandFilter,
  type RueckstandVergleich,
} from "@/lib/rueckstand";
import { seitenweise, zahlWert } from "@/lib/seiten";

const ein = (w: string | string[] | undefined) => (typeof w === "string" ? w : undefined);
const mitVorzeichen = (d: Decimal, text: string) => (d.greaterThan(0) ? `+${text}` : text);

export default async function RueckstaendeSeite({ searchParams }: PageProps<"/rueckstaende">) {
  const sp = await searchParams;
  const kontext = await pruefeZugriff("mieter");
  const t = texte(kontext.mandant.sprache);
  const f = formatierer(kontext.mandant);
  const tr = t.rueckstaende;

  const filter: RueckstandFilter = RUECKSTAND_FILTER.find((x) => x === sp.filter) ?? "alle";
  const hausFilter = ein(sp.haus) || undefined;
  const suche = (ein(sp.q) ?? "").trim().toLowerCase();
  const monatEingabe = ein(sp.monat) ?? "";
  const monat = /^\d{4}-\d{2}$/.test(monatEingabe) && istIsoDatum(`${monatEingabe}-01`) ? `${monatEingabe}-01` : null;
  const zurueck = VERGLEICH_ZURUECK.find((z) => String(z) === sp.vergleich) ?? 1;
  const vergleich: RueckstandVergleich = monat ? { monat } : { zurueck };
  const vergleichName = monat ? formatMonat(monat, f.sprache) : tr.vergleichZurueck[zurueck];

  const sicht = await bereichsSicht(kontext);
  const hausIds = erlaubt(sicht.hausIds, hausFilter);
  const [haeuser, alle] = await Promise.all([
    kontext.db.haus.findMany({ where: { id: erlaubt(sicht.hausIds) }, orderBy: { bezeichnung: "asc" }, select: { id: true, bezeichnung: true } }),
    ladeRueckstaende(kontext, hausIds, vergleich),
  ]);
  const gesucht = nachVeraenderung(alle.filter((z) => !suche || z.mieter.name.toLowerCase().includes(suche)));
  const auswahl = gesucht.filter((z) => passtFilter(z, filter));
  const summen = rueckstandSummen(auswahl);
  const seite = seitenweise(auswahl, sp, [
    (z) => z.mieter.name,
    (z) => `${z.einheit.haus} ${z.einheit.bezeichnung}`,
    (z) => zahlWert(z.aktuell.betrag),
    (z) => zahlWert(z.vergleich.betrag),
    (z) => zahlWert(z.veraenderung),
    (z) => zahlWert(z.monatsmieten),
    (z) => z.seit?.monat ?? null,
    null,
  ]);

  const link = (werte: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const alleWerte = { filter, haus: hausFilter, q: suche || undefined, vergleich: monat ? undefined : String(zurueck), monat: monat ? monatEingabe : undefined, ...werte };
    for (const [k, v] of Object.entries(alleWerte)) if (v && !(k === "filter" && v === "alle") && !(k === "vergleich" && v === "1")) p.set(k, v);
    const q = p.toString();
    return `/rueckstaende${q ? `?${q}` : ""}`;
  };
  const anzahlFilter = (x: RueckstandFilter) => gesucht.filter((z) => passtFilter(z, x)).length;
  const schreiben = darf(kontext.rechte, "mieter", "schreiben") && kontext.rechte.hausverwaltungsdetails;
  const stichtage = (liste: Array<string | null>) => [...new Set(liste.filter((x): x is string => !!x))].sort().reverse().slice(0, 4).map((x) => f.datum(x)).join(", ");
  const unvollstaendig = (n: number) => (n > 0 ? <Hinweismarke>{fuelle(tr.summeUnvollstaendig, { anzahl: n })}</Hinweismarke> : null);

  return (
    <div className="space-y-6">
      {auswahl.length > 0 && (
        <ExportDaten
          modell={() =>
          exportRueckstaende(
            {
              vergleichName,
              zeilen: auswahl.map((z) => ({ ...z, mieter: z.mieter.name, haus: z.einheit.haus, einheit: z.einheit.bezeichnung })),
              filter: [filter !== "alle" ? tr.filter[filter] : "", hausFilter ? (haeuser.find((h) => h.id === hausFilter)?.bezeichnung ?? "") : "", suche ? `„${suche}“` : ""],
            },
            exportKopf(kontext),
            t,
            f,
          )}
        />
      )}
      <Seitenkopf titel={tr.titel} beschreibung={t.seiten.rueckstaende} />
      {kontext.standZum && <p className="text-sm text-slate-600">{tr.standHinweis}</p>}

      <Kacheln>
        <Kachel
          titel={tr.kachelAktuell}
          wert={
            <>
              <MitHerleitung
                wert={f.betrag(summen.aktuell)}
                herleitung={{ berechnung: `${tr.formelSumme} ${tr.formelAktuell}`, werte: [[tr.mieter, String(auswahl.length)]], stichtag: stichtage(auswahl.map((z) => z.aktuell.stichtag)) }}
                t={t}
              />
              {unvollstaendig(summen.aktuellUnbekannt)}
            </>
          }
          ton={summen.aktuell.greaterThan(0) ? "schlecht" : undefined}
          unter={fuelle(tr.summe, { anzahl: auswahl.length })}
        />
        <Kachel
          titel={fuelle(tr.kachelVergleich, { vergleich: vergleichName })}
          wert={
            <>
              <MitHerleitung
                wert={f.betrag(summen.vergleich)}
                herleitung={{ berechnung: `${tr.formelSumme} ${fuelle(tr.formelVergleich, { monat: vergleichName })}`, stichtag: stichtage(auswahl.map((z) => z.vergleich.stichtag)) }}
                t={t}
              />
              {unvollstaendig(summen.vergleichUnbekannt)}
            </>
          }
        />
        <Kachel
          titel={tr.kachelVeraenderung}
          wert={<MitHerleitung wert={mitVorzeichen(summen.veraenderung, f.betrag(summen.veraenderung))} herleitung={{ berechnung: tr.formelVeraenderung, hinweis: tr.kachelVeraenderungUnter }} t={t} />}
          ton={summen.veraenderung.greaterThan(0) ? "schlecht" : summen.veraenderung.lessThan(0) ? "gut" : undefined}
          unter={tr.kachelVeraenderungUnter}
        />
        <Kachel
          titel={tr.kategorien}
          wert={
            <div className="flex flex-wrap gap-1.5 text-sm font-normal" data-kategorien>
              {ENTWICKLUNGEN.map((e) => (
                <span key={e} className="inline-flex items-center gap-1" data-anzahl={e}>
                  <EntwicklungMarke entwicklung={e} titel={tr.entwicklungen[e]} t={t} />
                  <span className="tabular-nums">{summen.anzahl[e]}</span>
                </span>
              ))}
            </div>
          }
        />
      </Kacheln>

      {schreiben && (
        <p className="text-sm">
          <Link href="/mailversand/neu?anlass=RUECKSTAND" className="font-medium text-teal-700 hover:underline">
            ✉ {t.fristen.anfrageHvAlle}
          </Link>
          <span className="ml-2 text-xs text-slate-500">{t.fristen.anfrageHvHinweis}</span>
        </p>
      )}

      <div>
        <Reiter eintraege={RUECKSTAND_FILTER.map((x) => ({ href: link({ filter: x, seite: undefined }), text: `${tr.filter[x]} (${anzahlFilter(x)})`, aktiv: filter === x }))} />
        <form className="mb-4 flex flex-wrap items-end gap-2 text-sm" action="/rueckstaende">
          {filter !== "alle" && <input type="hidden" name="filter" value={filter} />}
          <select name="haus" defaultValue={hausFilter ?? ""} aria-label={tr.alleHaeuser} className="max-w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5">
            <option value="">{tr.alleHaeuser}</option>
            {haeuser.map((h) => (
              <option key={h.id} value={h.id}>
                {h.bezeichnung}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-1.5">
            <span className="text-slate-600">{tr.vergleichMit}</span>
            <select name="vergleich" defaultValue={String(zurueck)} className="max-w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5" data-vergleich>
              {VERGLEICH_ZURUECK.map((z) => (
                <option key={z} value={z}>
                  {tr.vergleichZurueck[z]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1.5" title={tr.vergleichMonatHinweis}>
            <span className="text-slate-600">{tr.vergleichMonat}</span>
            <input type="month" name="monat" defaultValue={monat ? monatEingabe : ""} className="rounded-md border border-slate-300 bg-white px-2.5 py-1" />
          </label>
          <input name="q" defaultValue={suche} placeholder={tr.suche} className="max-w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5" />
          <button className={knopfKlasse("sekundaer")}>{tr.anzeigen}</button>
        </form>

        <details className="mb-3 text-xs text-slate-600">
          <summary className="cursor-pointer select-none">ⓘ {t.herleitung.berechnung}</summary>
          <dl className="mt-2 grid gap-1.5 sm:grid-cols-2">
            {[
              [tr.aktuell, tr.formelAktuell],
              [fuelle(tr.vergleich, { vergleich: vergleichName }), fuelle(tr.formelVergleich, { monat: vergleichName })],
              [tr.veraenderung, tr.formelVeraenderung],
              [tr.monatsmieten, `${tr.formelMonatsmieten}. ${tr.hinweisMonatsmieten}`],
              [tr.seit, tr.formelSeit],
              [tr.verlauf, tr.formelVerlauf],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="font-medium text-slate-500">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </details>

        <div className="rounded-xl border border-slate-200 bg-white">
          {auswahl.length === 0 ? (
            <div className="px-5">
              <Leer>{tr.keine}</Leer>
            </div>
          ) : (
            <>
              <Tabelle seite={seite}>
                <thead>
                  <tr>
                    <th>{tr.mieter}</th>
                    <th>{tr.hausEinheit}</th>
                    <th className={rechts}>{tr.aktuell}</th>
                    <th className={rechts}>{fuelle(tr.vergleich, { vergleich: vergleichName })}</th>
                    <th className={rechts}>
                      {tr.entwicklung} / {tr.veraenderung}
                      <div className="text-xs font-normal normal-case text-slate-500">€ / {tr.inMonatsmieten}</div>
                    </th>
                    <th className={rechts}>{tr.monatsmieten}</th>
                    <th>{tr.seit}</th>
                    <th>{tr.verlauf}</th>
                  </tr>
                </thead>
                <tbody>
                  {seite.zeilen.map((z) => {
                    const grund = z.vergleich.betrag === null || z.aktuell.betrag === null ? vergleichGrundText(z, z.beginn, t, f) : "";
                    const titel = entwicklungTooltip(z, grund, t, f);
                    return (
                      <tr key={z.id} className="hover:bg-slate-50" data-rueckstand-zeile={z.mieter.name} data-entwicklung={z.entwicklung}>
                        <td>
                          <Link href={`/mieter/vertraege/${z.id}`} className="font-medium hover:underline">
                            {z.mieter.name}
                          </Link>
                          {z.ende && <div className="text-xs text-slate-500">– {f.datum(z.ende)}</div>}
                        </td>
                        <td>
                          <Link href={`/haeuser/${z.einheit.hausId}`} className="hover:underline">
                            {z.einheit.haus}
                          </Link>
                          <div className="text-xs text-slate-500">{z.einheit.bezeichnung}</div>
                        </td>
                        <td className={rechts} title={`${z.aktuell.quelle ?? ""}`}>
                          {z.aktuell.betrag === null ? <Unbekannt t={t} grund={grund} /> : <span className={z.aktuell.betrag.greaterThan(0) ? "font-medium" : "text-slate-500"}>{f.betrag(z.aktuell.betrag)}</span>}
                          <div className="text-xs text-slate-500">{f.datum(z.aktuell.stichtag)}</div>
                        </td>
                        <td className={rechts} title={z.vergleich.quelle ?? grund}>
                          {z.vergleich.betrag === null ? <Unbekannt t={t} grund={grund} /> : f.betrag(z.vergleich.betrag)}
                          <div className="text-xs text-slate-500">{z.vergleich.stichtag ? f.datum(z.vergleich.stichtag) : z.vergleichMonat ? formatMonat(z.vergleichMonat, f.sprache) : ""}</div>
                        </td>
                        <td className={rechts} data-sortwert={z.veraenderung?.toFixed(2) ?? ""}>
                          <div className="mb-0.5">
                            <EntwicklungMarke entwicklung={z.entwicklung} titel={titel} t={t} />
                          </div>
                          {z.veraenderung === null ? (
                            <span className="text-slate-500" title={grund}>
                              –
                            </span>
                          ) : (
                            <>
                              <span title={titel}>{mitVorzeichen(z.veraenderung, f.betrag(z.veraenderung))}</span>
                              <div className="text-xs text-slate-500">{z.veraenderungMonatsmieten ? mitVorzeichen(z.veraenderungMonatsmieten, f.faktor(z.veraenderungMonatsmieten, 1)) : "–"}</div>
                            </>
                          )}
                        </td>
                        <td className={rechts} title={`${tr.formelMonatsmieten}: ${f.betrag(z.aktuell.betrag)} ÷ ${f.betrag(z.monatsmiete)} (${z.monatsmieteBasis === "soll" ? tr.sollMieteBasis : tr.istMiete})`}>
                          {z.monatsmieten === null ? <Unbekannt t={t} /> : f.faktor(z.monatsmieten, 1)}
                        </td>
                        <td title={tr.formelSeit}>
                          {z.seit ? (z.seit.sicher ? formatMonat(z.seit.monat, f.sprache) : fuelle(tr.seitSpaetestens, { monat: formatMonat(z.seit.monat, f.sprache) })) : "–"}
                          {z.dauerMonate !== null && <div className="text-xs text-slate-500">{fuelle(tr.dauer, { anzahl: z.dauerMonate })}</div>}
                        </td>
                        <td>
                          <RueckstandVerlauf verlauf={z.verlauf} entwicklung={z.entwicklung} t={t} f={f} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr data-summenzeile>
                    <td colSpan={2}>{fuelle(tr.summe, { anzahl: auswahl.length })}</td>
                    <td className={rechts}>
                      {f.betrag(summen.aktuell)}
                      {unvollstaendig(summen.aktuellUnbekannt)}
                    </td>
                    <td className={rechts}>
                      {f.betrag(summen.vergleich)}
                      {unvollstaendig(summen.vergleichUnbekannt)}
                    </td>
                    <td className={rechts}>{mitVorzeichen(summen.veraenderung, f.betrag(summen.veraenderung))}</td>
                    <td colSpan={3} className="text-xs font-normal">
                      {ENTWICKLUNGEN.filter((e) => e !== "unbekannt" || summen.anzahl.unbekannt > 0)
                        .map((e) => `${tr.entwicklungen[e]}: ${summen.anzahl[e]}`)
                        .join(" · ")}
                    </td>
                  </tr>
                </tfoot>
              </Tabelle>
              <Seitennavigation seite={seite} pfad="/rueckstaende" sp={sp} t={t} f={f} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
