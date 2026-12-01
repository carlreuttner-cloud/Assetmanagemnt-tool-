import Link from "next/link";
import type { ReactNode } from "react";
import { Formular } from "@/components/formular";
import { Begriff, Glossar, MitHerleitung, Unbekannt } from "@/components/herleitung";
import { Auswahl, Feld, Felder, Kachel, Kacheln, Karte, Leer, Marke, Seitenkopf, Tabelle, rechts } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { ansichtStichtag, pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { isoDatum } from "@/lib/datum";
import { erlaubt, ladeRechengrundlage } from "@/lib/daten/portfolio";
import { formatierer } from "@/lib/format";
import { dezimal, type Decimal } from "@/lib/geld";
import { hausSummen, verkehrswertEintragAm } from "@/lib/kennzahlen";
import { zinssatz } from "@/lib/kredit";
import { abweichungZumMarkt, MARKT_ARTEN, mietpotenzialJahr, passenderMarktwert, restbindungJahre, type MarktArt, type Marktdatum, type Treffer } from "@/lib/marktvergleich";
import { jahresNettokaltmiete } from "@/lib/miete";
import { reiterErlaubt } from "@/lib/navigation";
import { marktdatumAnlegen, marktdatumLoeschen } from "./aktionen";
import { ladeMietaenderungen, mvIdsMitEntscheidung } from "@/lib/daten/mietaenderungen";
import { vertraglicheMiete } from "@/lib/mietaenderung";
import { istAktiv } from "@/lib/kennzahlen";

export default async function MarktvergleichSeite() {
  const kontext = await pruefeZugriff("haeuser");
  const t = texte(kontext.mandant.sprache);
  const tm = t.marktvergleich;
  const f = formatierer(kontext.mandant);
  const stichtag = ansichtStichtag(kontext);
  const mitKrediten = darf(kontext.rechte, "gesellschaften", "lesen") && reiterErlaubt(kontext.rechte, "/kredite");
  const { haeuser, kredite, referenzwerte, sicht } = await ladeRechengrundlage(kontext, { bereich: true });
  const [stamm, roh] = await Promise.all([
    kontext.db.haus.findMany({ where: { id: { in: haeuser.map((h) => h.id) } }, orderBy: { bezeichnung: "asc" }, select: { id: true, bezeichnung: true, ort: true } }),
    kontext.db.marktdatum.findMany({ where: { OR: [{ hausId: null }, { hausId: erlaubt(sicht.hausIds) }] }, orderBy: [{ art: "asc" }, { stichtag: "desc" }], include: { haus: { select: { bezeichnung: true } } } }),
  ]);
  const daten: Marktdatum[] = roh.map((d) => ({ id: d.id, art: d.art, hausId: d.hausId, ort: d.ort, wert: dezimal(d.wert), stichtag: isoDatum(d.stichtag), quelle: d.quelle, zinsbindungJahre: d.zinsbindungJahre }));
  const schreiben = darf(kontext.rechte, "haeuser", "schreiben");

  const quelleZelle = (tr: Treffer | null) =>
    tr ? (
      <div className="text-xs">
        <div>{tr.datum.quelle}</div>
        <div className="text-slate-500">
          {f.datum(tr.datum.stichtag)} · {tm.geltung[tr.geltung]}
          {tr.veraltet && <Marke ton="warnung">{tm.veraltet}</Marke>}
        </div>
      </div>
    ) : (
      <span className="text-xs text-slate-500">{tm.keinMarktwert}</span>
    );
  const abweichungZelle = (a: ReturnType<typeof abweichungZumMarkt>, fmt: (d: Decimal) => string, niedrigGut: boolean) =>
    a ? (
      <span className={a.differenz.isZero() ? "" : a.differenz.isNegative() === niedrigGut ? "text-emerald-700" : "text-amber-700"}>
        <MitHerleitung ausrichtung="rechts" wert={`${fmt(a.differenz)}${a.prozent ? ` (${f.prozent(a.prozent, 1)})` : ""}`} herleitung={{ berechnung: tm.abweichungFormel }} t={t} />
      </span>
    ) : (
      <Unbekannt t={t} />
    );

  // Grundlage für den Marktvergleich ist die vertragliche Miete ohne befristete Minderung (src/lib/mietaenderung.ts):
  // Zuschlag je Haus und Nutzungsart für laufende, bestätigte Minderungen (nur Verträge mit gespeicherter Entscheidung).
  const mitEntscheidung = await mvIdsMitEntscheidung(kontext);
  const minderMvs = mitEntscheidung.size
    ? await kontext.db.mietverhaeltnis.findMany({
        where: { id: { in: [...mitEntscheidung] }, einheit: { hausId: erlaubt(sicht.hausIds) } },
        select: { id: true, einheitId: true, beginn: true, ende: true, indexmiete: true, sollMiete: true, einheit: { select: { hausId: true, art: true } } },
      })
    : [];
  const minderAenderungen = await ladeMietaenderungen(kontext, minderMvs.map((m) => ({ id: m.id, einheitId: m.einheitId, beginn: isoDatum(m.beginn), ende: isoDatum(m.ende), indexmiete: m.indexmiete })));
  const zuschlag = new Map<string, { betrag: Decimal; anzahl: number }>();
  for (const m of minderMvs) {
    if (!istAktiv({ beginn: isoDatum(m.beginn), ende: isoDatum(m.ende) }, stichtag)) continue;
    const soll = dezimal(m.sollMiete);
    const v = vertraglicheMiete(soll, minderAenderungen.get(m.id) ?? [], stichtag);
    if (!v.gemindert || !v.miete.greaterThan(soll)) continue;
    const k = `${m.einheit.hausId}:${m.einheit.art}`;
    const z = zuschlag.get(k) ?? { betrag: dezimal(0), anzahl: 0 };
    zuschlag.set(k, { betrag: z.betrag.plus(v.miete.minus(soll)), anzahl: z.anzahl + 1 });
  }

  // Miete je Haus und Nutzungsart
  type MietZeile = { hausId: string; name: string; ort: string | null; art: "WOHNUNG" | "GEWERBE"; eigen: Decimal | null; sollMonat: Decimal; vermietet: Decimal; markt: Treffer | null; potenzial: Decimal | null; minderung: { betrag: Decimal; anzahl: number } | null };
  const mietZeilen: MietZeile[] = [];
  const renditeZeilen: Array<{ hausId: string; name: string; ort: string | null; eigen: Decimal | null; jnkm: Decimal; vw: { stichtag: string; wert: Decimal } | null; markt: Treffer | null }> = [];
  for (const h of stamm) {
    const d = haeuser.find((x) => x.id === h.id)!;
    const s = hausSummen(d, stichtag);
    for (const art of ["WOHNUNG", "GEWERBE"] as const) {
      const a = s.nachArt[art];
      if (a.einheiten === 0) continue;
      const vermietet = a.flaeche.minus(a.leerFlaeche);
      const z = zuschlag.get(`${h.id}:${art}`);
      const sollMonat = z ? a.sollMonat.plus(z.betrag) : a.sollMonat;
      const eigen = vermietet.greaterThan(0) ? sollMonat.dividedBy(vermietet) : null;
      const markt = passenderMarktwert(daten, art === "WOHNUNG" ? "MIETE_WOHNEN" : "MIETE_GEWERBE", { hausId: h.id, ort: h.ort }, stichtag);
      mietZeilen.push({ hausId: h.id, name: h.bezeichnung, ort: h.ort, art, eigen, sollMonat, vermietet, markt, potenzial: mietpotenzialJahr(eigen, markt?.datum.wert ?? null, vermietet), minderung: z ?? null });
    }
    const vw = verkehrswertEintragAm(d, stichtag);
    const jnkm = jahresNettokaltmiete(s.sollMonat);
    renditeZeilen.push({ hausId: h.id, name: h.bezeichnung, ort: h.ort, jnkm, vw, eigen: vw && !vw.wert.isZero() ? jnkm.dividedBy(vw.wert).times(100) : null, markt: passenderMarktwert(daten, "RENDITE", { hausId: h.id, ort: h.ort }, stichtag) });
  }
  const mitMarkt = mietZeilen.filter((z) => z.potenzial !== null);
  // Potenzial (unter Markt) und Mehrmiete über Markt getrennt summieren, damit sie sich nicht verrechnen
  const potenzialSumme = mitMarkt.reduce((x, z) => (z.potenzial!.greaterThan(0) ? x.plus(z.potenzial!) : x), dezimal(0));
  const ueberMarktSumme = mitMarkt.reduce((x, z) => (z.potenzial!.lessThan(0) ? x.minus(z.potenzial!) : x), dezimal(0));
  const unterMarkt = new Set(mitMarkt.filter((z) => z.potenzial!.greaterThan(0)).map((z) => z.hausId)).size;

  // Zinsen je Kredit
  const kreditZeilen = mitKrediten
    ? kredite
        .filter((k) => !k.kreditart || k.kreditart === "BANK")
        .map((k) => {
        const zins = zinssatz(k, referenzwerte, stichtag);
        const bindung = k.zinsArt === "VARIABEL" ? null : restbindungJahre(k.zinsbindungBis, stichtag);
        const markt = passenderMarktwert(daten, "ZINS", { zinsbindungJahre: k.zinsArt === "VARIABEL" || bindung === 0 ? null : bindung }, stichtag);
        return { k, zins, bindung, markt, abw: abweichungZumMarkt(zins, markt?.datum.wert ?? null) };
      })
    : [];
  const ueberMarkt = kreditZeilen.filter((z) => z.abw?.differenz.greaterThan(0)).length;
  const fmtM2 = (w: Decimal) => `${f.betrag(w)}/m²`;
  const fmtPp = (w: Decimal) => fuelle(tm.prozentpunkte, { wert: f.faktor(w, 2) });
  const artName = (a: MarktArt) => tm.artenKurz[a];
  const zeigeWert = (d: { art: MarktArt; wert: Decimal }): ReactNode => (d.art === "MIETE_WOHNEN" || d.art === "MIETE_GEWERBE" ? fmtM2(d.wert) : d.art === "KAUFPREISFAKTOR" ? f.faktor(d.wert, 1) : f.prozent(d.wert, 2));

  return (
    <div className="max-w-6xl space-y-6">
      <Seitenkopf titel={tm.titel} beschreibung={tm.beschreibung} />
      <p className="text-xs text-slate-500">{fuelle(tm.stichtag, { datum: f.datum(stichtag) })}</p>

      <Kacheln>
        <Kachel titel={tm.kacheln.unterMarkt} wert={mitMarkt.length ? `${unterMarkt} / ${new Set(mitMarkt.map((z) => z.hausId)).size}` : <Unbekannt t={t} />} />
        <Kachel
          titel={<Begriff k="Mietpotenzial" t={t}>{tm.kacheln.potenzial}</Begriff>}
          wert={mitMarkt.length ? <MitHerleitung wert={f.betragGanz(potenzialSumme)} herleitung={{ berechnung: tm.potenzialSummeFormel, stichtag: f.datum(stichtag) }} t={t} /> : <Unbekannt t={t} />}
          unter={mitMarkt.length < mietZeilen.length ? <span className="text-amber-700">{fuelle(tm.potenzialUnvollstaendig, { anzahl: mitMarkt.length, gesamt: mietZeilen.length })}</span> : undefined}
        />
        <Kachel
          titel={tm.kacheln.ueberMarktmiete}
          wert={mitMarkt.length ? <MitHerleitung wert={f.betragGanz(ueberMarktSumme)} herleitung={{ berechnung: tm.ueberMarktFormel, stichtag: f.datum(stichtag) }} t={t} /> : <Unbekannt t={t} />}
          unter={tm.ueberMarktHinweis}
        />
        {mitKrediten && <Kachel titel={tm.kacheln.ueberMarkt} wert={kreditZeilen.some((z) => z.abw) ? `${ueberMarkt} / ${kreditZeilen.filter((z) => z.abw).length}` : <Unbekannt t={t} />} />}
        <Kachel titel={tm.kacheln.marktdaten} wert={String(daten.length)} />
      </Kacheln>

      <Karte titel={tm.miete}>
        <p className="mb-3 text-xs text-slate-500">{tm.mieteHinweis}</p>
        {mietZeilen.length === 0 ? (
          <Leer>{tm.keineHaeuser}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{tm.spalten.haus}</th>
                <th>{tm.spalten.art}</th>
                <th className={rechts}>{tm.spalten.eigen}</th>
                <th className={rechts}>
                  <Begriff k="Marktmiete" t={t}>{tm.spalten.markt}</Begriff>
                </th>
                <th className={rechts}>{tm.spalten.abweichung}</th>
                <th className={rechts}>
                  <Begriff k="Mietpotenzial" t={t}>{tm.spalten.potenzial}</Begriff>
                </th>
                <th>{tm.spalten.quelle}</th>
              </tr>
            </thead>
            <tbody>
              {mietZeilen.map((z) => (
                <tr key={`${z.hausId}-${z.art}`} data-markt-miete={`${z.name}|${z.art}`}>
                  <td>
                    <Link href={`/haeuser/${z.hausId}`} className="hover:underline">
                      {z.name}
                    </Link>
                    {z.ort && <div className="text-xs text-slate-500">{z.ort}</div>}
                  </td>
                  <td>{t.nutzungsarten[z.art]}</td>
                  <td className={rechts}>
                    {z.eigen ? (
                      <MitHerleitung ausrichtung="rechts" wert={fmtM2(z.eigen)} herleitung={{ berechnung: fuelle(tm.eigenFormel, { art: t.nutzungsarten[z.art], miete: f.betrag(z.sollMonat), flaeche: f.flaeche(z.vermietet) }), stichtag: f.datum(stichtag), hinweis: z.minderung ? fuelle(t.mietaenderungen.marktHinweis, { anzahl: z.minderung.anzahl, betrag: f.betrag(z.minderung.betrag) }) : undefined }} t={t} />
                    ) : (
                      <Unbekannt t={t} grund={tm.keineVermietung} />
                    )}
                  </td>
                  <td className={rechts}>{z.markt ? fmtM2(z.markt.datum.wert) : <Unbekannt t={t} />}</td>
                  <td className={rechts}>{abweichungZelle(abweichungZumMarkt(z.eigen, z.markt?.datum.wert ?? null), fmtM2, false)}</td>
                  <td className={rechts}>{z.potenzial ? f.betragGanz(z.potenzial) : <Unbekannt t={t} />}</td>
                  <td>{quelleZelle(z.markt)}</td>
                </tr>
              ))}
            </tbody>
          </Tabelle>
        )}
      </Karte>

      <Karte titel={tm.rendite}>
        <p className="mb-3 text-xs text-slate-500">{tm.renditeHinweis}</p>
        <Tabelle>
          <thead>
            <tr>
              <th>{tm.spalten.haus}</th>
              <th className={rechts}>{tm.spalten.verkehrswert}</th>
              <th className={rechts}>
                <Begriff k="Mietrendite" t={t}>{tm.spalten.eigen}</Begriff>
              </th>
              <th className={rechts}>
                <Begriff k="BAR" t={t}>{tm.spalten.markt}</Begriff>
              </th>
              <th className={rechts}>{tm.spalten.abweichung}</th>
              <th>{tm.spalten.quelle}</th>
            </tr>
          </thead>
          <tbody>
            {renditeZeilen.map((z) => (
              <tr key={z.hausId}>
                <td>
                  {z.name}
                  {z.ort && <div className="text-xs text-slate-500">{z.ort}</div>}
                </td>
                <td className={rechts}>
                  {z.vw ? (
                    <>
                      {f.betragGanz(z.vw.wert)}
                      <div className="text-xs text-slate-500">{f.datum(z.vw.stichtag)}</div>
                    </>
                  ) : (
                    <Unbekannt t={t} grund={tm.keinVerkehrswert} />
                  )}
                </td>
                <td className={rechts}>
                  {z.eigen ? (
                    <MitHerleitung ausrichtung="rechts" wert={f.prozent(z.eigen, 2)} herleitung={{ berechnung: fuelle(tm.renditeFormel, { jnkm: f.betrag(z.jnkm), wert: f.betrag(z.vw!.wert) }), stichtag: `${f.datum(stichtag)} / ${f.datum(z.vw!.stichtag)}` }} t={t} />
                  ) : (
                    <Unbekannt t={t} />
                  )}
                </td>
                <td className={rechts}>{z.markt ? f.prozent(z.markt.datum.wert, 2) : <Unbekannt t={t} />}</td>
                <td className={rechts}>{abweichungZelle(abweichungZumMarkt(z.eigen, z.markt?.datum.wert ?? null), fmtPp, false)}</td>
                <td>{quelleZelle(z.markt)}</td>
              </tr>
            ))}
          </tbody>
        </Tabelle>
      </Karte>

      {mitKrediten && (
        <Karte titel={tm.zinsen}>
          <p className="mb-3 text-xs text-slate-500">{tm.zinsenHinweis}</p>
          {kreditZeilen.length === 0 ? (
            <Leer>{tm.keineKredite}</Leer>
          ) : (
            <Tabelle>
              <thead>
                <tr>
                  <th>{tm.spalten.kredit}</th>
                  <th className={rechts}>{tm.spalten.zins}</th>
                  <th className={rechts}>
                    <Begriff k="Zinsbindung" t={t}>{tm.spalten.bindung}</Begriff>
                  </th>
                  <th className={rechts}>{tm.spalten.markt}</th>
                  <th className={rechts}>{tm.spalten.abweichung}</th>
                  <th>{tm.spalten.quelle}</th>
                </tr>
              </thead>
              <tbody>
                {kreditZeilen.map(({ k, zins, bindung, markt, abw }) => (
                  <tr key={k.id}>
                    <td>
                      <Link href={`/gesellschaften/kredite/${k.id}`} className="hover:underline">
                        {k.bezeichnung}
                      </Link>
                    </td>
                    <td className={rechts}>{zins ? f.prozent(zins, 3) : <Unbekannt t={t} grund={tm.keinZins} />}</td>
                    <td className={rechts}>{k.zinsArt === "VARIABEL" ? tm.variabel : bindung === null ? <Unbekannt t={t} /> : bindung === 0 ? tm.abgelaufen : fuelle(tm.jahre, { anzahl: bindung })}</td>
                    <td className={rechts}>
                      {markt ? (
                        <>
                          {f.prozent(markt.datum.wert, 2)}
                          <div className="text-xs text-slate-500">{markt.datum.zinsbindungJahre ? fuelle(tm.bindungMarkt, { anzahl: markt.datum.zinsbindungJahre }) : tm.variabel}</div>
                        </>
                      ) : (
                        <Unbekannt t={t} />
                      )}
                    </td>
                    <td className={rechts}>{abweichungZelle(abw, fmtPp, true)}</td>
                    <td>{quelleZelle(markt)}</td>
                  </tr>
                ))}
              </tbody>
            </Tabelle>
          )}
        </Karte>
      )}

      <Karte titel={tm.daten}>
        <p className="mb-3 text-xs text-slate-500">{tm.datenHinweis}</p>
        {roh.length === 0 ? (
          <Leer>{tm.keineDaten}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{tm.art}</th>
                <th className={rechts}>{tm.spalten.wert}</th>
                <th>{tm.spalten.gilt}</th>
                <th>{tm.spalten.quelle}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {roh.map((d, i) => (
                <tr key={d.id} data-marktdatum={d.art}>
                  <td>
                    {artName(d.art)}
                    {d.art === "ZINS" && <div className="text-xs text-slate-500">{d.zinsbindungJahre ? fuelle(tm.jahre, { anzahl: d.zinsbindungJahre }) : tm.variabel}</div>}
                  </td>
                  <td className={rechts}>{zeigeWert(daten[i])}</td>
                  <td>{d.haus?.bezeichnung ?? d.ort ?? tm.allgemein}</td>
                  <td className="text-xs">
                    {d.quelle}
                    <div className="text-slate-500">
                      {f.datum(isoDatum(d.stichtag))}
                      {d.erstelltVon && ` · ${d.erstelltVon}`}
                    </div>
                  </td>
                  <td className="text-right">{schreiben && <Formular aktion={marktdatumLoeschen.bind(null, d.id)} absenden={t.allgemein.loeschen} bestaetigen={tm.loeschenFrage} inline />}</td>
                </tr>
              ))}
            </tbody>
          </Tabelle>
        )}
        {schreiben && (
          <div className="mt-4 border-t border-slate-100 pt-4">
            <h3 className="mb-2 text-sm font-semibold">{tm.neu}</h3>
            <Formular aktion={marktdatumAnlegen} absenden={tm.anlegen} zuruecksetzen>
              <Felder>
                <Auswahl name="art" label={tm.art} pflicht optionen={MARKT_ARTEN.map((a) => ({ wert: a, text: tm.arten[a] }))} />
                <Feld name="wert" label={tm.wert} pflicht inputMode="decimal" hinweis={tm.wertHinweis} />
                <Feld name="stichtag" label={tm.datum} typ="date" pflicht />
                <Feld name="quelle" label={tm.quelle} pflicht platzhalter={tm.quellePlatzhalter} />
                <Auswahl name="hausId" label={tm.haus} leerText="" optionen={stamm.map((h) => ({ wert: h.id, text: h.bezeichnung }))} />
                <Feld name="ort" label={tm.ort} />
                <Feld name="stadtteil" label={tm.stadtteil} />
                <Feld name="wertVon" label={tm.wertVon} inputMode="decimal" />
                <Feld name="wertBis" label={tm.wertBis} inputMode="decimal" />
                <Feld name="link" label={tm.link} platzhalter="https://" />
                <Feld name="abgerufenAm" label={tm.abgerufenAm} typ="date" />
                <Feld name="zinsbindungJahre" label={tm.zinsbindung} inputMode="numeric" />
              </Felder>
            </Formular>
          </div>
        )}
      </Karte>

      <Glossar begriffe={["Marktmiete", "Mietpotenzial", "Mietrendite", "BAR", "Zinsbindung", "NKM"]} t={t} />
    </div>
  );
}
