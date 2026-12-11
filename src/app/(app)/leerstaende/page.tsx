import Link from "next/link";
import type { ReactNode } from "react";
import { AuswahlFilter, FilterZeile } from "@/components/auswahl-filter";
import { Begriff, Glossar, MitHerleitung, Unbekannt } from "@/components/herleitung";
import { NutzungsartMarke } from "@/components/nutzungsart";
import { Kachel, Kacheln, Karte, Leer, Marke, MieteZelle, Reiter, Seitenkopf, Tabelle, rechts } from "@/components/ui";
import { fuelle, texte, type Texte } from "@/i18n";
import { ansichtStichtag, pruefeZugriff } from "@/lib/auth/kontext";
import { herleitungenBeimAufklappen } from "@/lib/herleitung-anfrage";
import { darf } from "@/lib/auth/rechte";
import { type IsoDatum } from "@/lib/datum";
import { ladeLeerstandDaten } from "@/lib/daten/leerstand";
import { auswahlOptionen, einParam, filterHref } from "@/lib/filter";
import { formatierer, type Formatierer } from "@/lib/format";
import { dezimal, type Decimal } from "@/lib/geld";
import { leerSeit } from "@/lib/hausverwaltung";
import { aktuelleLeerstaende, ehemaligeLeerstaende, entgangeneMiete, leerstandStand, LEERSTAND_STATUS, summeImZeitraum, type HausDurchschnitt, type LeerstandStatus, type Vormiete } from "@/lib/leerstand";
import { Formular } from "@/components/formular";
import { ExportDaten } from "@/components/export-daten";
import { exportKopf } from "@/lib/export/seiten/kopf";
import { exportEhemaligeLeerstaende, exportLeerstaende } from "@/lib/export/seiten/vermietungslisten";
import { Auswahl, Feld } from "@/components/ui";
import { leerstandsmeldungErfassen } from "./aktionen";
import { bearbeitenRechte } from "@/lib/daten/bearbeiten";
import { inFlaeche, NUTZUNGSARTEN, nutzungsartAus } from "@/lib/nutzungsart";
import { darfEinheitNotiz, notizFilterAus, notizSortwert, NotizSpalteZelle, passtNotizFilter } from "@/components/notiz-spalte";
import { ladeEinheitNotizen } from "@/lib/daten/notizen";
import { Seitennavigation } from "@/components/seitennavigation";
import { seitenweise, zahlWert } from "@/lib/seiten";

const PFAD = "/leerstaende";

/** Wert je m² mit Herleitung. */
function JeM2({ wert, miete, flaeche, t, f }: { wert: Decimal | null; miete: Decimal | null; flaeche: Decimal | null; t: Texte; f: Formatierer }) {
  const tl = t.leerstaende;
  if (!wert) return null;
  return (
    <div className="text-xs text-slate-500">
      <MitHerleitung
        wert={fuelle(tl.jeM2, { wert: f.betrag(wert) })}
        herleitung={{ berechnung: tl.formelJeM2, werte: [[t.allgemein.monat, f.betrag(miete)], [tl.nutzung, f.flaeche(flaeche)]] }}
        t={t}
        ausrichtung="rechts"
      />
    </div>
  );
}

function Prozent({ wert, formel, f, t, text }: { wert: Decimal | null; formel: string; f: Formatierer; t: Texte; text: string }) {
  if (!wert) return null;
  const ton = wert.isNegative() ? "text-red-700" : "text-emerald-700";
  return (
    <div className={`text-xs ${ton}`}>
      <MitHerleitung wert={`${wert.isNegative() ? "" : "+"}${f.prozent(wert, 1)} ${text}`} herleitung={{ berechnung: formel }} t={t} ausrichtung="rechts" />
    </div>
  );
}

