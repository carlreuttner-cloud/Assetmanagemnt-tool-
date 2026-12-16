import { ExportDaten } from "@/components/export-daten";
import { exportHaus } from "@/lib/export/seiten/haus";
import { exportMietverlauf } from "@/lib/export/seiten/entwicklung";
import { exportKopf } from "@/lib/export/seiten/kopf";
import { NotizenKarte, zaehleJeZahl } from "@/components/notizen";
import { ladeNotizen } from "@/lib/daten/notizen";
import { istIntern } from "@/lib/notizen";
import type { ReactNode } from "react";
import Link from "next/link";
import { Merken } from "@/components/merken";
import { FehlendeDatenHinweis } from "@/components/fehlende-daten-hinweis";
import { notFound } from "next/navigation";
import { Liniendiagramm } from "@/components/diagramme";
import { Formular } from "@/components/formular";
import { Bearbeitbar, Ueberschreibbar, VerkehrswertEingabe } from "@/components/bearbeitbar";
import { bearbeitenRechte, ladeUeberschreibungen, ladeWertquellen } from "@/lib/daten/bearbeiten";
import { ZinsbindungMarke } from "@/components/kredit-marken";
import { Begriff, Glossar, Hinweismarke, Kennzahl, RestschuldWert, Unbekannt, ZinssatzWert } from "@/components/herleitung";
import { Angaben, Auswahl, Feld, Felder, Kachel, Kacheln, Karte, KnopfLink, Leer, Marke, MieteZelle, Seitenkopf, Tabelle, knopfKlasse, rechts } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { ansichtStichtag, kontextZum, pruefeZugriff } from "@/lib/auth/kontext";
import { ladeVerkauf } from "@/lib/daten/verkaeufe";
import { plusTage } from "@/lib/datum";
import { imAusschnitt } from "@/lib/auth/sichtbarkeit";
import { darf } from "@/lib/auth/rechte";
import { MAX_BILD_MB } from "@/lib/dateispeicher";
import { formatMonat, isoDatum } from "@/lib/datum";
import { erlaubt, ladeMietenZum, ladeRechengrundlage } from "@/lib/daten/portfolio";
import { dezimal } from "@/lib/geld";
import { formatierer } from "@/lib/format";
import { DokumenteKarte } from "@/components/dokumente";
import { ladeCheckliste } from "@/lib/daten/dokumente";
import { hausKennzahlen, istAktiv } from "@/lib/kennzahlen";
import { CovenantZeile, Verlaufslinie, Vorjahr, covenantGrenzen, designZusatz } from "@/components/kennzahl-verlauf";
import { GutachtenKarte } from "./gutachten/gutachten-karte";
import { restschuldNachweis, zinsbindung } from "@/lib/kredit";
import {
  fotoHochladen,
  fotoLoeschen,
  investitionHinzufuegen,
  investitionLoeschen,
  verkehrswertHinzufuegen,
  verkehrswertLoeschen,
} from "../aktionen";
import { FlaechenJeArt, LeerstandKreis, NutzungsartMarke } from "@/components/nutzungsart";
import { inFlaeche } from "@/lib/nutzungsart";
import { ladeZuordnungen } from "@/lib/daten/hausverwaltung";
import { zuordnungAm } from "@/lib/hausverwaltung";
import { MietverlaufDiagramm } from "@/components/mietverlauf-diagramm";
import { ladeMietverlauf } from "@/lib/daten/mieterstand";
import { mietverlauf, zeitraumAb } from "@/lib/mietverlauf";
import { MitHerleitung } from "@/components/herleitung";
import { HvKontenKarte } from "./hv-konten-karte";
import { ladeHvKonten, ladeOffeneAuslesen } from "@/lib/daten/hv-konten";
import { HV_BERICHT_KATEGORIE } from "@/lib/hv-bericht";
import { ErtragKacheln, MietauslaufKarte } from "@/components/ertrag";
import { anteilAmHaus, durchschnittszins, waleNachArt } from "@/lib/ertrag";
import { BewirtschaftungKarte } from "./bewirtschaftung-karte";

