import Link from "next/link";
import type { ReactNode } from "react";
import { AuswahlFilter, FilterZeile } from "@/components/auswahl-filter";
import { Bearbeitbar } from "@/components/bearbeitbar";
import { Liniendiagramm } from "@/components/diagramme";
import { Begriff, Glossar, Hinweismarke, MitHerleitung, Unbekannt } from "@/components/herleitung";
import { Kachel, Kacheln, Karte, Leer, Seitenkopf, Tabelle, rechts } from "@/components/ui";
import { fuelle, texte, type Texte } from "@/i18n";
import { ansichtStichtag, pruefeZugriff } from "@/lib/auth/kontext";
import { bearbeitenRechte, ladeWertquellen } from "@/lib/daten/bearbeiten";
import { ladeGesellschaftKonten, rechneReichweite, type GesellschaftKonten } from "@/lib/daten/kapitaldienst";
import { BEDEUTUNG_FARBE, DIAGRAMM_FARBEN } from "@/lib/farben";
import { auswahlOptionen, einParam } from "@/lib/filter";
import { formatierer, type Formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import { AUSREISSER_PROZENT, REICHWEITE_HINWEIS_QUARTALE, reichweiteSortwert, type Reichweite } from "@/lib/reichweite";
import { quartalImJahr, quartalJahr, quartalsende, quartalVonDatum, type QuartalNr } from "@/lib/quartalszahlungen";
import { ReichtBis, reichweiteSatz } from "@/components/reichweite";

const PFAD = "/reichweite";

export default async function ReichweiteSeite({ searchParams }: PageProps<"/reichweite">) {
  const kontext = await pruefeZugriff("gesellschaften");
  const t = texte(kontext.mandant.sprache);
  const tr = t.reichweite;
  const f = formatierer(kontext.mandant);
  const sp = await searchParams;
  const stichtag = ansichtStichtag(kontext);
  const filter = { g: einParam(sp.g) };
  const { liste, referenzwerte } = await ladeGesellschaftKonten(kontext, stichtag);
  const zeilen = liste
    .filter((g) => !filter.g || g.id === filter.g)
    .map((g) => ({ g, r: rechneReichweite(g, stichtag, referenzwerte) }))
    // kritisch zuerst: kürzeste Reichweite oben, „unbekannt“ am Ende
    .sort((a, b) => (reichweiteSortwert(a.r) ?? 1e9) - (reichweiteSortwert(b.r) ?? 1e9) || a.g.name.localeCompare(b.g.name, "de"));
  const name = (q: QuartalNr) => fuelle(t.kapitaldienstQuartal.quartalName, { q: quartalImJahr(q), jahr: quartalJahr(q) });
  const darf = bearbeitenRechte(kontext).gesellschaften;
  const quellen = await ladeWertquellen(kontext, "Gesellschaft", zeilen.map((z) => z.g.id));
  const kurz = zeilen.filter((z) => z.r.status.art === "endet" && z.r.status.quartaleBisLuecke < REICHWEITE_HINWEIS_QUARTALE);
  const unbekannt = zeilen.filter((z) => z.r.status.art === "unbekannt");

  return (
    <div className="max-w-7xl space-y-6">
      <Seitenkopf titel={t.navigation.reichweite} beschreibung={t.seiten.reichweite} />
      {liste.length > 1 && (
        <FilterZeile>
          <AuswahlFilter name="g" label={t.kapitaldienstQuartal.gesellschaft} optionen={auswahlOptionen(PFAD, filter, "g", t.listen.alleGesellschaften, liste.map((g) => ({ id: g.id, name: g.name })))} />
        </FilterZeile>
      )}
      {zeilen.length === 0 ? (
        <Leer>{tr.keine}</Leer>
      ) : (
        <>
          <Kacheln>
            <Kachel titel={fuelle(tr.kacheln.kurz, { anzahl: REICHWEITE_HINWEIS_QUARTALE })} wert={kurz.length} ton={kurz.length > 0 ? "warnung" : undefined} />
            <Kachel titel={tr.kacheln.gesellschaften} wert={zeilen.length} />
            <Kachel titel={tr.kacheln.unbekannt} wert={unbekannt.length} />
          </Kacheln>
          <Karte titel={`${tr.reichtBis} · ${tr.kritischZuerst}`}>
            <Tabelle>
              <thead>
                <tr>
                  <th>{t.kapitaldienstQuartal.gesellschaft}</th>
                  <th>
                    <Begriff k="Reichweite" t={t}>{tr.reichtBis}</Begriff>
                  </th>
                  <th className={rechts}>{tr.start}</th>
                  <th className={rechts}>
                    <Begriff k="Zufluss" t={t}>{tr.zufluss}</Begriff>
                  </th>
                  <th className={rechts}>{tr.kapitaldienst}</th>
                  <th className={rechts}>
                    <Begriff k="Mindestpuffer" t={t}>{tr.mindestpuffer}</Begriff>
                  </th>
                </tr>
              </thead>
              <tbody>
                {zeilen.map(({ g, r }) => {
                  const kd = r.quartale[1] ?? r.quartale[0];
                  return (
                    <tr key={g.id}>
                      <td>
                        <Link href={`${PFAD}?g=${g.id}`} className="font-medium hover:underline">
                          {g.name}
                        </Link>
                      </td>
                      <td data-sortwert={reichweiteSortwert(r)?.toString() ?? ""}>
                        <ReichtBis r={r} t={t} name={name} />
                      </td>
                      <td className={rechts} data-sortwert={r.start?.betrag.toFixed(2) ?? ""}>
                        {r.start ? (
                          <>
                            {f.betragGanz(r.start.betrag)}
                            <div className="text-xs text-slate-500">{f.datum(r.start.stichtag)}</div>
                          </>
                        ) : (
                          <Unbekannt t={t} grund={tr.unbekanntKonto} />
                        )}
                      </td>
                      <td className={rechts} data-sortwert={r.zuflussAnnahme?.toFixed(2) ?? ""}>
                        {r.zuflussAnnahme ? f.betragGanz(r.zuflussAnnahme) : <Unbekannt t={t} grund={tr.unbekanntZufluss} />}
                        {r.zuflussQuelle === "annahme" && <div className="text-xs text-slate-500">{tr.zuflussAnnahme}</div>}
                      </td>
                      <td className={rechts} data-sortwert={kd?.kapitaldienst.toFixed(2) ?? ""}>
                        {kd ? f.betragGanz(kd.kapitaldienst) : <Unbekannt t={t} />}
                        {kd && <div className="text-xs text-slate-500">{name(kd.quartal)}</div>}
                      </td>
                      <td className={rechts} data-sortwert={g.mindestliquiditaet?.toFixed(2) ?? "0"}>
                        {g.mindestliquiditaet ? f.betragGanz(g.mindestliquiditaet) : <span className="text-xs text-slate-500">{tr.keinPuffer}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Tabelle>
          </Karte>
          {zeilen.map(({ g, r }) => (
            <GesellschaftKarte key={g.id} einzeln={zeilen.length === 1} g={g} r={r} t={t} f={f} name={name} darf={darf} quellen={quellen} />
          ))}
          <p className="text-xs text-slate-500">{tr.ohneSchlusszahlung}</p>
          <Glossar begriffe={["Reichweite", "Zufluss", "Mindestpuffer", "Kapitaldienst", "HvKonto"]} t={t} />
        </>
      )}
    </div>
  );
}

function GesellschaftKarte({
  g,
  r,
  t,
  f,
  name,
  darf,
  quellen,
  einzeln,
}: {
  einzeln: boolean;
  g: GesellschaftKonten;
  r: Reichweite;
  t: Texte;
  f: Formatierer;
  name: (q: QuartalNr) => string;
  darf: boolean;
  quellen: Awaited<ReturnType<typeof ladeWertquellen>>;
}) {
  const tr = t.reichweite;
  const satz = reichweiteSatz(r, t, f, name);
  // aufgeklappt nur, wenn das Guthaben im Zeitraum nicht reicht oder nur eine Gesellschaft gewählt ist
  const offen = einzeln || r.status.art === "endet";
  const puffer = r.mindestpuffer ?? dezimal(0);
  const zuflussHerleitung = {
    berechnung: tr.formelZufluss,
    werte: r.zufluss.quartale.map((q): [ReactNode, ReactNode] => [name(q.quartal), `${f.betrag(q.summe)}${q.ausreisser ? ` · ${tr.ausreisser}` : ""}`]),
    quelle: fuelle(tr.quelleUeberweisungen, { anzahl: g.ueberweisungen.length }),
    hinweis: r.zufluss.kurz && r.zufluss.ersteUeberweisung ? fuelle(tr.zuflussKurz, { datum: f.datum(r.zufluss.ersteUeberweisung) }) : undefined,
  };
  return (
    <details id={`g-${g.id}`} open={offen} className="group rounded-xl border border-slate-200 bg-white">
      <summary className="flex cursor-pointer flex-wrap items-center gap-2 px-4 py-3 text-sm">
        <span className="font-medium">{g.name}</span>
        <ReichtBis r={r} t={t} name={name} />
        {!offen && satz && <span className="text-xs text-slate-500">{satz}</span>}
      </summary>
      <div className="border-t border-slate-100 p-4">
        <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div>
            {satz ? <p className="mb-2 text-sm font-medium">{satz}</p> : <ReichtBis r={r} t={t} name={name} />}
            {r.quartale.length > 0 && (
              <figure>
                <figcaption className="mb-1 text-xs text-slate-600">{tr.diagramm}</figcaption>
                <Liniendiagramm
                  reihen={[{ name: tr.reihe, farbe: DIAGRAMM_FARBEN[0], punkte: [...(r.start ? [{ x: r.start.stichtag, y: r.start.betrag }] : []), ...r.quartale.map((q) => ({ x: quartalsende(q.quartal), y: q.bestand }))] }]}
                  grenzen={puffer.isZero() ? [] : [{ name: tr.pufferlinie, wert: puffer, farbe: BEDEUTUNG_FARBE.warnung }]}
                  nullLinie
                  formatY={(w) => f.betragKurz(w)}
                  formatX={(d) => name(quartalVonDatum(d))}
                />
              </figure>
            )}
          </div>
          <div className="space-y-3 text-sm">
            <h3 className="font-medium">{tr.annahmen}</h3>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
              <dt className="text-slate-600">
                <Begriff k="Zufluss" t={t}>{tr.zufluss}</Begriff>
              </dt>
              <dd>
                <Bearbeitbar
                  tabelle="Gesellschaft"
                  id={g.id}
                  feld="zuflussJeQuartal"
                  wert={g.zuflussJeQuartal}
                  anzeige={
                    g.zuflussJeQuartal ? (
                      <>
                        {f.betrag(g.zuflussJeQuartal)} <span className="text-xs text-slate-500">({tr.zuflussAnnahme})</span>
                      </>
                    ) : r.zufluss.durchschnitt ? (
                      <MitHerleitung
                        wert={
                          <>
                            {f.betrag(r.zufluss.durchschnitt)} <span className="text-xs text-slate-500">({fuelle(tr.zuflussDurchschnitt, { anzahl: r.zufluss.quartale.length })})</span>
                            {r.zufluss.quartale.some((q) => q.ausreisser) && <Hinweismarke>{tr.ausreisser}</Hinweismarke>}
                          </>
                        }
                        herleitung={zuflussHerleitung}
                        t={t}
                      />
                    ) : (
                      <Unbekannt t={t} grund={tr.unbekanntZufluss} />
                    )
                  }
                  darf={darf}
                  quellen={quellen}
                  t={t}
                  f={f}
                />
              </dd>
              <dt className="text-slate-600">
                <Begriff k="Mindestpuffer" t={t}>{tr.mindestpuffer}</Begriff>
              </dt>
              <dd>
                <Bearbeitbar
                  tabelle="Gesellschaft"
                  id={g.id}
                  feld="mindestliquiditaet"
                  wert={g.mindestliquiditaet}
                  anzeige={g.mindestliquiditaet ? f.betrag(g.mindestliquiditaet) : <span className="text-slate-500">{tr.keinPuffer}</span>}
                  darf={darf}
                  quellen={quellen}
                  t={t}
                  f={f}
                />
              </dd>
              <dt className="text-slate-600">{tr.start}</dt>
              <dd>{r.start ? `${f.betrag(r.start.betrag)} (${f.datum(r.start.stichtag)})` : <Unbekannt t={t} grund={tr.unbekanntKonto} />}</dd>
            </dl>
            <p className="text-xs text-slate-500">{tr.annahmenHinweis}</p>
            {r.zufluss.quartale.length > 0 && (
              <div>
                <h4 className="text-xs font-medium text-slate-600">{tr.quartale}</h4>
                <ul className="text-xs">
                  {r.zufluss.quartale.map((q) => (
                    <li key={q.quartal} className={q.ausreisser ? "text-amber-800" : undefined}>
                      {name(q.quartal)}: {f.betrag(q.summe)} ({q.anzahl})
                      {q.ausreisser && ` · ${fuelle(tr.ausreisserText, { prozent: AUSREISSER_PROZENT })}`}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
        {r.quartale.length > 0 && (
          <details className="mt-3">
            <summary className="cursor-pointer text-sm text-sky-700">{tr.fortschreibung}</summary>
            <Tabelle>
              <thead>
                <tr>
                  <th>{t.kapitaldienstQuartal.quartal}</th>
                  <th className={rechts}>{tr.zufluss}</th>
                  <th className={rechts}>{tr.einnahmen}</th>
                  <th className={rechts}>{tr.kapitaldienst}</th>
                  <th className={rechts}>{tr.abfluesse}</th>
                  <th className={rechts}>{tr.saldo}</th>
                  <th className={rechts}>{tr.bestand}</th>
                </tr>
              </thead>
              <tbody>
                {r.quartale.map((q) => (
                  <tr key={q.quartal}>
                    <td data-sortwert={String(q.quartal)}>
                      {name(q.quartal)}
                      {q.luecke && <Hinweismarke>{tr.luecke}</Hinweismarke>}
                      {!q.schlusszahlung.isZero() && <Hinweismarke>{fuelle(tr.schlusszahlung, { betrag: f.betragGanz(q.schlusszahlung) })}</Hinweismarke>}
                    </td>
                    <td className={rechts}>{f.betrag(q.zufluss)}</td>
                    <td className={rechts}>{f.betrag(q.einnahmen)}</td>
                    <td className={rechts}>{f.betrag(q.kapitaldienst)}</td>
                    <td className={rechts}>{f.betrag(q.abfluesse)}</td>
                    <td className={rechts}>{f.betrag(q.saldo)}</td>
                    <td className={rechts} data-sortwert={q.bestand.toFixed(2)}>
                      <MitHerleitung wert={<span className={q.reicht ? undefined : "font-medium text-red-700"}>{f.betrag(q.bestand)}</span>} herleitung={{ berechnung: tr.formelBestand, stichtag: f.datum(quartalsende(q.quartal)) }} t={t} ausrichtung="rechts" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </Tabelle>
          </details>
        )}
        <div className="mt-2 text-xs">
          <Link href={`/kapitaldienst?g=${g.id}`} className="text-sky-700 hover:underline">
            {t.navigation.kapitaldienstQuartal}
          </Link>
        </div>
      </div>
    </details>
  );
}
