import Link from "next/link";
import { Balkendiagramm, Liniendiagramm } from "@/components/diagramme";
import { Begriff, Glossar, Kennzahl, Unbekannt } from "@/components/herleitung";
import { Kachel, Kacheln, Karte, Gekuerzt, Leer, Marke, Reiter, Seitenkopf, Tabelle, rechts, MieteZelle } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { ansichtStichtag, pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { formatMonat, monatsende, monatsNummer } from "@/lib/datum";
import { ladeRechengrundlage } from "@/lib/daten/portfolio";
import { dezimal } from "@/lib/geld";
import { formatierer } from "@/lib/format";
import { gruppenKennzahlen, zeitreihe, zinsbindungsProfil } from "@/lib/kennzahlen";
import type { Warnung } from "@/lib/warnungen";
import { ladeWarnungen, warnungSchluessel, warnungText } from "@/lib/daten/warnungen";
import { offeneAufgabenJeSchluessel } from "@/lib/daten/aufgaben";
import { AufgabeKnopf } from "./aufgaben/aufgabe-knopf";
import { LeerstandKreis, LeerstandZelle } from "@/components/nutzungsart";
import { SeitLogin, SeitLoginZeile, ladeSeitLogin } from "@/components/seit-login";
import { CovenantZeile, Verlaufslinie, Vorjahr, covenantGrenzen, designZusatz } from "@/components/kennzahl-verlauf";

import { BEDEUTUNG_FARBE } from "@/lib/farben";
import { ErtragKacheln } from "@/components/ertrag";
import { durchschnittszins, waleNachArt } from "@/lib/ertrag";
const MAX_WARNUNGEN = 12;

export default async function UebersichtSeite({ searchParams }: PageProps<"/">) {
  const kontext = await pruefeZugriff("uebersicht");
  const t = texte(kontext.mandant.sprache);
  const tu = t.uebersicht;
  const tk = t.kennzahlen;
  const f = formatierer(kontext.mandant);
  const stichtag = ansichtStichtag(kontext);
  const sp = await searchParams;
  const { haeuser, kredite, referenzwerte, sicht } = await ladeRechengrundlage(kontext, { bereich: true });

  if (haeuser.length === 0 && kredite.length === 0) {
    return (
      <div>
        <Seitenkopf titel={tu.titel} beschreibung={t.seiten.uebersicht} />
        <Leer
          aktionen={[
            ...(darf(kontext.rechte, "gesellschaften", "schreiben") ? [{ href: "/gesellschaften/neu", text: t.leerZustand.gesellschaftAnlegen }] : []),
            ...(darf(kontext.rechte, "import", "schreiben") ? [{ href: "/import", text: t.leerZustand.importieren }] : []),
          ]}
        >
          {t.leerZustand.uebersicht}
        </Leer>
      </div>
    );
  }

  const gesamt = gruppenKennzahlen(haeuser, kredite, referenzwerte, stichtag);
  const [{ warnungen, arten, gesellschaften, link, covenants }, offeneAufgaben] = await Promise.all([
    ladeWarnungen(kontext, stichtag, { haeuser, kredite, referenzwerte, sicht }),
    darf(kontext.rechte, "uebersicht", "schreiben") ? offeneAufgabenJeSchluessel(kontext) : null,
  ]);

  const details = kontext.rechte.hausverwaltungsdetails;
  const darfGesellschaften = darf(kontext.rechte, "gesellschaften");

  // Verlauf: 24 Monate zurück (nur belegte Werte; Planwerte je Kredit auf der Kreditseite)
  const jetzt = monatsNummer(stichtag);
  const vergangen = Array.from({ length: 25 }, (_, i) => monatsende(jetzt - 24 + i));
  const reiheVorher = zeitreihe(haeuser, kredite, [...vergangen.slice(0, -1), stichtag]);
  const profil = zinsbindungsProfil(kredite, stichtag);
  const jeGesellschaft = gesellschaften
    .map((g) => ({
      g,
      k: gruppenKennzahlen(
        haeuser.filter((h) => h.gesellschaftId === g.id),
        kredite.filter((k) => k.gesellschaftId === g.id),
        referenzwerte,
        stichtag,
      ),
    }))
    .filter((x) => x.k.haeuser > 0 || !x.k.restschuld.isZero());

  const filter = arten.find((a) => a === sp.warnung) ?? null;
  const gefiltert = filter ? warnungen.filter((w) => w.art === filter) : warnungen;
  const alle = sp.alle === "1";
  const sichtbar = alle ? gefiltert : gefiltert.slice(0, MAX_WARNUNGEN);
  const text = (w: Warnung) => warnungText(w, t, f, stichtag);
  const query = (warnung: string | null, mitAlle = false) => {
    const q = new URLSearchParams();
    if (warnung) q.set("warnung", warnung);
    if (mitAlle) q.set("alle", "1");
    const s = q.toString();
    return s ? `/?${s}#warnungen` : "/#warnungen";
  };

  const p = { k: gesamt, t, f, stichtag };
  // Vorjahreswert und Covenant-Grenzen unter den Kennzahlen; Verlaufslinie (letzte 12 Monate der Entwicklung) nur im Design „Modern“
  const z = designZusatz(haeuser, kredite, stichtag, { mitVerlauf: kontext.design?.art === "MODERN", verlauf: reiheVorher.slice(-12) });
  const zp = { z, t, f };
  const seitLogin = await ladeSeitLogin({ kontext, t, f, stichtag, grundlage: { haeuser, kredite, referenzwerte }, covenants, warnungen });
  const gesamtMiete = jeGesellschaft.reduce((s, x) => s.plus(x.k.sollJahr), dezimal(0));

  return (
    <div className="space-y-8">
      <Seitenkopf titel={tu.titel} beschreibung={`${t.seiten.uebersicht} ${fuelle(tu.stand, { datum: f.datum(stichtag) })}`} />

      <SeitLoginZeile d={seitLogin} t={t} f={f} />

      {/* Kernkennzahlen: Verkehrswert, Restschuld mit LTV, JNKM, DSCR */}
      <Kacheln>
        <Kachel
          gross
          titel={tk.verkehrswert}
          wert={<Kennzahl art="verkehrswert" {...p} ganz />}
          vergleich={<Vorjahr {...zp} art="verkehrswert" format={f.betragGanz} />}
          verlauf={<Verlaufslinie z={z} art="verkehrswert" name={tk.verkehrswert} einheit="€" t={t} />}
          unter={
            <>
              {tk.kaufpreis}: <Kennzahl art="kaufpreis" {...p} ganz />
            </>
          }
        />
        <Kachel
          gross
          titel={<Begriff k="Restschuld" t={t}>{tk.restschuld}</Begriff>}
          wert={<Kennzahl art="restschuld" {...p} ganz />}
          vergleich={
            <>
              <Vorjahr {...zp} art="restschuld" format={f.betragGanz} />
              <CovenantZeile g={covenantGrenzen(covenants, "LTV")} kennzahl={<Begriff k="LTV" t={t} />} format={(w) => f.prozent(w, w.isInteger() ? 0 : 1)} t={t} />
            </>
          }
          verlauf={<Verlaufslinie z={z} art="restschuld" name={tk.restschuld} einheit="€" t={t} />}
          unter={
            <>
              <Begriff k="LTV" t={t} />: <Kennzahl art="ltv" {...p} />
            </>
          }
          ton={gesamt.ltv && gesamt.ltv.greaterThan(70) ? "warnung" : undefined}
        />
        <Kachel
          gross
          titel={
            <>
              {tk.sollMieteJahr} (<Begriff k="JNKM" t={t} />)
            </>
          }
          wert={<Kennzahl art="sollJahr" {...p} />}
          vergleich={<Vorjahr {...zp} art="sollJahr" format={f.betrag} />}
          verlauf={<Verlaufslinie z={z} art="sollJahr" name={tk.sollMieteJahr} einheit="€" t={t} />}
          unter={
            <>
              {tk.sollMieteMonat}: <Kennzahl art="sollMonat" {...p} />
            </>
          }
          mehr={
            <div>
              {tk.istMieteJahr}: <Kennzahl art="istJahr" {...p} />
            </div>
          }
        />
        <Kachel
          gross
          titel={<Begriff k="DSCR" t={t} />}
          wert={<Kennzahl art="dscr" {...p} />}
          vergleich={<CovenantZeile g={covenantGrenzen(covenants, "DSCR")} kennzahl={<Begriff k="DSCR" t={t} />} format={(w) => f.zahl(w, 2)} t={t} />}
          unter={
            <>
              <Begriff k="ICR" t={t} />: <Kennzahl art="icr" {...p} />
            </>
          }
          mehr={
            <div>
              <Begriff k="Kapitaldienst" t={t}>{tk.kapitaldienstJahr}</Begriff>: <Kennzahl art="kapitaldienst" {...p} ganz />
            </div>
          }
          ton={gesamt.dscr && gesamt.dscr.lessThan("1.2") ? "warnung" : undefined}
        />
      </Kacheln>

      <Kacheln>
        <Kachel titel={tu.eigenkapital} wert={<Kennzahl art="eigenkapital" {...p} ganz />} unter={`${gesamt.haeuser} ${tk.haeuser} · ${kredite.length} ${tk.kredite}`} />
        <Kachel
          titel={<Begriff k="Leerstand" t={t}>{tk.leerstandFlaeche}</Begriff>}
          wert={<Kennzahl art="leerstand" {...p} />}
          unter={`${gesamt.leereEinheiten} / ${gesamt.einheiten} ${tk.einheiten}`}
          mehr={
            <>
              <div>
                {`${tk.erwartetLeer}: `}
                <Kennzahl art="erwartetLeerMonat" {...p} /> ({t.allgemein.jahr} {f.jahresmiete(gesamt.erwartetLeerMonat)})
              </div>
              <LeerstandKreis nachArt={gesamt.nachArt} t={t} f={f} groesse={64} legende />
            </>
          }
          ton={gesamt.leerstandQuote && gesamt.leerstandQuote.greaterThanOrEqualTo(10) ? "warnung" : undefined}
        />
        {details && <Kachel titel={tk.rueckstand} wert={kontext.standZum ? <Unbekannt t={t} grund={t.stand.rueckstandHinweis} /> : f.betrag(gesamt.rueckstand)} ton={gesamt.rueckstand.greaterThan(0) ? "schlecht" : undefined} />}
        <Kachel
          titel={<Begriff k="BAR" t={t}>{tk.bruttoanfangsrendite}</Begriff>}
          wert={<Kennzahl art="bruttoanfangsrendite" {...p} />}
          unter={
            <>
              <Begriff k="Kaufpreisfaktor" t={t}>{tk.kaufpreisfaktor}</Begriff>: <Kennzahl art="kaufpreisfaktor" {...p} />
            </>
          }
          mehr={
            <div>
              {tk.mietrendite}: <Kennzahl art="mietrendite" {...p} />
            </div>
          }
        />
      </Kacheln>

      <section aria-labelledby="ertrag">
        <h2 id="ertrag" className="mb-2 text-sm font-semibold text-slate-700">{t.ertrag.titel}</h2>
        <ErtragKacheln
          k={gesamt}
          t={t}
          f={f}
          stichtag={stichtag}
          nachtragen={{ bewirtschaftung: "/fehlende-daten", kaufnebenkosten: "/fehlende-daten" }}
          zins={durchschnittszins(kredite, referenzwerte, stichtag)}
          wale={waleNachArt(haeuser, stichtag)}
          mitKrediten={kredite.length > 0}
        />
      </section>

      <SeitLogin d={seitLogin} t={t} f={f} stichtag={stichtag} link={link} />

      <div id="warnungen">
        <Karte titel={`${tu.warnungen} (${warnungen.length})`}>
          <Reiter
            eintraege={[
              { href: query(null), text: fuelle(tu.filterAlle, { anzahl: warnungen.length }), aktiv: filter === null },
              ...arten.map((a) => ({
                href: query(a),
                text: `${tu.arten[a]} (${warnungen.filter((w) => w.art === a).length})`,
                aktiv: filter === a,
              })),
            ]}
          />
          {gefiltert.length === 0 ? (
            <Leer>{tu.keineWarnungen}</Leer>
          ) : (
            <ul className="divide-y divide-slate-100">
              {sichtbar.map((w, i) => {
                const ziel = link(w);
                return (
                  <li
                    key={i}
                    className="grid grid-cols-[6rem_minmax(0,1fr)] items-baseline gap-x-3 gap-y-0.5 py-2 text-sm lg:grid-cols-[6rem_11rem_minmax(0,16rem)_minmax(0,1fr)]"
                    data-warnung
                  >
                    <span>
                      <Marke ton={w.stufe === "hoch" ? "schlecht" : "warnung"}>{tu.stufen[w.stufe]}</Marke>
                    </span>
                    <Gekuerzt text={tu.arten[w.art]} className="text-xs font-medium uppercase tracking-wide text-slate-500" />
                    <span className="col-start-2 min-w-0 break-words lg:col-start-auto">
                      {ziel.href ? (
                        <Link href={ziel.href} className="font-medium hover:underline">
                          {ziel.name}
                        </Link>
                      ) : (
                        <span className="font-medium">{ziel.name}</span>
                      )}
                    </span>
                    <span className="col-start-2 min-w-0 text-slate-600 lg:col-start-auto">
                      {text(w)}
                      {offeneAufgaben && (
                        <span className="ml-2 inline-block align-middle">
                          <AufgabeKnopf art="warnung" schluessel={warnungSchluessel(w)} offen={offeneAufgaben} t={t} />
                        </span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          {!alle && gefiltert.length > MAX_WARNUNGEN && (
            <Link href={query(filter, true)} className="mt-2 inline-block text-sm text-slate-700 underline">
              {fuelle(tu.alleAnzeigen, { anzahl: gefiltert.length })}
            </Link>
          )}
          <p className="mt-3 text-xs text-slate-500">{tu.schwellenHinweis}</p>
        </Karte>
      </div>

      <div className="grid grid-cols-1 gap-8 xl:grid-cols-5">
        <Karte titel={tu.entwicklung} className="xl:col-span-3">
          <Liniendiagramm
            reihen={[
              { name: tk.verkehrswert, punkte: reiheVorher.map((x) => ({ x: x.datum, y: x.verkehrswert })) },
              { name: tu.restschuldBelegt, punkte: reiheVorher.map((x) => ({ x: x.datum, y: x.restschuld })) },
            ]}
            formatY={(w) => f.betragKurz(w)}
            formatX={(d) => formatMonat(d)}
            ab0
          />
          <p className="mt-2 text-xs text-slate-500">{tu.entwicklungHinweis}</p>
        </Karte>
        <Karte titel={tu.zinsbindungsprofil} className="xl:col-span-2">
          <Balkendiagramm
            balken={profil.map((g) => ({
              name: g.jahr === "variabel" ? tu.variabel : g.jahr,
              wert: g.restschuld,
              zusatz:
                (g.anzahl === 1 ? tu.einKredit : fuelle(tu.kreditAnzahl, { anzahl: g.anzahl })) +
                (g.ohneBeleg > 0 ? ` · ${fuelle(tu.ohneBeleg, { anzahl: g.ohneBeleg })}` : ""),
              farbe: g.jahr === "variabel" ? BEDEUTUNG_FARBE.variabel : Number(g.jahr) <= Number(stichtag.slice(0, 4)) + 1 ? BEDEUTUNG_FARBE.negativ : BEDEUTUNG_FARBE.gut,
            }))}
            format={(w) => f.betragKurz(w)}
          />
        </Karte>
      </div>

        <Karte titel={tu.gesellschaften}>
          <Tabelle>
            <thead>
              <tr>
                <th>{t.gesellschaften.name}</th>
                <th className={rechts}>{tk.verkehrswert}</th>
                <th className={rechts}>{tk.restschuld}</th>
                <th className={rechts}>
                  <Begriff k="LTV" t={t} />
                </th>
                <th className={rechts}>
                  {tk.sollMiete} ({t.allgemein.monat} / {t.allgemein.jahr})
                </th>
                <th className={rechts}>{tu.anteilMiete}</th>
                <th className={rechts}>{tk.leerstand}</th>
                <th className={rechts}>
                  <Begriff k="DSCR" t={t} />
                </th>
              </tr>
            </thead>
            <tbody>
              {jeGesellschaft.map(({ g, k }) => (
                <tr key={g.id}>
                  <td>
                    {darfGesellschaften ? (
                      <Link href={`/gesellschaften/${g.id}`} className="font-medium hover:underline">
                        {g.name}
                      </Link>
                    ) : (
                      g.name
                    )}
                  </td>
                  <td className={rechts}>
                    <Kennzahl art="verkehrswert" k={k} t={t} f={f} stichtag={stichtag} ganz ausrichtung="rechts" />
                  </td>
                  <td className={rechts}>
                    <Kennzahl art="restschuld" k={k} t={t} f={f} stichtag={stichtag} ganz ausrichtung="rechts" />
                  </td>
                  <td className={rechts}>
                    <Kennzahl art="ltv" k={k} t={t} f={f} stichtag={stichtag} ausrichtung="rechts" />
                  </td>
                  <td className={rechts}>
                    <MieteZelle monat={f.betrag(k.sollMonat)} jahr={f.betrag(k.sollJahr)} />
                  </td>
                  <td className={rechts}>{gesamtMiete.isZero() ? "–" : f.prozent(k.sollJahr.dividedBy(gesamtMiete).times(100), 1)}</td>
                  <td className={rechts}>
                    <LeerstandZelle quote={f.prozent(k.leerstandQuote, 1)} nachArt={k.nachArt} t={t} f={f} />
                  </td>
                  <td className={rechts}>
                    <Kennzahl art="dscr" k={k} t={t} f={f} stichtag={stichtag} ausrichtung="rechts" />
                  </td>
                </tr>
              ))}
            </tbody>
          </Tabelle>
        </Karte>

      <Glossar begriffe={["Restschuld", "LTV", "DSCR", "ICR", "JNKM", "Kapitaldienst", "Leerstand", "BAR", "Kaufpreisfaktor", "Zinsbindung", "Covenant", "NOI", "NIY", "NOIRendite", "DebtYieldNoi", "CashflowNachKapitaldienst", "LeverageSpread", "WALT"]} t={t} />
    </div>
  );
}
