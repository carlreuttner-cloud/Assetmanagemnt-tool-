import Link from "next/link";
import type { ReactNode } from "react";
import { AuswahlFilter, FilterZeile } from "@/components/auswahl-filter";
import { Bearbeitbar } from "@/components/bearbeitbar";
import { NurBeimBearbeiten } from "@/components/bearbeiten";
import { Liniendiagramm } from "@/components/diagramme";
import { Formular } from "@/components/formular";
import { Begriff, Glossar, Hinweismarke, MitHerleitung, Unbekannt } from "@/components/herleitung";
import { Seitennavigation } from "@/components/seitennavigation";
import { Auswahl, Feld, Felder, Kachel, Kacheln, Karte, Leer, Seitenkopf, Tabelle, rechts } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { ansichtStichtag, pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { formatMonat, monatsende, monatsNummer } from "@/lib/datum";
import { bearbeitenRechte, ladeWertquellen } from "@/lib/daten/bearbeiten";
import { deckungAus, ladeGesellschaftsKonten, letzterMonat, rechneMonatsende } from "@/lib/daten/monatsende";
import { DeckungKurz } from "@/components/deckung";
import { DIAGRAMM_FARBEN } from "@/lib/farben";
import { auswahlOptionen, einParam } from "@/lib/filter";
import { formatierer } from "@/lib/format";
import { abgeglichen, EIGENE_ARTEN, fehlendeKreditbuchungen, istZufluss, kontoverlauf, mitVorzeichen, type Bewegung } from "@/lib/gesellschaftskonto";
import { seitenweise, zahlWert } from "@/lib/seiten";
import { kontostandHinzufuegen } from "../liquiditaet/aktionen";
import { bewegungErfassen, bewegungLoeschen } from "./aktionen";

const PFAD = "/gesellschaftskonten";
/** Angezeigte Monate (Abgleich und Diagramm) */
const MONATE = 24;

export default async function GesellschaftskontenSeite({ searchParams }: PageProps<"/gesellschaftskonten">) {
  const kontext = await pruefeZugriff("gesellschaften");
  const t = texte(kontext.mandant.sprache);
  const tg = t.gesellschaftskonto;
  const tm = t.monatsende;
  const f = formatierer(kontext.mandant);
  const sp = await searchParams;
  const stichtag = ansichtStichtag(kontext);
  const bis = letzterMonat(stichtag);
  const { liste, referenzwerte } = await ladeGesellschaftsKonten(kontext);
  const gewaehlt = einParam(sp.g);
  const g = liste.find((x) => x.id === gewaehlt) ?? liste[0];
  const filter = { g: g?.id };
  const schreiben = darf(kontext.rechte, "gesellschaften", "schreiben");
  const darfBearbeiten = bearbeitenRechte(kontext).gesellschaften;

  if (!g)
    return (
      <div className="max-w-7xl space-y-6">
        <Seitenkopf titel={t.navigation.gesellschaftskonten} beschreibung={t.seiten.gesellschaftskonten} />
        <Leer>{tg.keine}</Leer>
      </div>
    );

  // Bewegungen bis zum Ende des Stichtagsmonats, Abgleich je Monat
  const bisMonat = monatsNummer(stichtag);
  const verlauf = kontoverlauf(g.staende, g.bewegungen, bisMonat);
  const monate = verlauf.filter((m) => m.monat > bisMonat - MONATE).reverse();
  const letzter = verlauf.find((m) => m.monat === bis) ?? null;
  const mitAbweichung = monate.filter((m) => m.abweichung && !abgeglichen(m.abweichung));
  const ab = monatsende(bisMonat - MONATE);
  const bewegungen = g.bewegungen.filter((b) => b.datum > ab && b.datum <= monatsende(bisMonat)).reverse();
  const seite = seitenweise(bewegungen, sp, [(b) => b.datum, (b) => tm.arten[b.art], (b) => zahlWert(mitVorzeichen(b)), (b) => b.text || null, (b) => b.quelle || null, (b) => tm.herkunft[b.herkunft]]);
  const fehlend = fehlendeKreditbuchungen(g.kredite, referenzwerte, stichtag, bisMonat - MONATE + 1, bisMonat);
  const quellen = await ladeWertquellen(kontext, "Kontobewegung", seite.zeilen.filter((b) => b.herkunft === "konto").map((b) => b.id));
  const konten = [...new Set(g.staende.map((s) => s.konto))];

  const herkunftLink = (b: Bewegung): string | null =>
    b.herkunft === "hv" ? `/haeuser/${b.bezugId}#hv-konten` : b.herkunft === "kredit" ? `/gesellschaften/kredite/${b.bezugId}` : b.herkunft === "kapital" ? `/kapitalkonten?g=${g.id}` : null;

  return (
    <div className="max-w-7xl space-y-6">
      <Seitenkopf titel={t.navigation.gesellschaftskonten} beschreibung={t.seiten.gesellschaftskonten} />
      {liste.length > 1 && (
        <FilterZeile>
          <AuswahlFilter name="g" label={tg.gesellschaft} optionen={auswahlOptionen(PFAD, filter, "g", g.name, liste.map((x) => ({ id: x.id, name: x.name }))).filter((o) => o.href !== PFAD)} />
        </FilterZeile>
      )}

      <Kacheln>
        <Kachel titel={fuelle(tg.kacheln.stand, { datum: f.datum(monatsende(bis)) })} wert={letzter?.stand ? f.betragGanz(letzter.stand.betrag) : <Unbekannt t={t} grund={tm.unbekanntKonto} />} unter={letzter?.stand?.art === "berechnet" ? tm.berechnet : letzter?.belegt?.quellen.join("; ")} />
        <Kachel titel={<Begriff k="Kontoabgleich" t={t}>{tg.kacheln.abweichungen}</Begriff>} wert={mitAbweichung.length} ton={mitAbweichung.length > 0 ? "warnung" : undefined} />
        <Kachel titel={tg.kacheln.bewegungen} wert={bewegungen.length} />
      </Kacheln>

      <Karte titel={tm.deckung.gesellschaftsTitel}>
        <DeckungKurz d={deckungAus(rechneMonatsende(g, bis, referenzwerte), referenzwerte)} gesellschaftId={g.id} t={t} f={f} />
      </Karte>

      {verlauf.length === 0 ? (
        <Leer>{tg.keinStand}</Leer>
      ) : (
        <Karte titel={tg.monate}>
          <figure className="mb-4">
            <figcaption className="mb-1 text-xs text-slate-600">{tg.diagramm}</figcaption>
            <Liniendiagramm
              reihen={[
                { name: tg.reiheBelegt, farbe: DIAGRAMM_FARBEN[0], punkte: [...monate].reverse().map((m) => ({ x: m.ende, y: m.belegt?.betrag ?? null })) },
                { name: tg.reiheBerechnet, farbe: DIAGRAMM_FARBEN[1], punkte: [...monate].reverse().map((m) => ({ x: m.ende, y: m.berechnet })) },
              ]}
              nullLinie
              formatY={(w) => f.betragKurz(w)}
              formatX={(d) => formatMonat(d, f.sprache)}
            />
          </figure>
          <Tabelle>
            <thead>
              <tr>
                <th>{tg.monat}</th>
                <th className={rechts}>{tg.anfang}</th>
                <th className={rechts}>{tg.zufluesse}</th>
                <th className={rechts}>{tg.abfluesse}</th>
                <th className={rechts}>{tg.berechnet}</th>
                <th className={rechts}>{tg.belegt}</th>
                <th className={rechts}>
                  <Begriff k="Kontoabgleich" t={t}>{tg.abweichung}</Begriff>
                </th>
              </tr>
            </thead>
            <tbody>
              {monate.map((m) => {
                const fehltIm = fehlend.filter((x) => monatsNummer(x.monat) === m.monat);
                return (
                  <tr key={m.monat}>
                    <td data-sortwert={m.ende}>
                      <Link href={`/monatsende?m=${m.ende.slice(0, 7)}&g=${g.id}#g-${g.id}`} className="hover:underline">
                        {formatMonat(m.ende, f.sprache)}
                      </Link>
                    </td>
                    <td className={rechts} data-sortwert={m.anfang?.betrag.toFixed(2) ?? ""}>
                      {m.anfang ? f.betrag(m.anfang.betrag) : <Unbekannt t={t} />}
                    </td>
                    <td className={rechts} data-sortwert={m.zufluesse.toFixed(2)}>
                      <MitHerleitung wert={f.betrag(m.zufluesse)} herleitung={{ werte: [...m.jeArt].filter(([a]) => istZufluss(a)).map(([a, w]): [ReactNode, ReactNode] => [tm.arten[a], f.betrag(w)]) }} t={t} ausrichtung="rechts" />
                    </td>
                    <td className={rechts} data-sortwert={m.abfluesse.toFixed(2)}>
                      <MitHerleitung wert={f.betrag(m.abfluesse)} herleitung={{ werte: [...m.jeArt].filter(([a]) => !istZufluss(a)).map(([a, w]): [ReactNode, ReactNode] => [tm.arten[a], f.betrag(w)]) }} t={t} ausrichtung="rechts" />
                    </td>
                    <td className={rechts} data-sortwert={m.berechnet?.toFixed(2) ?? ""}>
                      {m.berechnet ? <MitHerleitung wert={f.betrag(m.berechnet)} herleitung={{ berechnung: tm.formelBerechnet }} t={t} ausrichtung="rechts" /> : <Unbekannt t={t} />}
                    </td>
                    <td className={rechts} data-sortwert={m.belegt?.betrag.toFixed(2) ?? ""}>
                      {m.belegt ? (
                        <MitHerleitung wert={f.betrag(m.belegt.betrag)} herleitung={{ quelle: m.belegt.quellen.join("; "), stichtag: f.datum(m.belegt.stichtag), werte: m.belegt.staende.map((s): [ReactNode, ReactNode] => [s.konto, f.betrag(s.betrag)]) }} t={t} ausrichtung="rechts" />
                      ) : (
                        <Unbekannt t={t} grund={m.fehlendeKonten.length ? fuelle(tg.fehlendeKonten, { konten: m.fehlendeKonten.join(", ") }) : undefined} />
                      )}
                    </td>
                    <td className={rechts} data-sortwert={m.abweichung?.toFixed(2) ?? ""}>
                      {m.abweichung === null ? (
                        <span className="text-slate-500">–</span>
                      ) : abgeglichen(m.abweichung) ? (
                        <span className="text-slate-500">{tm.abgeglichen}</span>
                      ) : (
                        <span className="font-medium text-amber-700">{f.betrag(m.abweichung)}</span>
                      )}
                      {fehltIm.length > 0 && <Hinweismarke>{fuelle(tm.fehlendeBuchungen, { liste: fehltIm.map((x) => x.bezeichnung).join(", ") })}</Hinweismarke>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Tabelle>
        </Karte>
      )}

      <Karte titel={tg.bewegungen}>
        <p className="mb-2 text-xs text-slate-500">
          {tg.bewegungHinweis}{" "}
          <Link href={`/liquiditaet?g=${g.id}`} className="text-teal-700 hover:underline">
            {tg.links.liquiditaet}
          </Link>
          {" · "}
          <Link href={`/kapitalkonten?g=${g.id}`} className="text-teal-700 hover:underline">
            {tg.links.kapital}
          </Link>
          {g.ohneDatum > 0 && <> · {fuelle(tg.ohneDatum, { anzahl: g.ohneDatum })}</>}
        </p>
        {seite.gesamt === 0 ? (
          <Leer>{tm.keineBewegungen}</Leer>
        ) : (
          <>
            <Tabelle seite={seite}>
              <thead>
                <tr>
                  <th>{tg.datum}</th>
                  <th>{tg.art}</th>
                  <th className={rechts}>{tg.betrag}</th>
                  <th>{tg.text}</th>
                  <th>{tg.quelle}</th>
                  <th>{tg.herkunft}</th>
                  {schreiben && <th />}
                </tr>
              </thead>
              <tbody>
                {seite.zeilen.map((b) => {
                  const link = herkunftLink(b);
                  const eigen = b.herkunft === "konto";
                  const wert = mitVorzeichen(b);
                  return (
                    <tr key={`${b.herkunft}-${b.id}`}>
                      <td className="tabular-nums">{eigen ? <Bearbeitbar tabelle="Kontobewegung" id={b.id} feld="datum" wert={b.datum} anzeige={f.datum(b.datum)} darf={darfBearbeiten} quellen={quellen} t={t} f={f} /> : f.datum(b.datum)}</td>
                      <td>{tm.arten[b.art]}</td>
                      <td className={`${rechts} ${wert.isNegative() ? "" : "text-emerald-700"}`}>
                        {eigen ? <Bearbeitbar tabelle="Kontobewegung" id={b.id} feld="betrag" wert={b.betrag} anzeige={f.betrag(wert)} darf={darfBearbeiten} quellen={quellen} t={t} f={f} /> : f.betrag(wert)}
                      </td>
                      <td className="max-w-xs whitespace-normal">{eigen ? <Bearbeitbar tabelle="Kontobewegung" id={b.id} feld="bezeichnung" wert={b.text || null} anzeige={b.text || "–"} darf={darfBearbeiten} quellen={quellen} t={t} f={f} /> : b.text}</td>
                      <td className="max-w-xs whitespace-normal text-xs text-slate-600">{b.quelle}</td>
                      <td className="text-xs">
                        {link ? (
                          <Link href={link} className="text-teal-700 hover:underline">
                            {tm.herkunft[b.herkunft]}
                          </Link>
                        ) : (
                          tm.herkunft[b.herkunft]
                        )}
                      </td>
                      {schreiben && <td className="text-right">{eigen && <NurBeimBearbeiten><Formular aktion={bewegungLoeschen.bind(null, g.id, b.id)} absenden={tg.loeschen} art="sekundaer" bestaetigen={tg.loeschenFrage} inline /></NurBeimBearbeiten>}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </Tabelle>
            <Seitennavigation seite={seite} pfad={PFAD} sp={sp} t={t} f={f} />
          </>
        )}
        {schreiben && (
          <div className="mt-4 grid gap-6 border-t border-slate-100 pt-4 lg:grid-cols-2">
            <Formular aktion={bewegungErfassen.bind(null, g.id)} absenden={tg.bewegungErfassen} zuruecksetzen>
              <Felder>
                <Feld name="datum" label={tg.datum} typ="date" pflicht />
                <Auswahl name="art" label={tg.art} pflicht wert="STEUER" optionen={EIGENE_ARTEN.map((a) => ({ wert: a, text: tm.arten[a] }))} />
                <Feld name="betrag" label={tg.betrag} pflicht inputMode="decimal" />
                <Feld name="bezeichnung" label={tg.text} />
                <Feld name="quelle" label={tg.quelle} hinweis={tg.quelleHinweis} />
                {konten.length > 1 && <Auswahl name="konto" label={tg.konto} leerText="–" optionen={konten.map((k) => ({ wert: k, text: k }))} />}
              </Felder>
            </Formular>
            <Formular aktion={kontostandHinzufuegen.bind(null, g.id)} absenden={tg.kontostandErfassen} zuruecksetzen>
              <Felder>
                <Feld name="konto" label={tg.konto} pflicht wert={konten[0] ?? ""} hinweis={tg.kontoHinweis} />
                <Feld name="stichtag" label={tg.stichtag} typ="date" pflicht wert={monatsende(bis)} />
                <Feld name="betrag" label={tg.betrag} pflicht inputMode="decimal" />
                <Feld name="quelle" label={tg.quelle} hinweis={tg.quelleHinweis} />
              </Felder>
            </Formular>
          </div>
        )}
      </Karte>
      <Glossar begriffe={["Kontoabgleich", "HvKonto", "Kapitaldienst"]} t={t} />
    </div>
  );
}
