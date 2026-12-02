import Link from "next/link";
import type { ReactNode } from "react";
import { AuswahlFilter, FilterZeile } from "@/components/auswahl-filter";
import { Begriff, Glossar, Hinweismarke, MitHerleitung, Unbekannt } from "@/components/herleitung";
import { Kachel, Kacheln, Karte, Leer, Marke, Seitenkopf, Tabelle, rechts } from "@/components/ui";
import { fuelle, texte, type Texte } from "@/i18n";
import { ansichtStichtag, pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { formatMonat } from "@/lib/datum";
import { ladeGesellschaftKonten, rechneKapitaldienst, rechneReichweite, type GesellschaftKonten } from "@/lib/daten/kapitaldienst";
import { auswahlOptionen, einParam, filterHref } from "@/lib/filter";
import { formatierer, type Formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import { ALT_GRENZE_TAGE } from "@/lib/hv-konto";
import type { KapitaldienstQuartal } from "@/lib/kapitaldienst-quartal";
import { quartalAusSchluessel, quartalImJahr, quartalJahr, quartalSchluessel, quartalsende, quartalVonDatum, type QuartalNr } from "@/lib/quartalszahlungen";
import { ReichtBis } from "@/components/reichweite";

const PFAD = "/kapitaldienst";

export default async function KapitaldienstSeite({ searchParams }: PageProps<"/kapitaldienst">) {
  const kontext = await pruefeZugriff("gesellschaften");
  const t = texte(kontext.mandant.sprache);
  const tk = t.kapitaldienstQuartal;
  const f = formatierer(kontext.mandant);
  const sp = await searchParams;
  const stichtag = ansichtStichtag(kontext);
  const jetzt = quartalVonDatum(stichtag);
  // Voreinstellung: nächstes Quartalsende (am Quartalsende selbst das folgende)
  const naechstes = quartalsende(jetzt) === stichtag ? jetzt + 1 : jetzt;
  const wahl = quartalAusSchluessel(einParam(sp.q));
  const quartal = wahl !== null && wahl >= jetzt && wahl <= naechstes + 4 ? wahl : naechstes;
  const filter = { q: quartal === naechstes ? undefined : quartalSchluessel(quartal), g: einParam(sp.g) };

  const { liste, referenzwerte } = await ladeGesellschaftKonten(kontext, stichtag);
  const auswahl = liste.filter((g) => g.kredite.length > 0 && (!filter.g || g.id === filter.g));
  const zeilen = auswahl
    .map((g) => ({ g, k: rechneKapitaldienst(g, quartal, stichtag, referenzwerte), r: rechneReichweite(g, stichtag, referenzwerte) }))
    // kritisch zuerst: Fehlbetrag (größter zuerst), dann unbekannt, dann kleinster Puffer
    .sort((a, b) => kritisch(a.k) - kritisch(b.k) || a.g.name.localeCompare(b.g.name, "de"));
  const name = (q: QuartalNr) => fuelle(tk.quartalName, { q: quartalImJahr(q), jahr: quartalJahr(q) });
  const qe = f.datum(quartalsende(quartal));

  const faelligSumme = zeilen.reduce((s, z) => s.plus(z.k.faellig.summe), dezimal(0));
  const mitFehl = zeilen.filter((z) => z.k.ergebnis.art === "fehlbetrag");
  const uebertraege = mitFehl.reduce((s, z) => (z.k.ergebnis.art === "fehlbetrag" ? z.k.ergebnis.uebertraege.reduce((x, u) => x.plus(u.betrag), s) : s), dezimal(0));
  const veraltet = zeilen.reduce((s, z) => s + z.g.kontoSumme.veraltet + z.g.hvSumme.veraltet, 0);
  const darfHaeuser = darf(kontext.rechte, "haeuser");

  return (
    <div className="max-w-7xl space-y-6">
      <Seitenkopf titel={t.navigation.kapitaldienstQuartal} beschreibung={t.seiten.kapitaldienstQuartal} />
      <FilterZeile>
        <AuswahlFilter
          name="q"
          label={tk.quartal}
          optionen={Array.from({ length: naechstes + 4 - jetzt + 1 }, (_, i) => jetzt + i).map((q) => ({
            href: filterHref(PFAD, filter, "q", q === naechstes ? undefined : quartalSchluessel(q)),
            text: `${name(q)} · ${f.datum(quartalsende(q))}`,
            aktiv: q === quartal,
          }))}
        />
        {liste.length > 1 && <AuswahlFilter name="g" label={tk.gesellschaft} optionen={auswahlOptionen(PFAD, filter, "g", t.listen.alleGesellschaften, liste.filter((g) => g.kredite.length > 0).map((g) => ({ id: g.id, name: g.name })))} />}
      </FilterZeile>
      <p className="text-sm text-slate-600">{fuelle(tk.hinweis, { tage: ALT_GRENZE_TAGE })}</p>

      {zeilen.length === 0 ? (
        <Leer>{tk.keine}</Leer>
      ) : (
        <>
          <Kacheln>
            <Kachel titel={fuelle(tk.kacheln.faellig, { datum: qe })} wert={f.betragGanz(faelligSumme)} unter={name(quartal)} />
            <Kachel titel={tk.kacheln.fehlbetrag} wert={mitFehl.length} ton={mitFehl.length > 0 ? "warnung" : undefined} />
            <Kachel titel={<Begriff k="Uebertrag" t={t}>{tk.kacheln.uebertrag}</Begriff>} wert={f.betragGanz(uebertraege)} />
            <Kachel titel={tk.kacheln.veraltet} wert={veraltet} unter={fuelle(tk.veraltet, { tage: ALT_GRENZE_TAGE })} ton={veraltet > 0 ? "warnung" : undefined} />
          </Kacheln>
          <Karte>
            <Tabelle>
              <thead>
                <tr>
                  <th>{tk.gesellschaft}</th>
                  <th className={rechts}>
                    <Begriff k="Kapitaldienst" t={t}>{fuelle(tk.faelligKurz, { datum: qe })}</Begriff>
                  </th>
                  <th className={rechts}>{tk.konto}</th>
                  <th className={rechts}>
                    <Begriff k="HvKonto" t={t}>{tk.hvKonten}</Begriff>
                  </th>
                  <th>{tk.ergebnis}</th>
                  <th>
                    <Begriff k="Reichweite" t={t}>{tk.reichtBis}</Begriff>
                  </th>
                </tr>
              </thead>
              <tbody>
                {zeilen.map(({ g, k, r }) => (
                  <tr key={g.id}>
                    <td className="min-w-40 whitespace-normal">
                      <Link href={`/gesellschaften/${g.id}`} className="font-medium hover:underline">
                        {g.name}
                      </Link>
                    </td>
                    <td className={rechts} data-sortwert={k.faellig.summe.toFixed(2)}>
                      <FaelligZelle k={k} g={g} t={t} f={f} />
                    </td>
                    <td className={rechts} data-sortwert={g.kontoSumme.summe?.toFixed(2) ?? ""}>
                      <KontoZelle g={g} t={t} f={f} />
                    </td>
                    <td className={rechts} data-sortwert={g.hvSumme.summe?.toFixed(2) ?? ""}>
                      <HvZelle g={g} t={t} f={f} darfHaeuser={darfHaeuser} />
                    </td>
                    <td data-sortwert={String(-kritisch(k))} className="min-w-56 max-w-xs whitespace-normal">
                      <ErgebnisZelle k={k} t={t} f={f} />
                    </td>
                    <td data-sortwert={r.status.art === "unbekannt" ? "" : String(r.status.art === "reicht" ? 999 : r.status.quartaleBisLuecke)}>
                      <ReichtBis r={r} t={t} name={name} href={`/reichweite?g=${g.id}`} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </Tabelle>
          </Karte>
          <Glossar begriffe={["Kapitaldienst", "HvKonto", "Uebertrag", "Mindestpuffer", "Reichweite"]} t={t} />
        </>
      )}
    </div>
  );
}

/** Sortierung „kritisch zuerst“: Fehlbetrag (größter zuerst) < unbekannt < Puffer (kleinster zuerst). */
function kritisch(k: KapitaldienstQuartal): number {
  const e = k.ergebnis;
  if (e.art === "fehlbetrag") return -1e12 - e.fehlbetrag.toNumber();
  if (e.art === "unbekannt") return -1e11;
  return e.puffer.toNumber();
}

function FaelligZelle({ k, g, t, f }: { k: KapitaldienstQuartal; g: GesellschaftKonten; t: Texte; f: Formatierer }) {
  const tk = t.kapitaldienstQuartal;
  if (k.kredite.length === 0) return <span className="text-xs text-slate-400">{tk.keineKredite}</span>;
  const kreditName = new Map(g.kredite.map((x) => [x.id, x.bezeichnung]));
  return (
    <div>
      <MitHerleitung
        wert={
          <>
            {f.betrag(k.faellig.summe)}
            {k.faellig.unvollstaendig && <Hinweismarke>{tk.unvollstaendig}</Hinweismarke>}
            {k.faellig.annahme && <Hinweismarke>{tk.annahme}</Hinweismarke>}
          </>
        }
        herleitung={{
          berechnung: tk.formelFaellig,
          werte: [
            [t.quartalszahlungen.zins, f.betrag(k.faellig.zins)],
            [t.quartalszahlungen.tilgung, f.betrag(k.faellig.tilgung)],
          ],
          stichtag: fuelle(tk.abHinweis, { datum: f.datum(k.ab) }),
          hinweis: !k.faellig.schlusszahlung.isZero() ? fuelle(tk.schlusszahlung, { betrag: f.betragGanz(k.faellig.schlusszahlung) }) : undefined,
          fehlt: k.faellig.unvollstaendig ? k.kredite.filter((x) => x.fehlend.length).map((x) => `${kreditName.get(x.kreditId)}: ${x.fehlend.map((m) => formatMonat(m, f.sprache)).join(", ")}`) : undefined,
        }}
        t={t}
        ausrichtung="rechts"
      />
      <details className="text-left text-xs" data-sortierung-ignorieren>
        <summary className="cursor-pointer text-right text-sky-700">{tk.jeKredit}</summary>
        <ul className="mt-1 space-y-1">
          {k.kredite.map((x) => (
            <li key={x.kreditId}>
              <Link href={`/gesellschaften/kredite/${x.kreditId}`} className="hover:underline">
                {kreditName.get(x.kreditId)}
              </Link>
              : {f.betrag(x.summe)}
              <span className="text-slate-500">
                {" "}
                ({x.monate.map((m) => `${formatMonat(m.monat, f.sprache)} ${tk.arten[m.art]}: ${fuelle(tk.monatWert, { zins: f.betrag(m.zins), tilgung: f.betrag(m.tilgung) })}`).join("; ")})
              </span>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

function KontoZelle({ g, t, f }: { g: GesellschaftKonten; t: Texte; f: Formatierer }) {
  const tk = t.kapitaldienstQuartal;
  if (g.kontoSumme.summe === null) return <MitHerleitung wert={<Unbekannt t={t} grund={tk.unbekanntKonto} />} herleitung={{ fehlt: [tk.unbekanntKonto], nachtragen: [{ href: `/liquiditaet?g=${g.id}`, text: tk.kontoNachtragen }] }} t={t} ausrichtung="rechts" />;
  const veraltet = g.konten.some((k) => k.veraltet);
  return (
    <div>
      <MitHerleitung
        wert={f.betrag(g.kontoSumme.summe)}
        herleitung={{
          berechnung: tk.formelKonto,
          werte: g.konten.map((k): [ReactNode, ReactNode] => [k.konto, `${f.betrag(k.stand!.betrag)} (${f.datum(k.stand!.stichtag)})`]),
          quelle: [...new Set(g.konten.map((k) => k.stand!.quelle).filter(Boolean))].join("; ") || undefined,
          stichtag: g.kontoSumme.vonStichtag === g.kontoSumme.bisStichtag ? f.datum(g.kontoSumme.bisStichtag) : `${f.datum(g.kontoSumme.vonStichtag)} – ${f.datum(g.kontoSumme.bisStichtag)}`,
        }}
        t={t}
        ausrichtung="rechts"
      />
      <div className="text-xs text-slate-500">
        {f.datum(g.kontoSumme.bisStichtag)}
        {veraltet && <Hinweismarke>{fuelle(tk.veraltet, { tage: ALT_GRENZE_TAGE })}</Hinweismarke>}
      </div>
    </div>
  );
}

function HvZelle({ g, t, f, darfHaeuser }: { g: GesellschaftKonten; t: Texte; f: Formatierer; darfHaeuser: boolean }) {
  const tk = t.kapitaldienstQuartal;
  if (g.hvKonten.length === 0 || g.hvSumme.summe === null) return <Unbekannt t={t} grund={t.hvKonten.keinStand} ausrichtung="rechts" />;
  return (
    <div>
      <MitHerleitung
        wert={
          <>
            {f.betrag(g.hvSumme.summe)}
          </>
        }
        herleitung={{
          berechnung: tk.formelHv,
          stichtag: g.hvSumme.vonStichtag === g.hvSumme.bisStichtag ? f.datum(g.hvSumme.bisStichtag) : `${f.datum(g.hvSumme.vonStichtag)} – ${f.datum(g.hvSumme.bisStichtag)}`,
          fehlt: g.hvSumme.ohneStand > 0 ? g.hvKonten.filter((k) => !k.stand).map((k) => k.haus) : undefined,
        }}
        t={t}
        ausrichtung="rechts"
      />
      {(g.hvSumme.ohneStand > 0 || g.hvSumme.veraltet > 0) && (
        <div className="text-xs">
          {g.hvSumme.ohneStand > 0 && <Hinweismarke>{fuelle(tk.ohneStand, { anzahl: g.hvSumme.ohneStand })}</Hinweismarke>}
          {g.hvSumme.veraltet > 0 && <Hinweismarke>{fuelle(tk.veraltet, { tage: ALT_GRENZE_TAGE })}</Hinweismarke>}
        </div>
      )}
      <details className="text-left text-xs" data-sortierung-ignorieren>
        <summary className="cursor-pointer text-right text-sky-700">{tk.jeHaus}</summary>
        <ul className="mt-1 space-y-1">
          {g.hvKonten.map((k) => (
            <li key={k.hvKontoId} className={k.veraltet ? "text-amber-800" : undefined}>
              {darfHaeuser ? (
                <Link href={`/haeuser/${k.hausId}#hv-konten`} className="hover:underline">
                  {k.haus}
                </Link>
              ) : (
                k.haus
              )}
              : {k.stand ? `${f.betrag(k.stand.betrag)} (${f.datum(k.stand.stichtag)})` : t.allgemein.unbekannt}
              {k.veraltet && ` · ${fuelle(tk.veraltet, { tage: ALT_GRENZE_TAGE })}`}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

function ErgebnisZelle({ k, t, f }: { k: KapitaldienstQuartal; t: Texte; f: Formatierer }) {
  const tk = t.kapitaldienstQuartal;
  const e = k.ergebnis;
  if (e.art === "unbekannt") return <Unbekannt t={t} grund={e.grund === "kontostand" ? tk.unbekanntKonto : tk.unbekanntKapitaldienst} />;
  const herleitung = { berechnung: tk.formelErgebnis, werte: [[tk.konto, f.betrag(k.kontostand)], [tk.faellig, f.betrag(k.faellig.summe)]] as Array<[ReactNode, ReactNode]> };
  if (e.art === "reicht")
    return (
      <div>
        <Marke ton={e.unterMindest ? "warnung" : "gut"}>{tk.reicht}</Marke>{" "}
        <MitHerleitung wert={fuelle(tk.puffer, { betrag: f.betragGanz(e.puffer) })} herleitung={herleitung} t={t} />
        {e.unterMindest && k.mindestpuffer && <div className="text-xs text-amber-700">{fuelle(tk.unterMindest, { mindest: f.betragGanz(k.mindestpuffer) })}</div>}
      </div>
    );
  return (
    <div>
      <Marke ton="schlecht">
        <MitHerleitung wert={fuelle(tk.fehlbetrag, { betrag: f.betragGanz(e.fehlbetrag) })} herleitung={herleitung} t={t} />
      </Marke>
      <ul className="mt-1 space-y-0.5 text-xs">
        {e.uebertraege.map((u) => (
          <li key={u.hvKontoId}>
            <MitHerleitung
              wert={fuelle(tk.uebertrag, { haus: u.haus, betrag: f.betragGanz(u.betrag) })}
              herleitung={{ werte: [[t.hvKonten.stand, `${f.betrag(u.stand)} (${f.datum(u.stichtag)})`]] }}
              t={t}
            />
          </li>
        ))}
        {e.uebertraege.length === 0 && <li className="text-slate-500">{tk.keinUebertrag}</li>}
        {e.rest.greaterThan(0) && e.uebertraege.length > 0 && <li className="text-red-700">{fuelle(tk.uebertragRest, { betrag: f.betragGanz(e.rest) })}</li>}
      </ul>
    </div>
  );
}