function VormieteZelle({ v, mieterSichtbar, t, f }: { v: Vormiete | null; mieterSichtbar: boolean; t: Texte; f: Formatierer }) {
  const tl = t.leerstaende;
  if (!v || !v.sollMiete) return <Unbekannt t={t} grund={tl.keineVormiete} />;
  const quelle =
    v.mieteQuelle === "mietvertrag"
      ? fuelle(tl.quelleVertrag, { mieter: mieterSichtbar && v.mieter ? v.mieter : "–", von: f.datum(v.beginn), bis: f.datum(v.ende) })
      : v.flaecheQuelle.art === "mieterliste"
        ? fuelle(tl.quelleListe, { quelle: v.flaecheQuelle.quelle, datum: f.datum(v.flaecheQuelle.stichtag) })
        : "–";
  const flaecheText = v.flaecheQuelle.art === "mieterliste" ? fuelle(tl.flaecheListe, { quelle: v.flaecheQuelle.quelle, datum: f.datum(v.flaecheQuelle.stichtag) }) : tl.flaecheStammdaten;
  return (
    <div className="text-right">
      <MitHerleitung
        wert={<MieteZelle monat={f.betrag(v.sollMiete)} jahr={f.jahresmiete(v.sollMiete)} />}
        herleitung={{
          werte: [
            [t.nutzungsarten[v.art], f.flaeche(v.flaeche)],
            [tl.jeM2.replace("{wert}", "€"), f.betrag(v.mieteJeM2)],
          ],
          quelle: quelle,
          hinweis: flaecheText,
          stichtag: v.ende ? f.datum(v.ende) : undefined,
        }}
        t={t}
        ausrichtung="rechts"
      />
      <div className="text-xs text-slate-500">
        {t.nutzungsarten[v.art]} · {f.flaeche(v.flaeche)}
      </div>
      <JeM2 wert={v.mieteJeM2} miete={v.sollMiete} flaeche={v.flaeche} t={t} f={f} />
    </div>
  );
}

function HausZelle({ h, stichtag, t, f }: { h: HausDurchschnitt; stichtag: IsoDatum; t: Texte; f: Formatierer }) {
  const tl = t.leerstaende;
  if (!h.jeM2) return <Unbekannt t={t} grund={tl.keinDurchschnitt} />;
  return (
    <MitHerleitung
      wert={fuelle(tl.jeM2, { wert: f.betrag(h.jeM2) })}
      herleitung={{
        berechnung: tl.formelHaus,
        werte: [
          [t.kennzahlen.sollMiete, f.betrag(h.sollMonat)],
          [tl.nutzung, f.flaeche(h.flaeche)],
          [tl.einheit, fuelle(tl.einheitenAnzahl, { anzahl: h.einheiten, flaeche: f.flaeche(h.flaeche) })],
        ],
        stichtag: f.datum(stichtag),
        hinweis: h.ohneFlaeche ? fuelle(tl.ohneFlaeche, { anzahl: h.ohneFlaeche }) : undefined,
      }}
      t={t}
      ausrichtung="rechts"
    />
  );
}