export default async function HausSeite({ params }: PageProps<"/haeuser/[id]">) {
  const { id } = await params;
  const zugriff = await pruefeZugriff("haeuser");
  // Verkauftes Haus: letzter Stand vor dem Übergang von Nutzen und Lasten, nur lesend (src/lib/db/stand.ts)
  const verkauf = await ladeVerkauf(zugriff, id);
  const verkauft = verkauf && verkauf.verkaufsdatum <= ansichtStichtag(zugriff) ? verkauf : null;
  const kontext = verkauft ? kontextZum(zugriff, plusTage(verkauft.verkaufsdatum, -1)) : zugriff;
  const t = texte(kontext.mandant.sprache);
  const f = formatierer(kontext.mandant);
  const stichtag = ansichtStichtag(kontext);
  const th = t.haeuser;
  const tk = t.kennzahlen;
  const verwaltungen = (await ladeZuordnungen(kontext)).filter((z) => z.hausId === id).reverse();
  const aktuelleHv = zuordnungAm(verwaltungen, id, stichtag);

  const grundlage = await ladeRechengrundlage(kontext);
  const mietenZum = kontext.standZum ? await ladeMietenZum(kontext, [id]) : null;
  const haus = await kontext.db.haus.findFirst({
    where: { id: erlaubt(grundlage.sicht.hausIds, id) },
    include: {
      gesellschaft: { select: { id: true, name: true } },
      einheiten: {
        orderBy: [{ art: "asc" }, { bezeichnung: "asc" }],
        include: { mietverhaeltnisse: { include: { mieter: { select: { name: true } } }, orderBy: { beginn: "desc" } } },
      },
      verkehrswerte: { orderBy: { stichtag: "desc" }, include: { gutachten: { select: { id: true } } } },
      gutachten: { orderBy: { stichtag: "desc" } },
      investitionen: { orderBy: { datum: "desc" }, include: { einheit: { select: { bezeichnung: true } }, massnahme: { select: { id: true, bezeichnung: true } } } },
      fotos: { orderBy: { reihenfolge: "asc" } },
      kredite: { include: { kredit: { select: { id: true, bezeichnung: true, bank: true, kreditnummer: true, gesellschaftId: true } } } },
    },
  });
  if (!haus) notFound();
  const daten = grundlage.haeuser.find((h) => h.id === id)!;
  const { kredite, referenzwerte } = grundlage;
  const k = hausKennzahlen(daten, kredite, referenzwerte, stichtag);
  const wale = waleNachArt([daten], stichtag);
  // Vorjahr und (Design „Modern“) Verlauf je Haus: Verkehrswert und Soll-Miete; Restschuld je Haus nur über die Kreditseiten.
  // Covenant-Grenzen aus den Kreditverträgen der Kredite, die das Haus belasten.
  const z = designZusatz([daten], [], stichtag, { mitVerlauf: kontext.design?.art === "MODERN" });
  // Monate vor dem Kauf gehören nicht in die Linie (nicht als 0 zeigen)
  if (z.verlauf && daten.kaufdatum) z.verlauf = z.verlauf.filter((x) => x.datum >= daten.kaufdatum!);
  const hausCovenants = (
    await kontext.db.covenant.findMany({
      where: { kreditId: { in: haus.kredite.map((kh) => kh.kredit.id) } },
      select: { kreditId: true, kennzahl: true, schwellenwert: true, folge: true },
    })
  ).map((c) => ({ ...c, schwellenwert: c.schwellenwert ? dezimal(c.schwellenwert) : null }));
  const zp = { z, t, f, ersatz: daten.kaufdatum && daten.kaufdatum > z.vorjahrDatum ? fuelle(t.design.nochNichtImBestand, { datum: f.datum(daten.kaufdatum) }) : undefined };
  const ersterKredit = haus.kredite[0]?.kredit.id;
  const notizListe = await ladeNotizen(kontext, { bezug: { art: "haus", id } });
  // Jahresnettokaltmiete im Zeitverlauf aus allen gespeicherten Mieterlisten seit Ankauf
  const tv = t.mietverlauf;
  const mietPunkte = mietverlauf(await ladeMietverlauf(kontext, id), { kaufdatum: isoDatum(haus.kaufdatum), stichtag });
  const notizen = { art: "haus" as const, id, anzahl: zaehleJeZahl(notizListe), schreiben: istIntern(kontext.rolle) && !kontext.rechte.nurLesen };
  const p = {
    k,
    t,
    f,
    stichtag,
    notizen,
    nachtragen: {
      verkehrswert: `/haeuser/${id}#wertentwicklung`,
      kaufpreis: `/haeuser/${id}/bearbeiten`,
      kaufnebenkosten: `/haeuser/${id}#stammdaten`,
      bewirtschaftung: `/haeuser/${id}#bewirtschaftung`,
      erwarteteMiete: `/haeuser/${id}#einheiten`,
      ...(ersterKredit ? { restschuld: `/gesellschaften/kredite/${ersterKredit}#salden`, kapitaldienst: `/gesellschaften/kredite/${ersterKredit}` } : {}),
    },
    hilfeIds: { verkehrswert: id, kaufpreis: id, kaufnebenkosten: id, bewirtschaftung: id, ...(ersterKredit ? { restschuld: ersterKredit, kapitaldienst: ersterKredit } : {}) },
  };
  const schreiben = darf(kontext.rechte, "haeuser", "schreiben");
  const darfGesellschaften = darf(kontext.rechte, "gesellschaften");
  // Einzelne Einheiten und Mieter nur, wenn das Haus auch im Ausschnitt des Bereichs „Mieter“ liegt.
  const imMieterAusschnitt = imAusschnitt(kontext, "mieter", { hausId: id });
  const darfMieter = darf(kontext.rechte, "mieter") && imMieterAusschnitt;
  const mieterDetails = kontext.rechte.hausverwaltungsdetails && imMieterAusschnitt;
  const dokumente = darf(kontext.rechte, "dokumente") ? await ladeCheckliste(kontext, { bezug: "HAUS", id }) : null;
  const summeInvestitionen = haus.investitionen.reduce((s, i) => s.plus(dezimal(i.betrag)), dezimal(0));
  const vollvermietung = k.sollMonat.plus(k.erwartetLeerMonat);
  // Wertentwicklung ab Kauf: Kaufpreis als Startpunkt, danach die Verkehrswerte
  // Bearbeiten-Modus (Grundregel 3): Quellen geänderter Felder und manuelle Überschreibungen
  const rb = bearbeitenRechte(kontext);
  const mvIds = haus.einheiten.flatMap((e) => e.mietverhaeltnisse.map((m) => m.id));
  const [qHaus, qEinheit, qMv, ueber] = await Promise.all([
    ladeWertquellen(kontext, "Haus", [id]),
    ladeWertquellen(kontext, "Einheit", haus.einheiten.map((e) => e.id)),
    ladeWertquellen(kontext, "Mietverhaeltnis", mvIds),
    ladeUeberschreibungen(kontext, "Haus", [id]),
  ]);
  const hb = { tabelle: "Haus" as const, id, darf: rb.haeuser, quellen: qHaus, t, f };
  // HV-Konten: Stände, Überweisungen, offene Vorschläge aus HV-Berichten
  const [hvKonten, hvAuslesen, hvDokumente] = await Promise.all([
    ladeHvKonten(kontext, [id]),
    ladeOffeneAuslesen(kontext, { hausId: id }),
    kontext.db.dokument.findMany({ where: { hausId: id, kategorie: HV_BERICHT_KATEGORIE }, orderBy: { erstelltAm: "desc" }, take: 30, select: { id: true, titel: true } }),
  ]);
  const qHv = await ladeWertquellen(kontext, "HvKonto", hvKonten.map((k) => k.id));
  const eb = (eid: string) => ({ tabelle: "Einheit" as const, id: eid, darf: rb.haeuser, quellen: qEinheit, t, f });
  const mb = (mid: string) => ({ tabelle: "Mietverhaeltnis" as const, id: mid, darf: rb.mieter, quellen: qMv, t, f });
  const ub = { bezug: "Haus" as const, bezugId: id, ueberschreibungen: ueber, darf: rb.haeuser, t, f };
  const aktuellerVw = haus.verkehrswerte[0] ? dezimal(haus.verkehrswerte[0].wert) : null;
  const vwEingabe = <VerkehrswertEingabe hausId={id} wert={aktuellerVw} anzeige={<Kennzahl art="verkehrswert" {...p} ganz />} darf={rb.haeuser} t={t} f={f} />;
  const kaufpreisEingabe = (
    <>
      {tk.kaufpreis}: <Bearbeitbar {...hb} feld="kaufpreis" wert={haus.kaufpreis} anzeige={f.betragGanz(haus.kaufpreis)} /> (
      <Bearbeitbar {...hb} feld="kaufdatum" wert={haus.kaufdatum} />)
    </>
  );
  const kreditLinks = (text: string) => (
    <ul className="mt-1 list-disc pl-4">
      {haus.kredite.map((kh) => (
        <li key={kh.kredit.id}>
          <Link href={`/gesellschaften/kredite/${kh.kredit.id}`} className="text-teal-700 hover:underline">
            {kh.kredit.bezeichnung}
          </Link>
          : {text}
        </li>
      ))}
    </ul>
  );
  const angabenLtv = (
    <>
      <p className="mb-1 text-slate-500">{t.bearbeiten.angabenHinweis}</p>
      <div>{tk.verkehrswert}: {vwEingabe}</div>
      <div className="mt-1">{tk.restschuld}:</div>
      {kreditLinks(t.bearbeiten.restschuldLink)}
    </>
  );
  const angabenMiete = (zusatz?: ReactNode) => (
    <>
      <p className="mb-1 text-slate-500">{t.bearbeiten.angabenHinweis}</p>
      {zusatz}
      <div className="mt-1">
        <a href="#einheiten" className="text-teal-700 hover:underline">
          {t.bearbeiten.mieteLink}
        </a>
      </div>
    </>
  );
  const wertverlauf = [
    ...(haus.kaufpreis && haus.kaufdatum ? [{ x: isoDatum(haus.kaufdatum), y: dezimal(haus.kaufpreis) }] : []),
    ...haus.verkehrswerte.map((v) => ({ x: isoDatum(v.stichtag), y: dezimal(v.wert) })),
  ];

  return (
    <div className="space-y-6">
      <ExportDaten
        modell={() =>
          exportHaus(
          { name: haus.bezeichnung, gesellschaft: haus.gesellschaft.name, k, kaufpreis: daten.kaufpreis, kaufnebenkosten: daten.kaufnebenkosten ?? null, verlauf: mietPunkte, stichtag },
          exportKopf(kontext),
          t,
          f,
        )}
        name={t.export.seiten.haus.blatt}
      />
      <ExportDaten
        modell={() =>
          exportMietverlauf({ name: haus.bezeichnung, gesellschaft: haus.gesellschaft.name, verlauf: mietPunkte, stichtag }, exportKopf(kontext), t, f)}
        name={t.export.seiten.mietverlauf.blatt}
      />
      {/* Übergeordnete Gesellschaft für die Vorauswahl auf Folgeseiten (Zurück-Knopf, src/lib/herkunft.ts) */}
      <span hidden data-herkunft-bezug={`gesellschaft:${haus.gesellschaft.id}`} />
      {verkauft && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" data-verkauft>
          {fuelle(t.verkauf.verkauftBanner, {
            datum: f.datum(verkauft.verkaufsdatum),
            kaeufer: verkauft.kaeufer ? fuelle(t.verkauf.anKaeufer, { kaeufer: verkauft.kaeufer }) : "",
            stand: f.datum(stichtag),
          })}{" "}
          <Link href="/verkaufte-haeuser" className="underline">
            {t.verkauf.zurListe}
          </Link>
          {darf(zugriff.rechte, "haeuser", "schreiben") && (
            <>
              {" · "}
              <Link href={`/haeuser/${id}/bearbeiten#verkauf`} className="underline">
                {t.verkauf.angaben}
              </Link>
            </>
          )}
        </div>
      )}
      <Seitenkopf
        titel={<Bearbeitbar {...hb} feld="bezeichnung" wert={haus.bezeichnung} />}
        krume={haus.bezeichnung}
        beschreibung={
          <>
            <Bearbeitbar {...hb} feld="strasse" wert={haus.strasse} anzeige={haus.strasse !== haus.bezeichnung ? (haus.strasse ?? "") : ""} />
            {haus.strasse && haus.strasse !== haus.bezeichnung && (haus.plz || haus.ort) ? ", " : " "}
            <Bearbeitbar {...hb} feld="plz" wert={haus.plz} anzeige={haus.plz ?? ""} /> <Bearbeitbar {...hb} feld="ort" wert={haus.ort} anzeige={haus.ort ?? ""} />
            {" · "}
            {darfGesellschaften ? (
              <Link href={`/gesellschaften/${haus.gesellschaft.id}`} className="hover:underline">
                {haus.gesellschaft.name}
              </Link>
            ) : (
              haus.gesellschaft.name
            )}
          </>
        }
        zurueck={{ href: "/haeuser", text: th.titel }}
        aktionen={
          <>
            <Merken kontext={kontext} t={t} art="haus" pfad={`/haeuser/${id}`} titel={haus.bezeichnung} />
            {darf(kontext.rechte, "szenarien") && <KnopfLink href={`/exit?h=${id}`}>{t.exit.exitLink}</KnopfLink>}
            {darfGesellschaften && (
              <>
                <KnopfLink href={`/auswertungen?h=${id}`}>{t.navigation.auswertungen}</KnopfLink>
                <a href={`/api/onepager/haus/${id}`} target="_blank" rel="noopener" title={t.auswertungen.onepager.titel} className={knopfKlasse("sekundaer")} data-onepager>
                  {t.auswertungen.onepager.knopf}
                </a>
              </>
            )}
            <KnopfLink href={`/energie/${id}`}>{t.navigation.energie}</KnopfLink>
            <KnopfLink href={`/instandhaltung/${id}`}>{t.navigation.instandhaltung}</KnopfLink>
            {schreiben && (
              <>
                <KnopfLink href={`/haeuser/${id}/bearbeiten`}>{t.allgemein.bearbeiten}</KnopfLink>
                {darf(kontext.rechte, "import", "schreiben") && <KnopfLink href={`/import?haus=${id}`}>{t.importe.mieterlisteImportieren}</KnopfLink>}
                <KnopfLink href={`/haeuser/${id}/einheiten/neu`} art="primaer">
                  {t.einheiten.neu}
                </KnopfLink>
              </>
            )}
          </>
        }
      />

      <FehlendeDatenHinweis kontext={kontext} t={t} filter={{ hausId: id }} />

      <Kacheln>
        <Kachel
          titel={tk.verkehrswert}
          wert={vwEingabe}
          vergleich={<Vorjahr {...zp} art="verkehrswert" format={f.betragGanz} />}
          verlauf={<Verlaufslinie z={z} art="verkehrswert" name={tk.verkehrswert} einheit="€" t={t} />}
          unter={kaufpreisEingabe}
        />
        <Kachel
          titel={<Begriff k="Restschuld" t={t}>{tk.restschuld}</Begriff>}
          wert={<Kennzahl art="restschuld" {...p} ganz />}
          vergleich={
            <>
              <CovenantZeile g={covenantGrenzen(hausCovenants, "LTV")} kennzahl={<Begriff k="LTV" t={t} />} format={(w) => f.prozent(w, w.isInteger() ? 0 : 1)} t={t} />
              <CovenantZeile g={covenantGrenzen(hausCovenants, "DSCR")} kennzahl={<Begriff k="DSCR" t={t} />} format={(w) => f.zahl(w, 2)} t={t} />
            </>
          }
          unter={
            <>
              <Begriff k="LTV" t={t} /> <Ueberschreibbar {...ub} kennzahl="ltv" label="LTV" berechnet={<Kennzahl art="ltv" {...p} />} angaben={angabenLtv} /> ·{" "}
              <Begriff k="DSCR" t={t} />{" "}
              <Ueberschreibbar
                {...ub}
                kennzahl="dscr"
                label="DSCR"
                berechnet={<Kennzahl art="dscr" {...p} />}
                angaben={angabenMiete(
                  <>
                    <div>{tk.kapitaldienstJahr}:</div>
                    {kreditLinks(t.bearbeiten.kapitaldienstLink)}
                  </>,
                )}
              />
            </>
          }
        />
        <Kachel
          titel={tk.sollMieteMonat}
          wert={<Kennzahl art="sollMonat" {...p} />}
          vergleich={<Vorjahr {...zp} art="sollMonat" format={f.betrag} />}
          verlauf={<Verlaufslinie z={z} art="sollMonat" name={tk.sollMieteMonat} einheit="€" t={t} />}
          unter={
            <>
              {tk.sollMieteJahr} (<Begriff k="JNKM" t={t} />): <Kennzahl art="sollJahr" {...p} />
            </>
          }
        />
        <Kachel
          titel={tk.istMieteMonat}
          wert={<Kennzahl art="istMonat" {...p} />}
          unter={
            <>
              {tk.istMieteJahr}: <Kennzahl art="istJahr" {...p} />
            </>
          }
        />
        <Kachel
          titel={<Begriff k="Leerstand" t={t}>{tk.leerstandFlaeche}</Begriff>}
          wert={<Ueberschreibbar {...ub} kennzahl="leerstand" label={tk.leerstandFlaeche} berechnet={<Kennzahl art="leerstand" {...p} />} angaben={angabenMiete()} />}
          unter={
            <>
              {`${k.leereEinheiten} / ${k.einheiten} ${tk.einheiten} · ${tk.erwartetLeer}: `}
              <Kennzahl art="erwartetLeerMonat" {...p} /> / {f.betrag(k.erwartetLeerJahr)}
              <div className="mt-2">
                <LeerstandKreis nachArt={k.nachArt} t={t} f={f} groesse={64} legende />
              </div>
            </>
          }
          ton={k.leereEinheiten > 0 ? "warnung" : undefined}
        />
        <Kachel
          titel={th.mieteBeiVollvermietung}
          wert={
            <>
              {f.betrag(vollvermietung)}
              {k.luecken.erwarteteMiete.fehlend > 0 && <Hinweismarke>{t.allgemein.unvollstaendig}</Hinweismarke>}
            </>
          }
          unter={`${t.allgemein.jahr}: ${f.jahresmiete(vollvermietung)}`}
        />
        <Kachel
          titel={<Begriff k="BAR" t={t}>{tk.bruttoanfangsrendite}</Begriff>}
          wert={<Ueberschreibbar {...ub} kennzahl="bruttoanfangsrendite" label={tk.bruttoanfangsrendite} berechnet={<Kennzahl art="bruttoanfangsrendite" {...p} />} angaben={angabenMiete(<div>{kaufpreisEingabe}</div>)} />}
          unter={
            <>
              <Begriff k="Kaufpreisfaktor" t={t}>{tk.kaufpreisfaktor}</Begriff>{" "}
              <Ueberschreibbar {...ub} kennzahl="kaufpreisfaktor" label={tk.kaufpreisfaktor} berechnet={<Kennzahl art="kaufpreisfaktor" {...p} />} angaben={angabenMiete(<div>{kaufpreisEingabe}</div>)} /> · {tk.sollProM2}{" "}
              {f.betrag(k.sollProM2)}
            </>
          }
        />
        {mieterDetails ? (
          <Kachel titel={tk.rueckstand} wert={kontext.standZum ? <Unbekannt t={t} grund={t.stand.rueckstandHinweis} /> : f.betrag(k.rueckstand)} ton={k.rueckstand.greaterThan(0) ? "schlecht" : undefined} unter={<FlaechenJeArt nachArt={k.nachArt} t={t} f={f} waagerecht />} />
        ) : (
          <Kachel titel={t.nutzung.flaecheJeArt} wert={<FlaechenJeArt nachArt={k.nachArt} t={t} f={f} />} />
        )}
      </Kacheln>

      <Karte titel={<span id="ertrag">{t.ertrag.titel}</span>}>
        <p className="mb-3 text-sm text-slate-600">{t.ertrag.beschreibung}</p>
        <ErtragKacheln {...p} zins={durchschnittszins(kredite, referenzwerte, stichtag, anteilAmHaus(id))} wale={wale} mitKrediten={haus.kredite.length > 0} />
      </Karte>
      <MietauslaufKarte wale={wale} t={t} f={f} stichtag={stichtag} />
      <BewirtschaftungKarte kontext={kontext} hausId={id} t={t} f={f} stichtag={stichtag} darf={rb.haeuser} />

      <Karte titel={th.fotos}>
        {haus.fotos.length === 0 ? (
          <Leer>{th.keineFotos}</Leer>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {haus.fotos.map((foto) => (
              <figure key={foto.id} className="overflow-hidden rounded-lg border border-slate-200">
                <a href={`/api/fotos/${foto.id}`} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element -- Fotos kommen mit Rechteprüfung aus der eigenen Route */}
                  <img src={`/api/fotos/${foto.id}`} alt={foto.beschreibung ?? foto.dateiname} className="aspect-[4/3] w-full object-cover" />
                </a>
                <figcaption className="flex items-center justify-between gap-2 px-2 py-1.5 text-xs text-slate-600">
                  <span className="truncate">{foto.beschreibung ?? foto.dateiname}</span>
                  {schreiben && <Formular aktion={fotoLoeschen.bind(null, foto.id)} absenden={t.allgemein.loeschen} bestaetigen={t.allgemein.loeschenBestaetigen} inline />}
                </figcaption>
              </figure>
            ))}
          </div>
        )}
        {schreiben && (
          <details className="mt-4">
            <summary className="cursor-pointer text-sm font-medium text-slate-700">{th.fotoHochladen}</summary>
            <div className="mt-3">
              <Formular aktion={fotoHochladen.bind(null, id)} absenden={th.fotoHochladen} zuruecksetzen>
                <Felder>
                  <Feld name="datei" label={th.fotoHochladen} typ="file" accept="image/jpeg,image/png,image/webp" hinweis={fuelle(th.fotoHinweis, { mb: MAX_BILD_MB })} pflicht />
                  <Feld name="beschreibung" label={th.beschreibung} />
                </Felder>
              </Formular>
            </div>
          </details>
        )}
      </Karte>

      {/* Einzelne Einheiten und Mieter nur mit „Hausverwaltungsdetails“ */}
      {mieterDetails && (
      <Karte titel={<span id="einheiten">{th.einheiten}</span>}>
          {haus.einheiten.length === 0 ? (
            <Leer>{th.keineEinheiten}</Leer>
          ) : (
            <div className="max-h-[36rem] overflow-y-auto">
              <Tabelle>
                <thead className="sticky top-0 bg-white">
                  <tr>
                    <th>{t.einheiten.bezeichnung}</th>
                    <th>{t.einheiten.lage}</th>
                    <th className={rechts}>{t.einheiten.flaeche}</th>
                    <th>{t.einheiten.status}</th>
                    <th>{th.mieter}</th>
                    <th className={rechts}>{tk.sollMiete}</th>
                    <th className={rechts}>{tk.istMiete}</th>
                    {schreiben && <th />}
                  </tr>
                </thead>
                <tbody>
                  {haus.einheiten.map((e) => {
                    const aktiv = e.mietverhaeltnisse.filter((m) => istAktiv({ beginn: isoDatum(m.beginn), ende: isoDatum(m.ende) }, stichtag));
                    // Stichtags-Ansicht: Mieten laut Mieterliste zum Stichtag; fehlt sie, bleibt die Miete unbekannt.
                    const zum = mietenZum ? (mietenZum.get(id)?.zeilen.get(e.id) ?? null) : undefined;
                    const soll = zum !== undefined ? (zum?.sollMiete ?? dezimal(0)) : aktiv.reduce((s, m) => s.plus(dezimal(m.sollMiete)), dezimal(0));
                    const ist = zum !== undefined ? (zum?.istMiete ?? dezimal(0)) : aktiv.reduce((s, m) => s.plus(dezimal(m.istMiete)), dezimal(0));
                    const leer = aktiv.length === 0;
                    const mieteFehlt = zum !== undefined && !leer && (!zum || zum.sollMiete === null || zum.istMiete === null);
                    return (
                      <tr key={e.id} id={`einheit-${e.id}`} className={leer ? "bg-amber-50/40" : undefined}>
                        <td className="font-medium">
                          <Bearbeitbar {...eb(e.id)} feld="bezeichnung" wert={e.bezeichnung} />
                          <div className="mt-0.5 font-normal">
                            <NutzungsartMarke art={e.art} t={t} />
                          </div>
                        </td>
                        <td>
                          <Bearbeitbar {...eb(e.id)} feld="lage" wert={e.lage} anzeige={e.lage ?? ""} />
                        </td>
                        <td className={rechts}>
                          <Bearbeitbar {...eb(e.id)} feld="flaeche" wert={e.flaeche} anzeige={f.zahl(e.flaeche, 1)} rechts />
                          {!inFlaeche(e.art) && <div className="text-xs text-slate-500">1 {t.nutzung.stueck}</div>}
                        </td>
                        <td>{leer ? <Marke ton="warnung">{th.leer}</Marke> : <Marke ton="gut">{th.vermietet}</Marke>}</td>
                        <td>
                          {leer ? (
                            <span className="text-xs text-slate-500">
                              <Bearbeitbar {...eb(e.id)} feld="notiz" wert={e.notiz} anzeige={e.notiz ?? ""} />
                            </span>
                          ) : (
                            aktiv.map((m, i) => (
                              <span key={m.id}>
                                {i > 0 && ", "}
                                {darfMieter ? (
                                  <Link href={`/mieter/vertraege/${m.id}`} className="hover:underline">
                                    {m.mieter.name}
                                  </Link>
                                ) : (
                                  m.mieter.name
                                )}
                              </span>
                            ))
                          )}
                        </td>
                        <td className={rechts}>
                          {leer ? (
                            <Bearbeitbar
                              {...eb(e.id)}
                              feld="erwarteteMiete"
                              wert={e.erwarteteMiete}
                              rechts
                              anzeige={
                                e.erwarteteMiete ? (
                                  <span title={tk.erwartetLeer} className="italic text-slate-500">
                                    <MieteZelle monat={f.betrag(e.erwarteteMiete)} jahr={f.jahresmiete(e.erwarteteMiete)} />
                                  </span>
                                ) : (
                                  <Unbekannt t={t} hilfe={{ feld: "erwarteteMiete", id: e.id }} ausrichtung="rechts" />
                                )
                              }
                            />
                          ) : mieteFehlt ? (
                            <Unbekannt t={t} grund={t.herleitung.fehltKurz.miete} />
                          ) : zum ? (
                            <MieteZelle monat={f.betrag(soll)} jahr={f.jahresmiete(soll)} />
                          ) : aktiv.length === 1 ? (
                            <Bearbeitbar {...mb(aktiv[0].id)} feld="sollMiete" wert={aktiv[0].sollMiete} rechts anzeige={<MieteZelle monat={f.betrag(soll)} jahr={f.jahresmiete(soll)} />} />
                          ) : (
                            <MieteZelle monat={f.betrag(soll)} jahr={f.jahresmiete(soll)} />
                          )}
                        </td>
                        <td className={`${rechts} ${!leer && ist.lessThan(soll) ? "text-red-700" : ""}`}>
                          {leer ? (
                            "–"
                          ) : mieteFehlt ? (
                            <Unbekannt t={t} grund={t.herleitung.fehltKurz.miete} />
                          ) : zum ? (
                            <MieteZelle monat={f.betrag(ist)} jahr={f.jahresmiete(ist)} />
                          ) : aktiv.length === 1 ? (
                            <Bearbeitbar {...mb(aktiv[0].id)} feld="istMiete" wert={aktiv[0].istMiete} rechts anzeige={<MieteZelle monat={f.betrag(ist)} jahr={f.jahresmiete(ist)} />} />
                          ) : (
                            <MieteZelle monat={f.betrag(ist)} jahr={f.jahresmiete(ist)} />
                          )}
                        </td>
                        {schreiben && (
                          <td className="whitespace-nowrap text-right">
                            {leer && darf(kontext.rechte, "mieter", "schreiben") && (
                              <Link href={`/mieter/neu?einheit=${e.id}`} className="mr-3 text-xs text-slate-600 hover:underline">
                                {t.mieter.neuesMietverhaeltnis}
                              </Link>
                            )}
                            <Link href={`/haeuser/einheiten/${e.id}`} className="text-xs text-slate-600 hover:underline">
                              {t.allgemein.bearbeiten}
                            </Link>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </Tabelle>
            </div>
          )}
        </Karte>
      )}

      <Karte
        titel={<span id="mietverlauf">{tv.titel}</span>}
        aktionen={
          mietPunkte.length > 0 ? (
            <span className="text-xs text-slate-500">
              <MitHerleitung
                wert={tv.einheit}
                herleitung={{
                  berechnung: fuelle(tv.herleitung, {
                    anzahl: mietPunkte.length,
                    von: f.datum(mietPunkte[0].stichtag),
                    bis: f.datum(mietPunkte[mietPunkte.length - 1].stichtag),
                    kauf: haus.kaufdatum ? f.datum(haus.kaufdatum) : tv.ohneKaufdatum,
                  }),
                  hinweis: mietPunkte.some((x) => x.luecke) ? fuelle(tv.luecken, { anzahl: mietPunkte.filter((x) => x.luecke).length }) : undefined,
                }}
                t={t}
                ausrichtung="rechts"
              />
            </span>
          ) : undefined
        }
      >
        <p className="mb-2 text-xs text-slate-500">{tv.beschreibung}</p>
        {mietPunkte.length === 0 ? (
          <Leer>{tv.keineStaende}</Leer>
        ) : (
          <MietverlaufDiagramm
            sprache={f.sprache}
            ab={{ "12m": zeitraumAb("12m", stichtag), "3j": zeitraumAb("3j", stichtag), alle: null }}
            punkte={mietPunkte.map((x) => ({
              x: x.stichtag,
              soll: x.sollJahr?.toFixed(2) ?? null,
              ist: x.istJahr?.toFixed(2) ?? null,
              sollText: x.sollJahr ? f.betrag(x.sollJahr) : t.allgemein.unbekannt,
              istText: x.istJahr ? f.betrag(x.istJahr) : t.allgemein.unbekannt,
              sollUnvollstaendig: x.sollUnvollstaendig,
              istUnvollstaendig: x.istUnvollstaendig,
              stichtagText: f.datum(x.stichtag),
              quelle: fuelle(tv.quelleText, { datum: f.datum(x.stichtag), quelle: x.quelle }),
              luecke: x.luecke,
            }))}
            texte={{
              zeitraeume: tv.zeitraeume,
              zeitraum: tv.zeitraum,
              istZeigen: tv.istZeigen,
              soll: tv.soll,
              ist: tv.ist,
              stichtag: tv.stichtag,
              quelle: tv.quelle,
              unvollstaendig: tv.unvollstaendig,
              unbekannt: tv.unbekannt,
              keineDaten: tv.keineDaten,
              einheit: tv.einheit,
              luecke: tv.luecke,
            }}
          />
        )}
      </Karte>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Karte titel={<span id="wertentwicklung">{th.wertentwicklung}</span>}>
          {wertverlauf.length > 1 && <Liniendiagramm reihen={[{ name: th.wertentwicklungReihe, punkte: wertverlauf }]} formatY={(w) => f.betragKurz(w)} formatX={(d) => formatMonat(d)} />}
          <Tabelle>
            <thead>
              <tr>
                <th>{t.allgemein.stichtag}</th>
                <th className={rechts}>{th.wert}</th>
                <th>{th.quelle}</th>
                {schreiben && <th />}
              </tr>
            </thead>
            <tbody>
              {haus.verkehrswerte.map((v) => (
                <tr key={v.id}>
                  <td>{f.datum(v.stichtag)}</td>
                  <td className={rechts}>{f.betrag(v.wert)}</td>
                  <td className="text-slate-500">
                    {v.gutachten ? (
                      <Link href={`/haeuser/${id}/gutachten#g-${v.gutachten.id}`} className="hover:underline">
                        {v.quelle}
                      </Link>
                    ) : (
                      v.quelle
                    )}
                  </td>
                  {schreiben && (
                    <td className="text-right">
                      {v.gutachten ? (
                        <Link href={`/haeuser/${id}/gutachten/${v.gutachten.id}`} className="text-xs text-slate-600 hover:underline">
                          {t.allgemein.bearbeiten}
                        </Link>
                      ) : (
                        <Formular aktion={verkehrswertLoeschen.bind(null, v.id)} absenden={t.allgemein.loeschen} bestaetigen={t.allgemein.loeschenBestaetigen} inline />
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </Tabelle>
          {schreiben && (
            <details className="mt-4">
              <summary className="cursor-pointer text-sm font-medium text-slate-700">{t.allgemein.hinzufuegen}</summary>
              <div className="mt-3">
                <Formular aktion={verkehrswertHinzufuegen.bind(null, id)} absenden={t.allgemein.speichern} zuruecksetzen>
                  <Felder>
                    <Feld name="stichtag" label={t.allgemein.stichtag} typ="date" wert={stichtag} pflicht />
                    <Feld name="wert" label={th.wert} inputMode="decimal" pflicht />
                    <Feld name="quelle" label={th.quelle} platzhalter="Gutachten" />
                    <Feld name="notiz" label={t.allgemein.notiz} />
                  </Felder>
                </Formular>
              </div>
            </details>
          )}
        </Karte>

        <GutachtenKarte hausId={id} liste={haus.gutachten} schreiben={schreiben} t={t} f={f} />

        {dokumente && <DokumenteKarte checkliste={dokumente} bezug="HAUS" id={id} t={t} />}

        <HvKontenKarte
          hausId={id}
          konten={hvKonten}
          auslesen={hvAuslesen}
          dokumente={hvDokumente}
          einheiten={haus.einheiten.map((e) => ({ id: e.id, bezeichnung: e.bezeichnung }))}
          stichtag={stichtag}
          darf={rb.haeuser}
          darfDokumente={darf(kontext.rechte, "dokumente", "schreiben")}
          details={kontext.rechte.hausverwaltungsdetails}
          quellen={qHv}
          t={t}
          f={f}
        />

        <Karte titel={<span id="kredite">{th.kredite}</span>}>
          {haus.kredite.length === 0 ? (
            <Leer>{th.keineKredite}</Leer>
          ) : (
            <Tabelle>
              <thead>
                <tr>
                  <th>{t.kredite.bezeichnung}</th>
                  <th className={rechts}>{t.kredite.anteil}</th>
                  <th className={rechts}>{t.kredite.zinssatzAktuell}</th>
                  <th className={rechts}>{tk.restschuld}</th>
                  <th>{t.kredite.zinsbindung}</th>
                </tr>
              </thead>
              <tbody>
                {haus.kredite.map((x) => {
                  const kd = kredite.find((y) => y.id === x.kredit.id);
                  const anteil = dezimal(x.anteilProzent);
                  return (
                    <tr key={x.id}>
                      <td>
                        {darfGesellschaften && kd ? (
                          <Link href={`/gesellschaften/kredite/${x.kredit.id}`} className="font-medium hover:underline">
                            {x.kredit.bezeichnung}
                          </Link>
                        ) : (
                          <span className="font-medium">{x.kredit.bezeichnung}</span>
                        )}
                        <div className="text-xs text-slate-500">{[x.kredit.bank, x.kredit.kreditnummer].filter(Boolean).join(" · ")}</div>
                      </td>
                      <td className={rechts}>{f.prozent(anteil, 2)}</td>
                      <td className={rechts}>{kd ? <ZinssatzWert k={kd} referenzwerte={referenzwerte} stichtag={stichtag} t={t} f={f} /> : "–"}</td>
                      <td className={rechts}>{kd ? <RestschuldWert nachweis={restschuldNachweis(kd, stichtag)} anteilProzent={anteil} kreditId={kd.id} t={t} f={f} /> : "–"}</td>
                      <td>{kd && <ZinsbindungMarke zb={zinsbindung(kd, stichtag)} t={t} f={f} />}</td>
                    </tr>
                  );
                })}
              </tbody>
            </Tabelle>
          )}
        </Karte>
      </div>

      <Karte titel={th.investitionen} aktionen={<span className="text-sm text-slate-600">{th.summeInvestitionen}: {f.betrag(summeInvestitionen)}</span>}>
        {haus.investitionen.length === 0 ? (
          <Leer>{t.allgemein.keineDaten}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{t.allgemein.datum}</th>
                <th>{th.kategorie}</th>
                <th>{th.beschreibung}</th>
                <th>{th.einheit}</th>
                <th>{t.massnahmen.massnahme}</th>
                <th className={rechts}>{t.allgemein.betrag}</th>
                {schreiben && <th />}
              </tr>
            </thead>
            <tbody>
              {haus.investitionen.map((i) => (
                <tr key={i.id}>
                  <td>{f.datum(i.datum)}</td>
                  <td>{i.kategorie}</td>
                  <td>{i.beschreibung}</td>
                  <td>{i.einheit?.bezeichnung ?? <span className="text-slate-500">{th.ganzesHaus}</span>}</td>
                  <td>
                    {i.massnahme ? (
                      <Link href={`/investitionen/${i.massnahme.id}`} className="hover:underline">
                        {i.massnahme.bezeichnung}
                      </Link>
                    ) : (
                      <span className="text-xs text-amber-700">{t.massnahmen.ohneMassnahme}</span>
                    )}
                  </td>
                  <td className={rechts}>{f.betrag(i.betrag)}</td>
                  {schreiben && (
                    <td className="text-right">
                      <Formular aktion={investitionLoeschen.bind(null, i.id)} absenden={t.allgemein.loeschen} bestaetigen={t.allgemein.loeschenBestaetigen} inline />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </Tabelle>
        )}
        {schreiben && (
          <details className="mt-4">
            <summary className="cursor-pointer text-sm font-medium text-slate-700">{t.allgemein.hinzufuegen}</summary>
            <div className="mt-3">
              <Formular aktion={investitionHinzufuegen.bind(null, id)} absenden={t.allgemein.speichern} zuruecksetzen>
                <Felder>
                  <Feld name="datum" label={t.allgemein.datum} typ="date" wert={stichtag} pflicht />
                  <Feld name="betrag" label={t.allgemein.betrag} inputMode="decimal" pflicht />
                  <Feld name="kategorie" label={th.kategorie} platzhalter="Dach, Heizung, …" />
                  <Auswahl
                    name="einheitId"
                    label={th.einheit}
                    leerText={th.ganzesHaus}
                    optionen={haus.einheiten.map((e) => ({ wert: e.id, text: e.bezeichnung }))}
                  />
                  <Feld name="beschreibung" label={th.beschreibung} pflicht breit />
                </Felder>
              </Formular>
            </div>
          </details>
        )}
      </Karte>

      <Karte titel={<span id="stammdaten">{th.stammdaten}</span>}>
        <Angaben
          eintraege={[
            [th.strasse, <Bearbeitbar key="st" {...hb} feld="strasse" wert={haus.strasse} />],
            [
              `${th.plz} / ${th.ort}`,
              <span key="po">
                <Bearbeitbar {...hb} feld="plz" wert={haus.plz} anzeige={haus.plz ?? ""} />
                {haus.plz && haus.ort ? " " : ""}
                <Bearbeitbar {...hb} feld="ort" wert={haus.ort} anzeige={haus.ort ?? ""} />
              </span>,
            ],
            [th.kaufpreis, <Bearbeitbar key="kp" {...hb} feld="kaufpreis" wert={haus.kaufpreis} anzeige={f.betrag(haus.kaufpreis)} />],
            [th.kaufdatum, <Bearbeitbar key="kd" {...hb} feld="kaufdatum" wert={haus.kaufdatum} anzeige={f.datum(haus.kaufdatum)} />],
            [tk.kaufnebenkosten, <Bearbeitbar key="kn" {...hb} feld="kaufnebenkosten" wert={haus.kaufnebenkosten} anzeige={haus.kaufnebenkosten === null ? <Unbekannt t={t} hilfe={{ feld: "kaufnebenkosten", id }} /> : f.betrag(haus.kaufnebenkosten)} />],
            [t.ertrag.kaufnebenkostenQuelle, <Bearbeitbar key="knq" {...hb} feld="kaufnebenkostenQuelle" wert={haus.kaufnebenkostenQuelle} anzeige={haus.kaufnebenkostenQuelle ?? ""} />],
            [t.allgemein.notiz, <Bearbeitbar key="nz" {...hb} feld="notiz" wert={haus.notiz} />],
          ]}
        />
        <div className="mt-4 text-sm" data-haus-hv>
          <div className="text-xs font-medium text-slate-500">{t.hausverwaltungen.hausVerwaltung}</div>
          {verwaltungen.length === 0 ? (
            <p className="text-slate-500">{t.hausverwaltungen.hausVerwaltungKeine}</p>
          ) : (
            <ul className="mt-1 space-y-0.5">
              {verwaltungen.map((z) => (
                <li key={z.id} className={z.id === aktuelleHv?.id ? "font-medium" : "text-slate-500"}>
                  <Link href={`/hausverwaltungen/${z.hausverwaltungId}`} className="hover:underline">
                    {z.name}
                  </Link>{" "}
                  · {f.datum(z.von)} – {z.bis ? f.datum(z.bis) : t.hausverwaltungen.laeuft}
                </li>
              ))}
            </ul>
          )}
        </div>
      </Karte>

      <Glossar begriffe={["Restschuld", "LTV", "DSCR", "JNKM", "NKM", "Leerstand", "BAR", "Kaufpreisfaktor", "Zinsbindung", "NOI", "NIY", "NOIRendite", "DebtYieldNoi", "CashflowNachKapitaldienst", "LeverageSpread", "WALT", "Mietauslaufprofil"]} t={t} />
      <NotizenKarte kontext={kontext} t={t} f={f} art="haus" id={id} vorgeladen={notizListe} gesellschaftId={haus.gesellschaftId} />
    </div>
  );
}
