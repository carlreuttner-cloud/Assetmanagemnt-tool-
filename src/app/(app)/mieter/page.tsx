import Link from "next/link";
import { Bearbeitbar } from "@/components/bearbeitbar";
import { bearbeitenRechte, ladeWertquellen } from "@/lib/daten/bearbeiten";
import { StandVergleich } from "@/components/mieterstand";
import { LeerstandKreis, NutzungsartMarke, NutzungsartPunkt } from "@/components/nutzungsart";
import { Kachel, Kacheln, KnopfLink, Leer, Marke, MieteZelle, Reiter, Seitenkopf, Tabelle, knopfKlasse, rechts } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { ansichtStichtag, pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { bereichsSicht } from "@/lib/auth/auswahl";
import { isoDatum } from "@/lib/datum";
import { ladeHausverwaltungen, ladeZuordnungen, passtZuHv, verwaltungJeHaus } from "@/lib/daten/hausverwaltung";
import { ladeStaende, standAnsicht } from "@/lib/daten/mieterstand";
import { erlaubt } from "@/lib/daten/portfolio";
import { dezimal } from "@/lib/geld";
import { formatierer } from "@/lib/format";
import { istAktiv, type ArtSummen } from "@/lib/kennzahlen";
import { inFlaeche, NUTZUNGSARTEN, nutzungsartAus, type Nutzungsart } from "@/lib/nutzungsart";
import { mietStatus, monateSeitErhoehung } from "@/lib/mietverhaeltnis";
import { Seitennavigation } from "@/components/seitennavigation";
import { seitenweise, zahlWert } from "@/lib/seiten";
import { EntwicklungMarke, entwicklungTooltip } from "@/components/rueckstand";
import { ladeEntwicklungen, vergleichGrundText } from "@/lib/daten/rueckstaende";
import { darfEinheitNotiz, notizFilterAus, notizSortwert, NotizSpalteZelle, passtNotizFilter } from "@/components/notiz-spalte";
import { ladeEinheitNotizen } from "@/lib/daten/notizen";
import { MietaenderungHinweis } from "@/components/mietaenderungen";
import { ladeMietaenderungen } from "@/lib/daten/mietaenderungen";
import { wirksameLetzteErhoehung } from "@/lib/mietaenderung";
import { ExportDaten } from "@/components/export-daten";
import { exportMieterliste } from "@/lib/export/seiten/mieterliste";
import { exportKopf } from "@/lib/export/seiten/kopf";

const FILTER = ["aktiv", "rueckstand", "abweichung", "beendet", "alle", "leerstand"] as const;
type Filter = (typeof FILTER)[number];

export default async function MieterSeite({ searchParams }: PageProps<"/mieter">) {
  const sp = await searchParams;
  const status: Filter = FILTER.find((x) => x === sp.status) ?? "aktiv";
  const hausFilter = typeof sp.haus === "string" && sp.haus ? sp.haus : undefined;
  const suche = typeof sp.q === "string" ? sp.q.trim().toLowerCase() : "";
  const art = nutzungsartAus(sp.art);
  const hv = typeof sp.hv === "string" && sp.hv ? sp.hv : undefined;
  const sort = sp.sort === "hv" ? "hv" : undefined;
  const notizFilter = notizFilterAus(sp.notiz);

  const kontext = await pruefeZugriff("mieter");
  const t = texte(kontext.mandant.sprache);
  const f = formatierer(kontext.mandant);
  const tm = t.mieter;
  const stichtag = ansichtStichtag(kontext);
  const sicht = await bereichsSicht(kontext);
  const hausIds = erlaubt(sicht.hausIds, hausFilter);

  const ein = (w: string | string[] | undefined) => (typeof w === "string" ? w : undefined);
  const [haeuser, alleEinheiten, staende, zuordnungen, verwaltungen] = await Promise.all([
    kontext.db.haus.findMany({ where: { id: erlaubt(sicht.hausIds) }, orderBy: { bezeichnung: "asc" }, select: { id: true, bezeichnung: true } }),
    kontext.db.einheit.findMany({
      where: { hausId: hausIds, art },
      orderBy: [{ haus: { bezeichnung: "asc" } }, { bezeichnung: "asc" }],
      include: {
        haus: { select: { id: true, bezeichnung: true } },
        mietverhaeltnisse: { include: { mieter: { select: { id: true, name: true, istFirma: true } } }, orderBy: { beginn: "desc" } },
      },
    }),
    ladeStaende(kontext, hausIds, undefined, { stand: ein(sp.stand), vergleich: ein(sp.vergleich) }),
    ladeZuordnungen(kontext),
    ladeHausverwaltungen(kontext),
  ]);
  const hvJeHaus = verwaltungJeHaus(zuordnungen, stichtag);
  const passtHv = (hausId: string) => passtZuHv(hv, hvJeHaus.get(hausId));
  const einheiten = alleEinheiten.filter((e) => passtHv(e.hausId));
  // Notizen je Einheit (Spalte „Notizen“, Filter mit/ohne Notiz)
  const notizen = await ladeEinheitNotizen(kontext, einheiten.map((e) => e.id));
  const notizSchreiben = darfEinheitNotiz(kontext);
  const hvName = (hausId: string) => hvJeHaus.get(hausId)?.name ?? "\uffff";
  const staendeAnsicht = standAnsicht(staende, { stand: ein(sp.stand), vergleich: ein(sp.vergleich), art, filter: passtHv });

  const vertraege = einheiten.flatMap((e) =>
    e.mietverhaeltnisse.map((m) => {
      const beginn = isoDatum(m.beginn);
      const ende = isoDatum(m.ende);
      const soll = dezimal(m.sollMiete);
      const ist = dezimal(m.istMiete);
      return {
        id: m.id,
        mieter: m.mieter,
        einheit: e,
        beginn,
        ende,
        soll,
        ist,
        rueckstand: dezimal(m.rueckstand),
        rueckstandStichtag: isoDatum(m.rueckstandStichtag),
        status: mietStatus({ beginn, ende }, stichtag),
        monate: monateSeitErhoehung({ beginn, letzteMieterhoehung: isoDatum(m.letzteMieterhoehung) }, stichtag),
        letzteMieterhoehung: isoDatum(m.letzteMieterhoehung),
        indexmiete: m.indexmiete,
        kaution: m.kaution === null ? null : dezimal(m.kaution),
        notiz: m.notiz,
      };
    }),
  );
  const auswahl = vertraege
    .filter((v) => {
      if (suche && !v.mieter.name.toLowerCase().includes(suche)) return false;
      if (!passtNotizFilter(notizFilter, notizen, v.einheit.id)) return false;
      switch (status) {
        case "aktiv":
          return v.status === "aktiv";
        case "rueckstand":
          return v.rueckstand.greaterThan(0);
        case "abweichung":
          return v.status === "aktiv" && v.ist.lessThan(v.soll);
        case "beendet":
          return v.status === "beendet";
        default:
          return true;
      }
    })
    .sort((a, b) => (sort === "hv" ? hvName(a.einheit.hausId).localeCompare(hvName(b.einheit.hausId), "de") : 0) || a.mieter.name.localeCompare(b.mieter.name, "de"));

  const aktive = vertraege.filter((v) => v.status === "aktiv");
  const summeSoll = aktive.reduce((s, v) => s.plus(v.soll), dezimal(0));
  const summeIst = aktive.reduce((s, v) => s.plus(v.ist), dezimal(0));
  const summeRueckstand = vertraege.reduce((s, v) => s.plus(v.rueckstand), dezimal(0));
  const alleLeeren = einheiten
    .filter((e) => !e.mietverhaeltnisse.some((m) => istAktiv({ beginn: isoDatum(m.beginn), ende: isoDatum(m.ende) }, stichtag)))
    .map((e) => ({ e, leerSeit: e.mietverhaeltnisse.map((m) => isoDatum(m.ende)).filter((x): x is string => !!x && x < stichtag).sort().at(-1) ?? null }));
  const leere = alleLeeren.filter((x) => passtNotizFilter(notizFilter, notizen, x.e.id));
  if (sort === "hv") leere.sort((a, b) => hvName(a.e.hausId).localeCompare(hvName(b.e.hausId), "de"));
  // Leerstand je Nutzungsart für das Kreisdiagramm (Stellplätze mit eigener Fläche im inneren Ring)
  const leerNachArt = Object.fromEntries(
    NUTZUNGSARTEN.map((a) => {
      const alle = einheiten.filter((e) => e.art === a);
      const leer = alleLeeren.filter((x) => x.e.art === a).map((x) => x.e);
      const fl = (l: typeof alle) => l.reduce((s, e) => s.plus(dezimal(e.flaeche)), dezimal(0));
      const werte: ArtSummen = {
        einheiten: alle.length, leereEinheiten: leer.length, flaeche: fl(alle), leerFlaeche: fl(leer),
        sollMonat: dezimal(0), istMonat: dezimal(0),
        erwartetLeerMonat: leer.reduce((s, e) => s.plus(e.erwarteteMiete ? dezimal(e.erwarteteMiete) : 0), dezimal(0)),
      };
      return [a, werte];
    }),
  ) as Record<Nutzungsart, ArtSummen>;
  const summeLeer = leere.reduce((s, x) => s.plus(x.e.erwarteteMiete ? dezimal(x.e.erwarteteMiete) : 0), dezimal(0));
  const summeLeerAlle = alleLeeren.reduce((s, x) => s.plus(x.e.erwarteteMiete ? dezimal(x.e.erwarteteMiete) : 0), dezimal(0));
  const auswahlSoll = auswahl.reduce((s, v) => s.plus(v.soll), dezimal(0));
  const auswahlIst = auswahl.reduce((s, v) => s.plus(v.ist), dezimal(0));

  // Seitenweise Ausgabe (100 je Seite), Sortierung per Spaltenklick auf dem Server über alle Seiten
  const seiteVertraege = seitenweise(auswahl, sp, [
    (v) => v.mieter.name,
    (v) => v.einheit.haus.bezeichnung,
    (v) => v.beginn,
    (v) => zahlWert(v.soll),
    (v) => zahlWert(v.ist),
    (v) => zahlWert(v.rueckstand),
    (v) => (v.status === "aktiv" ? zahlWert(v.monate) : null),
    (v) => tm.statusArten[v.status],
    (v) => notizSortwert(notizen, v.einheit.id),
  ]);
  const seiteLeer = seitenweise(leere, sp, [
    (x) => x.e.haus.bezeichnung,
    (x) => x.e.bezeichnung,
    (x) => zahlWert(x.e.flaeche),
    (x) => x.leerSeit,
    (x) => zahlWert(x.e.erwarteteMiete),
    (x) => notizSortwert(notizen, x.e.id) ?? x.e.notiz,
  ]);

  const schreiben = darf(kontext.rechte, "mieter", "schreiben");
  const link = (werte: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const alle = { status, haus: hausFilter, art, q: suche || undefined, hv, sort, notiz: notizFilter, ...werte };
    for (const [k, v] of Object.entries(alle)) if (v) p.set(k, v);
    return `/mieter?${p.toString()}`;
  };
  const tk = t.kennzahlen;
  // Bearbeiten-Modus (Grundregel 3)
  const rb = bearbeitenRechte(kontext);
  const [qMv, qMieter, qEinheit] = await Promise.all([
    ladeWertquellen(kontext, "Mietverhaeltnis", seiteVertraege.zeilen.map((v) => v.id)),
    ladeWertquellen(kontext, "Mieter", seiteVertraege.zeilen.map((v) => v.mieter.id)),
    ladeWertquellen(kontext, "Einheit", seiteLeer.zeilen.map((x) => x.e.id)),
  ]);
  // Entwicklung des Rückstands zum Vormonat (nur heute; in der Stichtags-Ansicht zeigt die Seite Rückstände die Listenwerte)
  const entwicklungen = kontext.standZum
    ? new Map()
    : await ladeEntwicklungen(
        kontext,
        seiteVertraege.zeilen.map((v) => ({ id: v.id, einheitId: v.einheit.id, beginn: v.beginn!, istMiete: v.ist, sollMiete: v.soll, rueckstand: v.rueckstand, rueckstandStichtag: v.rueckstandStichtag })),
      );
  const mb = (id: string) => ({ tabelle: "Mietverhaeltnis" as const, id, darf: rb.mieter, quellen: qMv, t, f });
  // Mietänderungen laut Mieterlisten für die Zeilen dieser Seite: laufende Minderung, „Mietrückgang prüfen“
  const aenderungen = await ladeMietaenderungen(
    kontext,
    seiteVertraege.zeilen.filter((v) => v.beginn).map((v) => ({ id: v.id, einheitId: v.einheit.id, beginn: v.beginn!, ende: v.ende, indexmiete: v.indexmiete })),
  );
  const eb = (id: string) => ({ tabelle: "Einheit" as const, id, darf: rb.haeuser, quellen: qEinheit, t, f });

  // Excel-Export (Layout „Klassisch“): alle Zeilen der Ansicht (nicht nur diese Seite), je Haus, mit leeren Einheiten
  const mitLeeren = status === "aktiv" || status === "alle" || status === "leerstand";
  const exportModell = () =>
    exportMieterliste(
    {
      vertraege: (status === "leerstand" ? [] : auswahl).flatMap((v) =>
        v.beginn
          ? [{ hausId: v.einheit.hausId, haus: v.einheit.haus.bezeichnung, einheit: v.einheit.bezeichnung, art: v.einheit.art, flaeche: dezimal(v.einheit.flaeche), mieter: v.mieter.name, beginn: v.beginn, ende: v.ende, soll: v.soll, rueckstand: v.rueckstand, rueckstandStichtag: v.rueckstandStichtag, kaution: v.kaution, indexmiete: v.indexmiete, status: v.status }]
          : [],
      ),
      leere: mitLeeren ? leere.map(({ e, leerSeit }) => ({ hausId: e.hausId, haus: e.haus.bezeichnung, einheit: e.bezeichnung, art: e.art, flaeche: dezimal(e.flaeche), erwarteteMiete: e.erwarteteMiete === null ? null : dezimal(e.erwarteteMiete), leerSeit })) : [],
      stichtag,
      filter: [
        status !== "aktiv" ? (status === "leerstand" ? tm.leerstand : tm.filter[status]) : "",
        hausFilter ? (haeuser.find((h) => h.id === hausFilter)?.bezeichnung ?? "") : "",
        art ? t.nutzungsarten[art] : "",
        hv ? (hv === "ohne" ? t.hausverwaltungen.ohne : (verwaltungen.find((x) => x.id === hv)?.name ?? "")) : "",
        suche ? `„${suche}“` : "",
        notizFilter === "mit" ? t.notizSpalte.filterMit : notizFilter === "ohne" ? t.notizSpalte.filterOhne : "",
      ].filter(Boolean),
    },
    exportKopf(kontext),
    t,
    f,
  );

  return (
    <div className="space-y-6">
      <ExportDaten modell={exportModell} />
      <Seitenkopf
        titel={tm.titel}
        beschreibung={t.seiten.mieter}
        aktionen={schreiben && <KnopfLink href="/mieter/neu" art="primaer">{tm.neuesMietverhaeltnis}</KnopfLink>}
      />

      <StandVergleich
        ansicht={staendeAnsicht}
        t={t}
        f={f}
        pfad="/mieter"
        erhalten={{ status, haus: hausFilter, art, q: suche || undefined, hv, sort, notiz: notizFilter }}
        nurAenderungen={sp.nur === "1"}
        offen={!!(sp.stand || sp.vergleich || sp.nur)}
      />

      <Kacheln>
        <Kachel titel={tk.sollMieteMonat} wert={f.betrag(summeSoll)} unter={`${tk.sollMieteJahr}: ${f.jahresmiete(summeSoll)}`} />
        <Kachel
          titel={tk.istMieteMonat}
          wert={f.betrag(summeIst)}
          unter={`${tk.istMieteJahr}: ${f.jahresmiete(summeIst)} · ${tm.differenz}: ${f.betrag(summeIst.minus(summeSoll))}`}
          ton={summeIst.lessThan(summeSoll) ? "warnung" : undefined}
        />
        <Kachel titel={tk.rueckstand} wert={f.betrag(summeRueckstand)} ton={summeRueckstand.greaterThan(0) ? "schlecht" : undefined} unter={fuelle(tm.anzahl, { anzahl: aktive.length })} />
        <Kachel
          titel={tm.leerstand}
          wert={`${alleLeeren.length} ${tk.einheiten}`}
          unter={
            <>
              {`${tk.erwartetLeer}: ${f.betrag(summeLeerAlle)} / ${f.jahresmiete(summeLeerAlle)}`}
              <div className="mt-2">
                <LeerstandKreis nachArt={leerNachArt} t={t} f={f} groesse={64} legende />
              </div>
            </>
          }
          ton={alleLeeren.length > 0 ? "warnung" : undefined}
        />
      </Kacheln>

      {status === "rueckstand" && (
        <p className="text-sm">
          <Link href="/rueckstaende" className="font-medium text-teal-700 hover:underline">
            → {tm.zurRueckstandsliste}
          </Link>
        </p>
      )}
      {schreiben && kontext.rechte.hausverwaltungsdetails && status === "rueckstand" && summeRueckstand.greaterThan(0) && (
        <p className="text-sm">
          <Link href="/mailversand/neu?anlass=RUECKSTAND" className="font-medium text-teal-700 hover:underline">
            ✉ {t.fristen.anfrageHvAlle}
          </Link>
          <span className="ml-2 text-xs text-slate-500">{t.fristen.anfrageHvHinweis}</span>
        </p>
      )}

      <div>
        <Reiter
          eintraege={FILTER.map((x) => ({
            href: link({ status: x }),
            text: x === "leerstand" ? `${tm.leerstand} (${leere.length})` : tm.filter[x],
            aktiv: status === x,
          }))}
        />
        <Reiter
          eintraege={[
            { href: link({ art: undefined }), text: t.nutzung.alle, aktiv: !art },
            ...NUTZUNGSARTEN.map((a) => ({
              href: link({ art: a }),
              text: (
                <span className="inline-flex items-center gap-1.5">
                  <NutzungsartPunkt art={a} />
                  {t.nutzungsarten[a]}
                </span>
              ),
              aktiv: art === a,
            })),
          ]}
        />
        <form className="mb-4 flex flex-wrap items-end gap-2 text-sm" action="/mieter">
          <input type="hidden" name="status" value={status} />
          {art && <input type="hidden" name="art" value={art} />}
          <select name="haus" defaultValue={hausFilter ?? ""} className="max-w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5">
            <option value="">{tm.alleHaeuser}</option>
            {haeuser.map((h) => (
              <option key={h.id} value={h.id}>
                {h.bezeichnung}
              </option>
            ))}
          </select>
          {verwaltungen.length > 0 && (
            <>
              <select name="hv" defaultValue={hv ?? ""} aria-label={t.hausverwaltungen.filter} className="max-w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5">
                <option value="">{t.hausverwaltungen.alle}</option>
                {verwaltungen.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
                <option value="ohne">{t.hausverwaltungen.ohne}</option>
              </select>
              <select name="sort" defaultValue={sort ?? ""} aria-label={t.hausverwaltungen.sortierung} className="max-w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5">
                <option value="">{t.hausverwaltungen.sortStandardMieter}</option>
                <option value="hv">{t.hausverwaltungen.sortHv}</option>
              </select>
            </>
          )}
          <select name="notiz" defaultValue={notizFilter ?? ""} aria-label={t.notizSpalte.filter} className="max-w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5">
            <option value="">{t.notizSpalte.filterAlle}</option>
            <option value="mit">{t.notizSpalte.filterMit}</option>
            <option value="ohne">{t.notizSpalte.filterOhne}</option>
          </select>
          {status !== "leerstand" && (
            <input name="q" defaultValue={suche} placeholder={tm.suche} className="max-w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5" />
          )}
          <button className={knopfKlasse("sekundaer")}>{tm.filtern}</button>
        </form>

        <div className="rounded-xl border border-slate-200 bg-white">
          {status === "leerstand" ? (
            leere.length === 0 ? (
              <div className="px-5">
                <Leer>{tm.keineLeerstaende}</Leer>
              </div>
            ) : (
              <>
              <Tabelle seite={seiteLeer}>
                <thead>
                  <tr>
                    <th>{tm.haus}</th>
                    <th>{tm.einheit}</th>
                    <th className={rechts}>{t.einheiten.flaeche}</th>
                    <th>{tm.leerSeit}</th>
                    <th className={rechts}>{tk.erwartetLeer} ({t.allgemein.monat} / {t.allgemein.jahr})</th>
                    <th>{t.notizSpalte.titel}</th>
                    {schreiben && <th />}
                  </tr>
                </thead>
                <tbody>
                  {seiteLeer.zeilen.map(({ e, leerSeit }) => (
                    <tr key={e.id}>
                      <td>
                        <Link href={`/haeuser/${e.haus.id}`} className="hover:underline">
                          {e.haus.bezeichnung}
                        </Link>
                        {hvJeHaus.get(e.hausId) && <div className="text-xs text-slate-500">{t.hausverwaltungen.kurz}: {hvJeHaus.get(e.hausId)!.name}</div>}
                      </td>
                      <td>
                        {e.bezeichnung} <span className="text-xs text-slate-500">{e.lage}</span>
                        <div className="mt-0.5">
                          <NutzungsartMarke art={e.art} t={t} />
                        </div>
                      </td>
                      <td className={rechts}>
                        <Bearbeitbar {...eb(e.id)} feld="flaeche" wert={e.flaeche} anzeige={`${f.zahl(e.flaeche, 1)} m²`} rechts />
                        {!inFlaeche(e.art) && <div className="text-xs text-slate-500">1 {t.nutzung.stueck}</div>}
                      </td>
                      <td>{f.datum(leerSeit)}</td>
                      <td className={rechts}>
                        <Bearbeitbar
                          {...eb(e.id)}
                          feld="erwarteteMiete"
                          wert={e.erwarteteMiete}
                          rechts
                          anzeige={e.erwarteteMiete ? <MieteZelle monat={f.betrag(e.erwarteteMiete)} jahr={f.jahresmiete(e.erwarteteMiete)} /> : "–"}
                        />
                      </td>
                      <td>
                        <NotizSpalteZelle einheitId={e.id} notizen={notizen} stammNotiz={e.notiz} schreiben={notizSchreiben} t={t} f={f} />
                      </td>
                      {schreiben && (
                        <td className="text-right">
                          <Link href={`/mieter/neu?einheit=${e.id}`} className="text-xs text-slate-600 hover:underline">
                            {tm.neuesMietverhaeltnis}
                          </Link>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={4}>{t.allgemein.summe}</td>
                    <td className={rechts}>
                      <MieteZelle monat={f.betrag(summeLeer)} jahr={f.jahresmiete(summeLeer)} />
                    </td>
                    <td colSpan={schreiben ? 2 : 1} />
                  </tr>
                </tfoot>
              </Tabelle>
              <Seitennavigation seite={seiteLeer} pfad="/mieter" sp={sp} t={t} f={f} />
              </>
            )
          ) : auswahl.length === 0 ? (
            <div className="px-5">
              <Leer>{t.allgemein.keineDaten}</Leer>
            </div>
          ) : (
            <>
            <Tabelle seite={seiteVertraege}>
              <thead>
                <tr>
                  <th>{tm.mieter}</th>
                  <th>
                    {tm.haus} / {tm.einheit}
                  </th>
                  <th>{tm.beginn}</th>
                  <th className={rechts}>
                    {tk.sollMiete} ({t.allgemein.monat} / {t.allgemein.jahr})
                  </th>
                  <th className={rechts}>
                    {tk.istMiete} ({t.allgemein.monat} / {t.allgemein.jahr})
                  </th>
                  <th className={rechts}>{tm.rueckstand}</th>
                  <th className={rechts}>{tm.monateSeitErhoehung}</th>
                  <th>{tm.status}</th>
                  <th>{t.notizSpalte.titel}</th>
                </tr>
              </thead>
              <tbody>
                {seiteVertraege.zeilen.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50">
                    <td>
                      <Bearbeitbar
                        tabelle="Mieter"
                        id={v.mieter.id}
                        feld="name"
                        wert={v.mieter.name}
                        darf={rb.mieterDetails}
                        quellen={qMieter}
                        t={t}
                        f={f}
                        anzeige={
                          <Link href={`/mieter/vertraege/${v.id}`} className="font-medium hover:underline">
                            {v.mieter.name}
                          </Link>
                        }
                      />
                      {v.notiz && <div className="max-w-xs truncate text-xs text-slate-500">{v.notiz}</div>}
                    </td>
                    <td>
                      {v.einheit.haus.bezeichnung}
                      {hvJeHaus.get(v.einheit.hausId) && <div className="text-xs text-slate-500">{t.hausverwaltungen.kurz}: {hvJeHaus.get(v.einheit.hausId)!.name}</div>}
                      <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                        {v.einheit.bezeichnung} <NutzungsartMarke art={v.einheit.art} t={t} />
                      </div>
                    </td>
                    <td className="tabular-nums">
                      <Bearbeitbar {...mb(v.id)} feld="beginn" wert={v.beginn} />
                      <div className="text-xs text-slate-500">
                        <Bearbeitbar {...mb(v.id)} feld="ende" wert={v.ende} anzeige={v.ende ? `– ${f.datum(v.ende)}` : ""} />
                      </div>
                    </td>
                    <td className={rechts}>
                      <Bearbeitbar {...mb(v.id)} feld="sollMiete" wert={v.soll} rechts anzeige={<MieteZelle monat={f.betrag(v.soll)} jahr={f.jahresmiete(v.soll)} />} />
                      {v.status === "aktiv" && <MietaenderungHinweis liste={aenderungen.get(v.id)} stichtag={stichtag} t={t} f={f} />}
                    </td>
                    <td className={`${rechts} ${v.ist.lessThan(v.soll) ? "text-red-700" : ""}`}>
                      <Bearbeitbar {...mb(v.id)} feld="istMiete" wert={v.ist} rechts anzeige={<MieteZelle monat={f.betrag(v.ist)} jahr={f.jahresmiete(v.ist)} />} />
                    </td>
                    <td className={`${rechts} ${v.rueckstand.greaterThan(0) ? "font-medium text-red-700" : "text-slate-500"}`}>
                      {f.betrag(v.rueckstand)}
                      {(() => {
                        const e = entwicklungen.get(v.id);
                        if (!e || e.entwicklung === "keiner") return null;
                        const grund = e.vergleich.betrag === null ? vergleichGrundText(e, v.beginn!, t, f) : "";
                        return (
                          <div className="mt-0.5 font-normal" data-teil>
                            <Link href={`/rueckstaende?q=${encodeURIComponent(v.mieter.name)}`} title={entwicklungTooltip(e, grund, t, f)}>
                              <EntwicklungMarke entwicklung={e.entwicklung} titel={entwicklungTooltip(e, grund, t, f)} t={t} kurz />
                              {e.veraenderung && !e.veraenderung.isZero() && (
                                <span className="ml-1 text-xs text-slate-600">{`${e.veraenderung.greaterThan(0) ? "+" : ""}${f.betrag(e.veraenderung)}`}</span>
                              )}
                            </Link>
                          </div>
                        );
                      })()}
                    </td>
                    <td className={rechts} title={v.letzteMieterhoehung ? f.datum(v.letzteMieterhoehung) : undefined}>
                      {v.status === "aktiv" ? v.monate : "–"}
                      {(() => {
                        const w = v.status === "aktiv" && v.beginn ? wirksameLetzteErhoehung(v.letzteMieterhoehung, v.beginn, aenderungen.get(v.id) ?? []) : null;
                        return w?.ignoriert ? (
                          <div className="text-xs font-normal text-amber-800" title={fuelle(t.mietaenderungen.fristIgnoriert, { datum: f.datum(w.ignoriert) })} data-frist-ignoriert>
                            ⚠ {monateSeitErhoehung({ beginn: v.beginn!, letzteMieterhoehung: w.datum }, stichtag)}
                          </div>
                        ) : null;
                      })()}
                    </td>
                    <td>
                      <Marke ton={v.status === "aktiv" ? "gut" : "neutral"}>{tm.statusArten[v.status]}</Marke>
                    </td>
                    <td>
                      <NotizSpalteZelle einheitId={v.einheit.id} notizen={notizen} schreiben={notizSchreiben} t={t} f={f} />
                    </td>
                  </tr>
                ))}
              </tbody>
              {auswahl.length > 1 && (
                <tfoot>
                  <tr>
                    <td colSpan={3}>
                      {tm.summe} ({auswahl.length})
                    </td>
                    <td className={rechts}>
                      <MieteZelle monat={f.betrag(auswahlSoll)} jahr={f.jahresmiete(auswahlSoll)} />
                    </td>
                    <td className={rechts}>
                      <MieteZelle monat={f.betrag(auswahlIst)} jahr={f.jahresmiete(auswahlIst)} />
                    </td>
                    <td className={rechts}>{f.betrag(auswahl.reduce((s, v) => s.plus(v.rueckstand), dezimal(0)))}</td>
                    <td colSpan={3} />
                  </tr>
                </tfoot>
              )}
            </Tabelle>
            <Seitennavigation seite={seiteVertraege} pfad="/mieter" sp={sp} t={t} f={f} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