export default async function LeerstaendeSeite({ searchParams }: PageProps<"/leerstaende">) {
  const sp = await searchParams;
  const kontext = await pruefeZugriff("haeuser");
  await herleitungenBeimAufklappen();
  const t = texte(kontext.mandant.sprache);
  const f = formatierer(kontext.mandant);
  const tl = t.leerstaende;
  const tx = t.export.seiten.leerstaendeExport;
  const stichtag = ansichtStichtag(kontext);
  const ansicht = sp.ansicht === "ehemalig" ? "ehemalig" : "aktuell";
  const statusWahl = einParam(sp.st);
  const st = statusWahl === "ohne" || (LEERSTAND_STATUS as readonly string[]).includes(statusWahl ?? "") ? statusWahl : undefined;
  const filter = { ansicht: ansicht === "ehemalig" ? "ehemalig" : undefined, g: einParam(sp.g), h: einParam(sp.h), art: nutzungsartAus(sp.art), notiz: notizFilterAus(sp.notiz), st };
  const daten = await ladeLeerstandDaten(kontext, { g: filter.g, h: filter.h, art: filter.art }, { stichtag });
  const mieterSichtbar = darf(kontext.rechte, "mieter", "lesen");
  const gesellschaften = [...new Map(daten.haeuser.map((h) => [h.gesellschaftId, { id: h.gesellschaftId, name: h.gesellschaft }])).values()].sort((a, b) => a.name.localeCompare(b.name));
  const haeuserAuswahl = daten.haeuser.filter((h) => !filter.g || h.gesellschaftId === filter.g);
  const zuEinheit = new Map(daten.einheiten.map((e) => [e.id, e]));
  const investSumme = (id: string) => (daten.investitionen.get(id) ?? []).reduce((s, i) => s.plus(i.betrag), dezimal(0));

  // Notizen je Einheit (Spalte „Notizen“, Filter mit/ohne Notiz); der Filter wirkt auf beide Reiter
  const notizen = await ladeEinheitNotizen(kontext, daten.einheiten.map((e) => e.id));
  const notizSchreiben = darfEinheitNotiz(kontext);
  const passt = (id: string) => passtNotizFilter(filter.notiz, notizen, id);
  // Leer seit, Status und Freigabe je aktuellem Leerstand (aus Mietverträgen, Mieterlisten und Meldungen)
  const meldungenVon = new Map(daten.einheiten.map((e) => [e.id, e.meldungen]));
  const lage = (e: (typeof daten.einheiten)[number] | ReturnType<typeof aktuelleLeerstaende>[number]["einheit"]) => {
    const seit = leerSeit(
      e.mietverhaeltnisse.map((m) => m.ende),
      e.staende.map((z) => ({ stichtag: z.stichtag, leer: z.leer })),
      stichtag,
    );
    const stand = leerstandStand(meldungenVon.get(e.id) ?? [], seit?.datum ?? null, stichtag);
    return {
      seit,
      stand,
      entgangenLeer: entgangeneMiete(e.erwarteteMiete, stand.tageLeer),
      entgangenFrei: stand.freigegebenSeit ? entgangeneMiete(e.erwarteteMiete, stand.tageFreigegeben) : null,
    };
  };
  const passtStatus = (status: LeerstandStatus | null) => !filter.st || (filter.st === "ohne" ? status === null : status === filter.st);
  const aktuell = aktuelleLeerstaende(daten.einheiten, stichtag)
    .map((x) => ({ ...x, lage: lage(x.einheit) }))
    .filter((x) => passt(x.einheit.id) && passtStatus(x.lage.stand.meldung?.status ?? null));
  const darfMelden = bearbeitenRechte(kontext).haeuser;
  const ehemalig = daten.einheiten.flatMap((e) => ehemaligeLeerstaende(e, stichtag)).filter((x) => passt(x.einheit.id)).sort((a, b) => (a.bis < b.bis ? 1 : -1));
  const notizZelle = (id: string) => (
    <td data-sortwert={notizSortwert(notizen, id) ?? ""}>
      <NotizSpalteZelle einheitId={id} notizen={notizen} schreiben={notizSchreiben} t={t} f={f} />
    </td>
  );

  const einheitZelle = (id: string) => {
    const e = zuEinheit.get(id)!;
    return (
      <td>
        <Link href={`/haeuser/${e.hausId}#einheiten`} className="font-medium hover:underline">
          {e.bezeichnung}
        </Link>
        {e.lage && <span className="text-xs text-slate-500"> {e.lage}</span>}
        <div className="text-xs text-slate-500">{e.haus}</div>
      </td>
    );
  };
  const investZelle = (id: string, inhalt?: ReactNode, anzahl?: number) => {
    const liste = daten.investitionen.get(id) ?? [];
    const n = anzahl ?? liste.length;
    if (n === 0) return <td className={`${rechts} text-slate-500`}>–</td>;
    return (
      <td className={rechts}>
        {inhalt ?? (
          <Link href={`/investitionen?ansicht=einheit${filter.h ? `&h=${filter.h}` : ""}#e-${id}`} className="hover:underline">
            {f.betragGanz(investSumme(id))}
          </Link>
        )}
        <div className="text-xs text-slate-500">{n} ×</div>
      </td>
    );
  };

  // Kacheln
  const leerFlaeche = aktuell.filter((x) => inFlaeche(x.einheit.art)).reduce((s, x) => s.plus(x.einheit.flaeche), dezimal(0));
  const mitSoll = aktuell.filter((x) => x.soll);
  const sollSumme = mitSoll.reduce((s, x) => s.plus(x.soll!), dezimal(0));
  const mitVor = aktuell.filter((x) => x.vormiete?.sollMiete);
  const vorSumme = mitVor.reduce((s, x) => s.plus(x.vormiete!.sollMiete!), dezimal(0));
  const dauerSumme = ehemalig.reduce((s, x) => s + x.monate, 0);
  // Ehemalige Leerstände seitenweise (100 je Seite); Kacheln, Reiter-Zahl und Export rechnen über alle.
  // Sortierung per Spaltenklick auf dem Server über alle Seiten (Sortwerte wie in den Zellen).
  const imLeerstand = (x: (typeof ehemalig)[number]) => summeImZeitraum(daten.investitionen.get(x.einheit.id) ?? [], x.von, x.bis);
  const seiteEhemalig = seitenweise(ehemalig, sp, [
    (x) => [x.einheit.bezeichnung, zuEinheit.get(x.einheit.id)?.lage ?? "", zuEinheit.get(x.einheit.id)?.haus ?? ""].join(" "),
    (x) => t.einheitArten[x.einheit.art],
    (x) => x.bis,
    (x) => String(x.monate),
    (x) => zahlWert(x.vormiete?.sollMiete),
    (x) => zahlWert(x.nachmiete.miete),
    (x) => (imLeerstand(x).anzahl === 0 ? null : zahlWert(imLeerstand(x).summe)),
    (x) => notizSortwert(notizen, x.einheit.id),
  ]);
  const mitEntgangen = aktuell.filter((x) => x.lage.entgangenLeer);
  const entgangenSumme = mitEntgangen.reduce((s, x) => s.plus(x.lage.entgangenLeer!), dezimal(0));
  const freigegeben = aktuell.filter((x) => x.lage.stand.freigegebenSeit).length;
  // Excel-Export: beide Reiter (Untermenü), Filter wie oben gewählt
  const exportFilter = [
    filter.g ? (gesellschaften.find((g) => g.id === filter.g)?.name ?? "") : "",
    filter.h ? (haeuserAuswahl.find((h) => h.id === filter.h)?.bezeichnung ?? "") : "",
    filter.art ? t.nutzungsarten[filter.art] : "",
    filter.st ? (filter.st === "ohne" ? tl.statusOhne : tl.statusArten[filter.st as LeerstandStatus]) : "",
    filter.notiz ? (filter.notiz === "mit" ? t.notizSpalte.filterMit : t.notizSpalte.filterOhne) : "",
  ];
  const vormieteQuelle = (v: Vormiete | null) =>
    !v?.sollMiete
      ? ""
      : `${tl.vormiete}: ${
          v.mieteQuelle === "mietvertrag"
            ? fuelle(tl.quelleVertrag, { mieter: mieterSichtbar && v.mieter ? v.mieter : "–", von: f.datum(v.beginn), bis: f.datum(v.ende) })
            : v.flaecheQuelle.art === "mieterliste"
              ? fuelle(tl.quelleListe, { quelle: v.flaecheQuelle.quelle, datum: f.datum(v.flaecheQuelle.stichtag) })
              : "–"
        }`;
  const exportAktuell = () =>
    exportLeerstaende(
    {
      stichtag,
      filter: exportFilter,
      zeilen: aktuell.map((x) => {
        const e = zuEinheit.get(x.einheit.id)!;
        const { seit, stand, entgangenLeer } = x.lage;
        return {
          einheit: e.lage ? `${e.bezeichnung} ${e.lage}` : e.bezeichnung,
          haus: e.haus,
          art: e.art,
          flaeche: e.flaeche,
          leerSeit: seit ? { datum: seit.datum, spaetestens: seit.art === "spaetestens" } : null,
          tageLeer: stand.tageLeer,
          status: stand.meldung ? tl.statusArten[stand.meldung.status] : null,
          freigegebenSeit: stand.freigegebenSeit?.datum ?? null,
          entgangen: entgangenLeer,
          soll: x.soll,
          sollJeM2: x.sollJeM2,
          vormiete: x.vormiete?.sollMiete ?? null,
          vormieteQuelle: vormieteQuelle(x.vormiete),
          gegenVormiete: x.gegenVormiete,
          hausJeM2: x.haus.jeM2,
          gegenHaus: x.gegenHaus,
          investitionen: (daten.investitionen.get(e.id) ?? []).length ? investSumme(e.id) : null,
        };
      }),
    },
    exportKopf(kontext),
    t,
    f,
  );
  const exportEhemalig = () =>
    exportEhemaligeLeerstaende(
    {
      filter: exportFilter,
      zeilen: ehemalig.map((x) => {
        const e = zuEinheit.get(x.einheit.id)!;
        const imLeer = summeImZeitraum(daten.investitionen.get(e.id) ?? [], x.von, x.bis);
        return {
          einheit: e.lage ? `${e.bezeichnung} ${e.lage}` : e.bezeichnung,
          haus: e.haus,
          art: e.art,
          flaeche: e.flaeche,
          von: x.von,
          vonSpaetestens: x.vonSpaetestens,
          bis: x.bis,
          monate: x.monate,
          quelle: x.quelle === "mietvertraege" ? tl.quelleLuecke : tl.quelleMieterliste,
          vormiete: x.vormiete?.sollMiete ?? null,
          neu: x.nachmiete.miete,
          neuArt: x.nachmiete.mieteArt === "anfangsmiete" ? tl.anfangsmiete : tl.heutigeSoll,
          veraenderung: x.veraenderung,
          imLeerstand: imLeer.anzahl ? imLeer.summe : null,
        };
      }),
    },
    exportKopf(kontext),
    t,
    f,
  );

  return (
    <div className="space-y-6">
      {aktuell.length > 0 && <ExportDaten modell={exportAktuell} name={tx.aktuell} />}
      {ehemalig.length > 0 && <ExportDaten modell={exportEhemalig} name={tx.ehemalig} />}
      <Seitenkopf titel={t.navigation.leerstaende} beschreibung={t.seiten.leerstaende} />
      <FilterZeile>
        {gesellschaften.length > 1 && <AuswahlFilter name="g" label={t.listen.gesellschaft} optionen={auswahlOptionen(PFAD, filter, "g", t.listen.alleGesellschaften, gesellschaften, ["h"])} />}
        {haeuserAuswahl.length > 1 && (
          <AuswahlFilter name="h" label={t.listen.haus} optionen={auswahlOptionen(PFAD, filter, "h", t.listen.alleHaeuser, haeuserAuswahl.map((h) => ({ id: h.id, name: h.bezeichnung })))} />
        )}
        <AuswahlFilter
          name="art"
          label={t.nutzung.nutzungsart}
          optionen={auswahlOptionen(PFAD, filter, "art", t.nutzung.alle, NUTZUNGSARTEN.map((a) => ({ id: a, name: t.nutzungsarten[a] })))}
        />
        <AuswahlFilter
          name="st"
          label={tl.statusFilter}
          optionen={auswahlOptionen(PFAD, filter, "st", tl.statusAlle, [
            ...LEERSTAND_STATUS.map((x) => ({ id: x, name: tl.statusArten[x] })),
            { id: "ohne", name: tl.statusOhne },
          ])}
        />
        <AuswahlFilter
          name="notiz"
          label={t.notizSpalte.filter}
          optionen={auswahlOptionen(PFAD, filter, "notiz", t.notizSpalte.filterAlle, [
            { id: "mit", name: t.notizSpalte.filterMit },
            { id: "ohne", name: t.notizSpalte.filterOhne },
          ])}
        />
      </FilterZeile>
      <Reiter
        eintraege={[
          { href: filterHref(PFAD, filter, "ansicht", undefined), text: `${tl.reiterAktuell} (${aktuell.length})`, aktiv: ansicht === "aktuell" },
          { href: filterHref(PFAD, filter, "ansicht", "ehemalig"), text: `${tl.reiterEhemalig} (${ehemalig.length})`, aktiv: ansicht === "ehemalig" },
        ]}
      />

      {ansicht === "aktuell" ? (
        <>
          <Kacheln>
            <Kachel titel={tl.kacheln.anzahl} wert={aktuell.length} />
            <Kachel titel={tl.kacheln.flaeche} wert={f.flaeche(leerFlaeche)} />
            <Kachel
              titel={tl.kacheln.soll}
              wert={<MieteZelle monat={f.betrag(sollSumme)} jahr={f.jahresmiete(sollSumme)} />}
              unter={mitSoll.length < aktuell.length ? fuelle(tl.sollUnvollstaendig, { anzahl: aktuell.length - mitSoll.length }) : undefined}
              ton={mitSoll.length < aktuell.length ? "warnung" : undefined}
            />
            <Kachel
              titel={<Begriff k="Vormiete" t={t}>{tl.kacheln.vormiete}</Begriff>}
              wert={<MieteZelle monat={f.betrag(vorSumme)} jahr={f.jahresmiete(vorSumme)} />}
              unter={mitVor.length < aktuell.length ? fuelle(tl.vormieteUnvollstaendig, { anzahl: aktuell.length - mitVor.length }) : undefined}
              ton={mitVor.length < aktuell.length ? "warnung" : undefined}
            />
            <Kachel
              titel={<Begriff k="EntgangeneMiete" t={t}>{tl.kacheln2.entgangen}</Begriff>}
              wert={<MitHerleitung wert={f.betragGanz(entgangenSumme)} herleitung={{ berechnung: tl.formelEntgangen, stichtag: f.datum(stichtag) }} t={t} />}
              unter={mitEntgangen.length < aktuell.length ? fuelle(tl.entgangenUnvollstaendig, { anzahl: aktuell.length - mitEntgangen.length }) : undefined}
              ton={mitEntgangen.length < aktuell.length ? "warnung" : undefined}
            />
            <Kachel titel={<Begriff k="Freigabe" t={t}>{tl.kacheln2.freigegeben}</Begriff>} wert={freigegeben} />
          </Kacheln>
          <Karte>
            {aktuell.length === 0 ? (
              <Leer>{tl.keineAktuell}</Leer>
            ) : (
              <Tabelle>
                <thead>
                  <tr>
                    <th>{tl.einheit}</th>
                    <th>{tl.nutzung}</th>
                    <th>{tl.leerSeit}</th>
                    <th>{tl.status}</th>
                    <th>
                      <Begriff k="Freigabe" t={t}>{tl.freigegebenSeit}</Begriff>
                    </th>
                    <th className={rechts}>
                      <Begriff k="EntgangeneMiete" t={t}>{tl.entgangen}</Begriff>
                    </th>
                    <th className={rechts}>
                      <Begriff k="Vormiete" t={t}>{tl.vormiete}</Begriff>
                    </th>
                    <th className={rechts}>{tl.soll}</th>
                    <th className={rechts}>
                      <Begriff k="Hausdurchschnitt" t={t}>{tl.hausDurchschnitt}</Begriff>
                    </th>
                    <th className={rechts}>{tl.investitionen}</th>
                    <th>{t.notizSpalte.titel}</th>
                  </tr>
                </thead>
                <tbody>
                  {aktuell.map((x) => {
                    const e = x.einheit;
                    const { seit, stand, entgangenLeer, entgangenFrei } = x.lage;
                    const m = stand.meldung;
                    return (
                      <tr key={e.id}>
                        {einheitZelle(e.id)}
                        <td>
                          <NutzungsartMarke art={e.art} t={t} />
                          <div className="text-xs text-slate-500 tabular-nums">{f.flaeche(e.flaeche)}</div>
                        </td>
                        <td data-sortwert={seit?.datum ?? ""}>
                          {seit ? (
                            <>
                              {seit.art === "spaetestens" && <span className="text-xs text-slate-500">{tl.spaetestens} </span>}
                              {f.datum(seit.datum)}
                              <div className="text-xs text-slate-500">
                                {fuelle(seit.art === "spaetestens" ? tl.tageLeerMindestens : tl.tageLeer, { anzahl: f.zahl(stand.tageLeer ?? 0, 0) })}
                              </div>
                            </>
                          ) : (
                            <Unbekannt t={t} />
                          )}
                        </td>
                        <td data-sortwert={m ? String(LEERSTAND_STATUS.indexOf(m.status)) : ""}>
                          {m ? (
                            <MitHerleitung
                              wert={<Marke ton={m.status === "MIETVERTRAG_UNTERSCHRIEBEN" ? "gut" : m.status === "IN_RENOVIERUNG" ? "warnung" : "neutral"}>{tl.statusArten[m.status]}</Marke>}
                              herleitung={{ quelle: m.quelle, stichtag: f.datum(m.gemeldetAm) }}
                              t={t}
                            />
                          ) : (
                            <span className="text-xs text-slate-500 italic">{tl.ohneStatus}</span>
                          )}
                          {m?.einzugAb && <div className="text-xs text-slate-500">{fuelle(tl.einzugAb, { datum: f.datum(m.einzugAb) })}</div>}
                          {darfMelden && <StatusMelden einheitId={e.id} stichtag={stichtag} aktuell={m?.status ?? null} t={t} />}
                        </td>
                        <td data-sortwert={stand.freigegebenSeit?.datum ?? ""}>
                          {stand.freigegebenSeit ? (
                            <>
                              <MitHerleitung wert={f.datum(stand.freigegebenSeit.datum)} herleitung={{ quelle: stand.freigegebenSeit.quelle }} t={t} />
                              <div className="text-xs text-slate-500">{fuelle(tl.tageFreigegeben, { anzahl: f.zahl(stand.tageFreigegeben ?? 0, 0) })}</div>
                            </>
                          ) : stand.freigabeGeplant ? (
                            <span className="text-xs text-slate-500">{fuelle(tl.freigabeGeplant, { datum: f.datum(stand.freigabeGeplant.datum) })}</span>
                          ) : m ? (
                            <span className="text-xs text-slate-500">{tl.nichtFreigegeben}</span>
                          ) : (
                            <Unbekannt t={t} />
                          )}
                        </td>
                        <td className={rechts} data-sortwert={entgangenLeer?.toFixed(2) ?? ""}>
                          {entgangenLeer ? (
                            <>
                              <MitHerleitung
                                wert={f.betragGanz(entgangenLeer)}
                                herleitung={{
                                  berechnung: tl.formelEntgangen,
                                  werte: [
                                    [tl.soll, f.betrag(e.erwarteteMiete)],
                                    [tl.leerSeit, `${f.datum(seit?.datum)} (${fuelle(tl.tageLeer, { anzahl: stand.tageLeer ?? 0 })})`],
                                  ],
                                  stichtag: f.datum(stichtag),
                                  hinweis: seit?.art === "spaetestens" ? tl.spaetestensHinweis : undefined,
                                }}
                                t={t}
                                ausrichtung="rechts"
                              />
                              <div className="text-xs text-slate-500">{tl.entgangenSeitLeer}</div>
                              {entgangenFrei && (
                                <div className="text-xs text-slate-600">
                                  <MitHerleitung
                                    wert={`${f.betragGanz(entgangenFrei)} ${tl.entgangenSeitFreigabe}`}
                                    herleitung={{
                                      berechnung: tl.formelEntgangen,
                                      werte: [
                                        [tl.soll, f.betrag(e.erwarteteMiete)],
                                        [tl.freigegebenSeit, `${f.datum(stand.freigegebenSeit?.datum)} (${fuelle(tl.tageFreigegeben, { anzahl: stand.tageFreigegeben ?? 0 })})`],
                                      ],
                                      quelle: stand.freigegebenSeit?.quelle,
                                    }}
                                    t={t}
                                    ausrichtung="rechts"
                                  />
                                </div>
                              )}
                            </>
                          ) : (
                            <Unbekannt t={t} grund={tl.entgangenUnbekannt} />
                          )}
                        </td>
                        <td className={rechts} data-sortwert={x.vormiete?.sollMiete?.toString() ?? ""}>
                          <VormieteZelle v={x.vormiete} mieterSichtbar={mieterSichtbar} t={t} f={f} />
                        </td>
                        <td className={rechts} data-sortwert={x.soll?.toString() ?? ""}>
                          {x.soll ? (
                            <>
                              <MieteZelle monat={f.betrag(x.soll)} jahr={f.jahresmiete(x.soll)} />
                              <JeM2 wert={x.sollJeM2} miete={x.soll} flaeche={e.flaeche} t={t} f={f} />
                              <Prozent wert={x.gegenVormiete} formel={tl.formelGegenVormiete} text={tl.gegenVormiete} t={t} f={f} />
                            </>
                          ) : (
                            <Unbekannt t={t} grund={tl.keineSoll} />
                          )}
                        </td>
                        <td className={rechts} data-sortwert={x.haus.jeM2?.toString() ?? ""}>
                          <HausZelle h={x.haus} stichtag={stichtag} t={t} f={f} />
                          <Prozent wert={x.gegenHaus} formel={tl.formelGegenHaus} text={tl.gegenHaus} t={t} f={f} />
                        </td>
                        {investZelle(e.id)}
                        {notizZelle(e.id)}
                      </tr>
                    );
                  })}
                </tbody>
              </Tabelle>
            )}
          </Karte>
        </>
      ) : (
        <>
          <Kacheln>
            <Kachel titel={tl.kacheln.ehemalig} wert={ehemalig.length} />
            <Kachel
              titel={tl.kacheln.dauer}
              wert={ehemalig.length ? <MitHerleitung wert={fuelle(tl.monate, { anzahl: f.zahl(dezimal(dauerSumme).dividedBy(ehemalig.length), 1) })} herleitung={{ berechnung: tl.dauerFormel }} t={t} /> : "–"}
            />
          </Kacheln>
          <Karte>
            {ehemalig.length === 0 ? (
              <Leer>{tl.keineEhemalig}</Leer>
            ) : (
              <Tabelle seite={seiteEhemalig}>
                <thead>
                  <tr>
                    <th>{tl.einheit}</th>
                    <th>{tl.nutzung}</th>
                    <th>{tl.zeitraum}</th>
                    <th className={rechts}>{tl.dauer}</th>
                    <th className={rechts}>
                      <Begriff k="Vormiete" t={t}>{tl.vormiete}</Begriff>
                    </th>
                    <th className={rechts}>{tl.neuvermietung}</th>
                    <th className={rechts}>{tl.imLeerstand}</th>
                    <th>{t.notizSpalte.titel}</th>
                  </tr>
                </thead>
                <tbody>
                  {seiteEhemalig.zeilen.map((x) => {
                    const e = x.einheit;
                    const imLeer = imLeerstand(x);
                    return (
                      <tr key={`${e.id}-${x.von}`}>
                        {einheitZelle(e.id)}
                        <td>
                          <NutzungsartMarke art={e.art} t={t} />
                          <div className="text-xs text-slate-500 tabular-nums">{f.flaeche(e.flaeche)}</div>
                        </td>
                        <td data-sortwert={x.bis}>
                          {x.vonSpaetestens ? (
                            <MitHerleitung wert={`${tl.spaetestens} ${f.datum(x.von)}`} herleitung={{ hinweis: tl.spaetestensHinweis }} t={t} />
                          ) : (
                            f.datum(x.von)
                          )}{" "}
                          – {f.datum(x.bis)}
                          <div className="text-xs text-slate-500">
                            {x.quelle === "mietvertraege" ? tl.quelleLuecke : tl.quelleMieterliste}
                            {x.listen.length > 0 && ` · ${fuelle(tl.listenHinweis, { listen: x.listen.map((l) => `${l.quelle} (${f.datum(l.stichtag)})`).join(", ") })}`}
                          </div>
                        </td>
                        <td className={rechts} data-sortwert={String(x.monate)}>
                          {fuelle(tl.monate, { anzahl: x.monate })}
                        </td>
                        <td className={rechts} data-sortwert={x.vormiete?.sollMiete?.toString() ?? ""}>
                          <VormieteZelle v={x.vormiete} mieterSichtbar={mieterSichtbar} t={t} f={f} />
                        </td>
                        <td className={rechts} data-sortwert={x.nachmiete.miete.toString()}>
                          <MitHerleitung
                            wert={<MieteZelle monat={f.betrag(x.nachmiete.miete)} jahr={f.jahresmiete(x.nachmiete.miete)} />}
                            herleitung={{
                              quelle: fuelle(tl.quelleVertrag, { mieter: mieterSichtbar ? x.nachmiete.mieter : "–", von: f.datum(x.nachmiete.beginn), bis: "" }),
                              hinweis: x.nachmiete.mieteArt === "anfangsmiete" ? tl.anfangsmiete : tl.heutigeSoll,
                            }}
                            t={t}
                            ausrichtung="rechts"
                          />
                          <div className="text-xs text-slate-500">
                            {f.datum(x.nachmiete.beginn)} · {x.nachmiete.mieteArt === "anfangsmiete" ? tl.anfangsmiete : tl.heutigeSoll.split(" (")[0]}
                          </div>
                          <JeM2 wert={x.nachmiete.jeM2} miete={x.nachmiete.miete} flaeche={e.flaeche} t={t} f={f} />
                          <Prozent wert={x.veraenderung} formel={tl.formelGegenVormiete} text={tl.gegenVormiete} t={t} f={f} />
                        </td>
                        {investZelle(e.id, f.betragGanz(imLeer.summe), imLeer.anzahl)}
                        {notizZelle(e.id)}
                      </tr>
                    );
                  })}
                </tbody>
              </Tabelle>
            )}
            <Seitennavigation seite={seiteEhemalig} pfad={PFAD} sp={sp} t={t} f={f} />
          </Karte>
        </>
      )}
      <Glossar begriffe={["Leerstand", "Vormiete", "Hausdurchschnitt", "Freigabe", "EntgangeneMiete"]} t={t} />
    </div>
  );
}

/** Kleines Formular „Status melden“ (neue Meldung mit Datum und Quelle; frühere bleiben erhalten). */
function StatusMelden({ einheitId, stichtag, aktuell, t }: { einheitId: string; stichtag: IsoDatum; aktuell: LeerstandStatus | null; t: Texte }) {
  const tl = t.leerstaende;
  return (
    <details className="mt-1 text-xs" data-sortierung-ignorieren>
      <summary className="cursor-pointer text-teal-700 hover:underline">{tl.statusMelden}</summary>
      <div className="mt-2 w-64 rounded-md border border-slate-200 bg-white p-2 shadow-sm">
        <Formular aktion={leerstandsmeldungErfassen.bind(null, einheitId)} absenden={t.allgemein.speichern} className="space-y-2">
          <Auswahl name="status" label={tl.status} wert={aktuell} pflicht optionen={LEERSTAND_STATUS.map((x) => ({ wert: x, text: tl.statusArten[x] }))} />
          <Feld name="gemeldetAm" label={tl.gemeldetAm} typ="date" wert={stichtag} pflicht />
          <Feld name="freigegebenAb" label={tl.freigegebenAb} typ="date" />
          <Feld name="einzugAb" label={tl.einzug} typ="date" />
          <Feld name="quelle" label={t.hvKonten.quelle} hinweis={tl.quelleHinweis} />
        </Formular>
      </div>
    </details>
  );
}
