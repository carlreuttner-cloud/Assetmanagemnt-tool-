import { cookies } from "next/headers";
import { glossarKurz } from "@/lib/export/seiten/rahmen";
import { Suspense } from "react";
import { abmelden, designWaehlen, farbschemaWaehlen, mandantWechseln, navigationWaehlen, portfolioWaehlen, standWaehlen } from "@/app/aktionen";
import { ThemeSchalter } from "@/components/theme-schalter";
import { HerleitungSteuerung } from "@/components/herleitung-steuerung";
import { markenAkzente, markenCss } from "@/lib/design-marke";
import { ladeMarke } from "@/lib/daten/branding";
import { DESIGN_STANDARD, FARBSCHEMA_STANDARD, designAttribut, farbschemaAttribut } from "@/lib/farben";
import { StandAuswahl } from "@/components/stand-auswahl";
import { standSchnellwahl } from "@/lib/stand";
import { ChevronUp, CircleUser, Layers } from "lucide-react";
import { ansichtBeenden } from "./rechte/aktionen";
import { BearbeitenModus, BearbeitenSchalter } from "@/components/bearbeiten";
import { BEARBEITEN_COOKIE } from "@/lib/bearbeiten";
import { darfBearbeiten } from "@/lib/daten/bearbeiten";
import { bearbeitenTexte } from "@/components/bearbeitbar";
import { EinspielenKnopf } from "@/components/einspielen/knopf";
import { ExportLeiste } from "@/components/export-leiste";
import { Befehlspalette, SucheKnopf } from "@/components/globale-suche";
import { NavigationAnbieter } from "@/components/navigation-kontext";
import { Herkunft } from "@/components/herkunft";
import { Merkliste } from "@/components/lesezeichen";
import { PortfolioAuswahl } from "@/components/portfolio-auswahl";
import { PraesentationSchalter } from "@/components/praesentation-schalter";
import { QuellenSchalter } from "@/components/quellen-schalter";
import { Sprungziel } from "@/components/sprungziel";
import { EbenenNavigation, EbenenReiterzeile, EbenenSymbole, Leiste, NavigationSchalter, NavigationsBaum, type NavEbeneMitText } from "@/components/seitenleiste";
import { fuelle, texte } from "@/i18n";
import { AUSWAHL_OHNE, ladeAuswahl } from "@/lib/auth/auswahl";
import { ansichtStichtag, getKontext } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { sichtbarkeit, sichtbarkeitFuer } from "@/lib/auth/sichtbarkeit";
import { formatDatum, heute } from "@/lib/datum";
import { ARBEITSBEREICHE_LEISTE_COOKIE, LEISTE_SCHMAL_COOKIE, NAVIGATION_STANDARD, REITER_LEISTE_COOKIE, ebenenName, erlaubteEbenen, type ArbeitsbereichSchluessel } from "@/lib/navigation";
import { erlaubteObjektReiter } from "@/lib/objekt-drehscheiben";
import { ArbeitsbereicheNavigation, ImBlick } from "@/components/arbeitsbereiche-leiste";
import { monogramm } from "@/lib/flyout";
import { EbenenSymbolleiste } from "@/components/symbolleiste";
import { PRAESENTATION_COOKIE, PRAESENTATION_RAHMEN } from "@/lib/praesentation";
import { QUELLEN_COOKIE } from "@/lib/quellen";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const kontext = await getKontext();
  const t = texte(kontext.mandant.sprache);
  // Navigation nach Ebenen (eine Liste, dieselben Rechte); „Reiter“ (NEU) oder „Seitenleiste“ stellen sie nur anders dar,
  // „Arbeitsbereiche“ ordnet dieselben Seiten nach der Arbeit (zweite Einteilung in src/lib/navigation.ts)
  const navigationsart = kontext.navigation?.art ?? NAVIGATION_STANDARD;
  const neu = navigationsart === "NEU";
  const arbeitsbereiche = navigationsart === "ARBEITSBEREICHE";
  const pruefeRecht = (b: Parameters<typeof darf>[1], aktion?: "schreiben") => darf(kontext.rechte, b, aktion);
  const ebenen: NavEbeneMitText[] = erlaubteEbenen(pruefeRecht, kontext.rechte, navigationsart).map((e) => ({
    ...e,
    text: ebenenName(t, e.schluessel),
    frage: arbeitsbereiche ? t.navigationArbeitsbereicheFrage[e.schluessel as ArbeitsbereichSchluessel] : undefined,
    reiter: e.reiter.map((r) => ({
      ...r,
      text: r.sammel ? t.navigationSammel[r.sammel] : t.navigation[r.textSchluessel],
      ziele: r.ziele.map((z) => ({ ...z, text: t.navigation[z.textSchluessel] })),
    })),
  }));

  // Portfolio-Auswahl nur für Rollen, die Gesellschaften sehen; nur Portfolios mit sichtbaren Gesellschaften.
  const mitAuswahl = darf(kontext.rechte, "gesellschaften");
  // Auswahl, Portfolios und Branding hängen nicht voneinander ab: in einem Zug laden (läuft bei jeder Seite).
  const sicht = mitAuswahl ? await sichtbarkeit(kontext) : null;
  const [auswahl, portfolios, marke] = await Promise.all([
    mitAuswahl ? ladeAuswahl(kontext) : null,
    mitAuswahl
      ? kontext.db.portfolio.findMany({
          where: sicht && sicht.gesellschaftIds !== "alle" ? { gesellschaften: { some: { id: { in: sicht.gesellschaftIds } } } } : undefined,
          orderBy: { name: "asc" },
          select: { id: true, name: true },
        })
      : [],
    ladeMarke(kontext),
  ]);
  const heuteIso = heute();
  const stand = ansichtStichtag(kontext);
  // Stichtags-Ansicht: Häuser ohne Mieterliste bis zum Stichtag (ihre Mieten sind unbekannt)
  let ohneMieterliste: { anzahl: number; gesamt: number } | null = null;
  if (kontext.standZum && darf(kontext.rechte, "haeuser")) {
    const hausSicht = sichtbarkeitFuer(kontext, "haeuser");
    const where = hausSicht.hausIds === "alle" ? {} : { id: { in: hausSicht.hausIds } };
    const [haeuser, mitListe] = await Promise.all([
      kontext.db.haus.findMany({ where, select: { id: true } }),
      kontext.db.mieterstand.findMany({ where: { art: "VOLLSTAENDIG" }, distinct: ["hausId"], select: { hausId: true } }),
    ]);
    const mit = new Set(mitListe.map((m) => m.hausId));
    ohneMieterliste = { anzahl: haeuser.filter((h) => !mit.has(h.id)).length, gesamt: haeuser.length };
  }
  const design = kontext.design?.art ?? DESIGN_STANDARD;
  const farbschema = kontext.farbschema?.art ?? FARBSCHEMA_STANDARD;
  // Branding des Mandanten: eigene Farbe ersetzt in allen Designs den Akzent (dunkler gerechnet, falls nötig), Logo oben in der Seitenleiste
  const markenStil = markenCss(markenAkzente(marke.farbe), `#${PRAESENTATION_RAHMEN}`, markenAkzente(marke.farbe, "dunkel"));
  const quellenAn = (await cookies()).get(QUELLEN_COOKIE)?.value === "an";
  const leisteSchmal = (await cookies()).get(LEISTE_SCHMAL_COOKIE)?.value === "an";
  // In „Reiter“ ist die schmale Symbolleiste der Standard; „aus“ = breite Ebenenliste
  const reiterSchmal = (await cookies()).get(REITER_LEISTE_COOKIE)?.value !== "aus";
  // In „Arbeitsbereiche“ ist die ausgeklappte Leiste der Standard; „an“ = auf Symbole eingeklappt
  const bereicheSchmal = (await cookies()).get(ARBEITSBEREICHE_LEISTE_COOKIE)?.value === "an";
  const { label: objektLabel, ...objektTexte } = t.objektReiter;
  const objekte = arbeitsbereiche ? { erlaubt: erlaubteObjektReiter(pruefeRecht, kontext.rechte), texte: objektTexte, label: objektLabel } : undefined;
  const tn = t.navigationsart;
  const suchTexte = {
    platzhalter: t.suche.platzhalter,
    kuerzel: t.suche.kuerzel,
    label: t.suche.label,
    alleAnzeigen: t.suche.alleAnzeigen,
    laeuft: t.suche.laeuft,
    keineTreffer: t.suche.keineTreffer,
    arten: t.suche.arten,
    oeffnen: t.suche.oeffnen,
    palette: t.suche.palette,
    paletteHinweis: t.suche.paletteHinweis,
    seiten: t.suche.seiten,
    schliessen: t.suche.schliessen,
  };
  const darfSuchen = darf(kontext.rechte, "suche");
  const praesentationAn = (await cookies()).get(PRAESENTATION_COOKIE)?.value === "an";
  // Globaler Bearbeiten-Schalter: nur mit Schreibrecht in mindestens einem Bereich (nie in „Ansicht als …“)
  const bearbeitenErlaubt = darfBearbeiten(kontext) && !kontext.ansichtAls;
  const bearbeitenAn = bearbeitenErlaubt && (await cookies()).get(BEARBEITEN_COOKIE)?.value === "an";
  const auswahlWert = auswahl?.art === "portfolio" ? auswahl.id : auswahl?.art === "ohne" ? AUSWAHL_OHNE : "";
  const auswahlName = auswahl?.art === "portfolio" ? auswahl.name : auswahl?.art === "ohne" ? t.auswahl.ohne : null;

  const kopf = (
    <div className="shrink-0 px-7 pb-4 pt-4">
      {marke.logoVersion && (
        <div className="mb-3 inline-block rounded bg-white px-2 py-1.5" data-leiste-logo>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/branding/logo?v=${marke.logoVersion}`} alt={marke.name} className="h-8 w-auto max-w-40 object-contain" />
        </div>
      )}
      <div className="text-sm font-semibold">{t.app.titel}</div>
      <div className="mt-1 text-xs text-leiste-neben">{kontext.mandant.name}</div>
    </div>
  );
  const portfolioAuswahl = mitAuswahl && (
    <Suspense>
      <PortfolioAuswahl
        key={auswahlWert}
        aktion={portfolioWaehlen}
        wert={auswahlWert}
        label={t.auswahl.titel}
        optionen={[
          { wert: "", text: t.auswahl.alle },
          ...portfolios.map((p) => ({ wert: p.id, text: p.name })),
          { wert: AUSWAHL_OHNE, text: t.auswahl.ohne },
        ]}
      />
    </Suspense>
  );
  const mandantWahl = kontext.mandanten.length > 1 && (
    <form action={mandantWechseln} className="space-y-1">
      <label htmlFor="mandantId" className="block">{t.konto.mandant}</label>
      <div className="flex gap-1">
        <select
          id="mandantId"
          name="mandantId"
          defaultValue={kontext.mandant.id}
          className="min-w-0 flex-1 rounded bg-slate-800 px-2 py-1 text-slate-100"
        >
          {kontext.mandanten.map((m) => (
            <option key={m.id} value={m.id}>{m.name}</option>
          ))}
        </select>
        <button className="rounded bg-slate-700 px-2 py-1 text-slate-100 hover:bg-slate-600">OK</button>
      </div>
    </form>
  );
  const navigationSchalter = (
    <NavigationSchalter
      art={navigationsart}
      aktion={navigationWaehlen}
      texte={{ schalter: tn.schalter, hinweis: tn.hinweis, NEU: tn.NEU, SEITENLEISTE: tn.SEITENLEISTE, ARBEITSBEREICHE: tn.ARBEITSBEREICHE }}
    />
  );
  const benutzer = (
    <div>
      <div className="text-slate-200">{kontext.benutzer.name}</div>
      <div>{t.rollen[kontext.mandanten.find((m) => m.id === kontext.mandant.id)?.rolle ?? kontext.rolle]}</div>
    </div>
  );
  const abmeldenForm = (
    <form action={abmelden}>
      <button className="hover:text-white">{t.konto.abmelden}</button>
    </form>
  );
  const voll = (
    <>
      {kopf}
      <div data-seitenleiste-mitte className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        {mitAuswahl && <div className="mb-5 px-3">{portfolioAuswahl}</div>}

        {neu ? <EbenenNavigation ebenen={ebenen} /> : <NavigationsBaum ebenen={ebenen} speicher={`navbaum:${kontext.benutzer.id}:${kontext.mandant.id}`} label={tn.baum} />}
        {darfSuchen && <Merkliste texte={{ favoriten: t.lesezeichen.favoriten, zuletzt: t.lesezeichen.zuletzt, keineFavoriten: t.lesezeichen.keineFavoriten }} />}
      </div>

      <div data-seitenleiste-unten className="shrink-0 space-y-3 border-t border-slate-800 px-7 pb-4 pt-4 text-xs text-leiste-neben">
        <SucheKnopf texte={suchTexte} />
        {mandantWahl}
        {navigationSchalter}
        {benutzer}
        {abmeldenForm}
      </div>
    </>
  );
  // Navigation „Arbeitsbereiche“: oben „Im Blick“, darunter die Bereiche als Akkordeon, unten Suche und Konto-Menü
  const bereicheVoll = (
    <>
      {kopf}
      <div data-seitenleiste-mitte className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        {darfSuchen && <ImBlick texte={{ imBlick: tn.imBlick, leer: tn.imBlickLeer, favoriten: t.lesezeichen.favoriten }} />}
        <h2 className="mb-1 px-3 text-[11px] font-semibold uppercase tracking-wide text-leiste-neben">{tn.bereiche}</h2>
        <ArbeitsbereicheNavigation ebenen={ebenen} label={tn.bereiche} />
      </div>
      <div data-seitenleiste-unten className="shrink-0 space-y-3 border-t border-slate-800 px-7 pb-3 pt-3 text-xs text-leiste-neben">
        <SucheKnopf texte={suchTexte} />
        <details data-konto-menue className="group">
          <summary title={tn.konto} className="flex cursor-pointer list-none items-center gap-2 rounded-md py-1 text-sm text-slate-200 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80">
            <CircleUser aria-hidden className="h-4 w-4 shrink-0" />
            <span className="min-w-0 flex-1 truncate">{kontext.benutzer.name}</span>
            <span className="sr-only">{tn.konto}</span>
            <ChevronUp aria-hidden className="h-4 w-4 shrink-0 text-leiste-neben transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" />
          </summary>
          <div className="mt-3 space-y-4">
            {benutzer}
            {portfolioAuswahl}
            {mandantWahl}
            {navigationSchalter}
            {abmeldenForm}
          </div>
        </details>
      </div>
    </>
  );
  // Navigation „Reiter“: schmale Symbolleiste mit Aufklapp-Menü je Ebene; Konto-Menü mit Name, Auswahl, Navigation, Abmelden
  const symbolleiste = (
    <EbenenSymbolleiste
      ebenen={ebenen}
      marke={{
        logo: marke.logoVersion ? `/api/branding/logo?v=${marke.logoVersion}` : undefined,
        monogramm: monogramm(kontext.mandant.name),
        titel: `${t.app.titel} · ${kontext.mandant.name}`,
      }}
      suche={<SucheKnopf texte={suchTexte} schmal />}
      merkliste={darfSuchen}
      texte={{
        symbolleiste: tn.symbolleiste,
        favoriten: t.lesezeichen.favoriten,
        zuletzt: t.lesezeichen.zuletzt,
        keineFavoriten: t.lesezeichen.keineFavoriten,
        keineZuletzt: tn.keineZuletzt,
        konto: tn.konto,
      }}
      konto={
        <div className="space-y-4 px-3 pb-2 text-xs text-leiste-neben" data-konto-menue>
          {benutzer}
          {portfolioAuswahl}
          {mandantWahl}
          {navigationSchalter}
          {abmeldenForm}
        </div>
      }
    />
  );
  // Eingeklappte Seitenleiste (nur in der Navigation „Seitenleiste“): Symbole je Ebene, Suche
  const schmal = (
    <div className="flex min-h-0 flex-1 flex-col items-center gap-3 py-4">
      <Layers role="img" aria-label={`${t.app.titel} · ${kontext.mandant.name}`} className="h-6 w-6 text-slate-300" />
      {/* ohne overflow, damit die Tooltips rechts neben den Symbolen nicht abgeschnitten werden */}
      <div className="flex-1 px-3">
        <EbenenSymbole ebenen={ebenen} />
      </div>
      <SucheKnopf texte={suchTexte} schmal />
    </div>
  );

  return (
    <NavigationAnbieter art={navigationsart} ebenen={ebenen} texte={{ brotkrumen: tn.brotkrumen, fehler: t.zustand }} objekte={objekte}>
    <div id={PRAESENTATION_RAHMEN} data-praesentation={praesentationAn ? "an" : "aus"} data-design={designAttribut(design)} data-farbschema={farbschemaAttribut(farbschema)} data-navigationsart={navigationsart} className="flex min-h-screen flex-col lg:flex-row">
      {markenStil && <style data-marke>{markenStil}</style>}
      <HerleitungSteuerung laedt={t.herleitung.laedt} />
      <a href="#inhalt" className="sr-only z-[60] rounded-md bg-white px-3 py-2 text-sm font-medium text-slate-900 shadow focus:not-sr-only focus:fixed focus:left-4 focus:top-4" data-nicht-drucken>
        {tn.zumInhalt}
      </a>
      {/* Ab 1024 px fest links mit voller Fensterhöhe (nur der mittlere Teil scrollt), darunter Schublade mit Menü-Knopf. */}
      <Leiste
        key={navigationsart}
        voll={arbeitsbereiche ? bereicheVoll : voll}
        schmal={neu ? symbolleiste : schmal}
        einklappbar
        schmalStart={neu ? reiterSchmal : arbeitsbereiche ? bereicheSchmal : leisteSchmal}
        cookie={neu ? REITER_LEISTE_COOKIE : arbeitsbereiche ? ARBEITSBEREICHE_LEISTE_COOKIE : LEISTE_SCHMAL_COOKIE}
        schalterUnten={neu || arbeitsbereiche}
        titel={t.app.titel}
        texte={
          neu || arbeitsbereiche
            ? { einklappen: tn.leisteEinklappen, ausklappen: tn.leisteAusklappen, menue: tn.menue, menueSchliessen: tn.menueSchliessen }
            : { einklappen: tn.einklappen, ausklappen: tn.ausklappen, menue: tn.menue, menueSchliessen: tn.menueSchliessen }
        }
      />
      {/* Befehlspalette (Strg K): Seiten immer, Datensätze nur mit Recht „Suche“ */}
      <Befehlspalette texte={suchTexte} ebenen={ebenen} datensaetze={darfSuchen} />

      <main id="inhalt" tabIndex={-1} data-quellen={quellenAn ? "an" : "aus"} data-bearbeiten={bearbeitenAn ? "an" : "aus"} className="min-w-0 flex-1 p-4 outline-none sm:p-6 lg:p-8">
        <BearbeitenModus an={bearbeitenAn} darf={bearbeitenErlaubt} stand={!!kontext.standZum} texte={bearbeitenTexte(t)}>
        {/* Werkzeugleiste: links der Stichtag, rechts die Aktionen */}
        <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-3" data-nicht-drucken data-kopfleiste>
          <StandAuswahl
            aktion={standWaehlen}
            wert={stand}
            heute={heuteIso}
            aktiv={!!kontext.standZum}
            schnell={standSchnellwahl(heuteIso).map((x) => ({ datum: x.datum, text: formatDatum(x.datum, kontext.mandant.sprache), titel: t.stand.schnell[x.art] }))}
            vergleich={darf(kontext.rechte, "uebersicht") ? "/stichtagsvergleich" : undefined}
            texte={{
              label: t.stand.label,
              heute: t.stand.heute,
              hinweis: t.stand.hinweis,
              menue: t.stand.menue,
              datum: t.stand.datum,
              vergleich: t.stand.vergleichLink,
              gewaehlt: kontext.standZum ? formatDatum(kontext.standZum, kontext.mandant.sprache) : undefined,
            }}
          />
          <div className="ml-auto flex flex-wrap items-center gap-2 sm:justify-end">
            <div className="flex flex-wrap items-center gap-2" data-werkzeugleiste>
              {darf(kontext.rechte, "einspielen", "schreiben") && <EinspielenKnopf texte={{ knopf: t.einspielen.knopf, ...t.einspielen.seitenleiste }} />}
              <ExportLeiste
                texte={{
                  exportieren: t.export.exportieren,
                  excel: t.export.excel,
                  pdf: t.export.pdf,
                  excelTitel: t.export.excelTitel,
                  pdfTitel: t.export.pdfTitel,
                  laeuft: t.export.laeuft,
                  klassisch: { ...t.export.klassisch },
                  monat: t.allgemein.monat,
                  jahr: t.allgemein.jahr,
                  glossar: glossarKurz(t),
                  auswahl: { ...t.exportAuswahl, regeln: { ...t.exportAuswahl.regeln } },
                }}
                kopf={{ mandant: kontext.mandant.name, benutzer: kontext.benutzer.name, sprache: kontext.mandant.sprache, standZum: kontext.standZum ?? null }}
                ki={{ erlaubt: darf(kontext.rechte, "kiAssistent") }}
              />
              <QuellenSchalter an={quellenAn} texte={{ schalter: t.quellen.schalter, an: t.quellen.an, aus: t.quellen.aus, hinweis: t.quellen.hinweis }} />
              {bearbeitenErlaubt && <BearbeitenSchalter />}
            </div>
            <PraesentationSchalter an={praesentationAn} texte={{ schalter: t.praesentation.schalter, starten: t.praesentation.starten, beenden: t.praesentation.beenden }} />
            <ThemeSchalter
              design={design}
              farbschema={farbschema}
              designAktion={designWaehlen}
              farbschemaAktion={farbschemaWaehlen}
              texte={{
                knopf: t.theme.knopf,
                hinweis: t.theme.hinweis,
                design: t.design.schalter,
                designs: {
                  KLASSISCH: { name: t.design.KLASSISCH, untertitel: t.design.untertitel.KLASSISCH },
                  MODERN: { name: t.design.MODERN, untertitel: t.design.untertitel.MODERN },
                  WARM: { name: t.design.WARM, untertitel: t.design.untertitel.WARM },
                },
                farbschema: t.farbschema.schalter,
                farbschemata: {
                  HELL: { name: t.farbschema.HELL, tipp: t.farbschema.tipp.HELL },
                  DUNKEL: { name: t.farbschema.DUNKEL, tipp: t.farbschema.tipp.DUNKEL },
                  AUTOMATISCH: { name: t.farbschema.kurzAutomatisch, tipp: t.farbschema.tipp.AUTOMATISCH },
                },
              }}
            />
          </div>
        </div>
        {kontext.standZum && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900" data-stand-banner>
            <span>
              <span className="font-semibold">{fuelle(t.stand.banner, { datum: formatDatum(kontext.standZum, kontext.mandant.sprache) })}</span> {t.stand.bannerText}
              {ohneMieterliste && ohneMieterliste.anzahl > 0 && <span data-stand-mieten> {fuelle(t.stand.mietenFehlen, ohneMieterliste)}</span>} <span className="text-amber-800/80">{t.stand.listenHinweis}</span>
            </span>
            <form action={standWaehlen} data-nicht-drucken>
              <input type="hidden" name="schnell" value={heuteIso} />
              <input type="hidden" name="zurueck" value="/" />
              <button className="rounded-md bg-white px-3 py-1 text-sm font-medium text-amber-900 ring-1 ring-amber-300 ring-inset hover:bg-amber-100">{t.stand.zurueck}</button>
            </form>
          </div>
        )}
        {kontext.ansichtAls && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900" data-ansicht-als data-nicht-drucken>
            <span>{fuelle(t.rechte.ansichtAktiv, { name: kontext.ansichtAls.name, email: kontext.ansichtAls.email })}</span>
            <form action={ansichtBeenden}>
              <button className="rounded-md bg-white px-3 py-1 text-sm font-medium text-amber-900 ring-1 ring-amber-300 ring-inset hover:bg-amber-100">{t.rechte.ansichtBeenden}</button>
            </form>
          </div>
        )}
        {kontext.umfang.hinweise.length > 0 && (
          <div className="mb-4 rounded-lg border border-sky-200 bg-sky-50 px-4 py-2 text-sm text-sky-900" data-ausschnitt-hinweis>
            <span className="font-semibold">{t.rechte.ausschnitt.hinweis}</span>{" "}
            {kontext.umfang.hinweise.map((h) => fuelle(t.rechte.ausschnitt.hinweisTeil, { bereich: t.rechte.bereiche[h.bereich], ziele: h.ziele.join(", ") })).join("; ")}. {t.rechte.ausschnitt.hinweisSummen}
          </div>
        )}
        {(neu || arbeitsbereiche) && (
          <div className="mb-6">
            <EbenenReiterzeile ebenen={ebenen} unterseitenText={tn.unterseiten} />
          </div>
        )}
        {/* Zurück zum Herkunftsort und Pfad der letzten Stationen (nur im Browser-Tab gemerkt) */}
        <Suspense>
          <Herkunft
            schluessel={`${kontext.benutzer.id}:${kontext.mandant.id}`}
            texte={{ ...t.herkunft, arten: t.lesezeichen.arten }}
          />
        </Suspense>
        <div className="druckkopf mb-4 border-b border-slate-300 pb-2 text-xs text-slate-600">
          {fuelle(t.export.druckkopf, { datum: formatDatum(heuteIso, kontext.mandant.sprache), mandant: kontext.mandant.name })}{" "}
          {kontext.standZum && <span data-stand-druck>{fuelle(t.stand.banner, { datum: formatDatum(kontext.standZum, kontext.mandant.sprache) })} </span>}
          <span data-ansicht>{auswahlName ?? t.auswahl.alle}</span>
        </div>
        {auswahlName && (
          <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg bg-sky-50 px-4 py-2 text-sm text-sky-900">
            <span>{fuelle(t.auswahl.hinweis, { name: auswahlName })}</span>
            <form action={portfolioWaehlen}>
              <input type="hidden" name="portfolio" value="" />
              <input type="hidden" name="zurueck" value="/" />
              <button className="font-medium underline">{t.auswahl.zuruecksetzen}</button>
            </form>
          </div>
        )}
        {children}
        <Sprungziel />
        </BearbeitenModus>
      </main>
    </div>
    </NavigationAnbieter>
  );
}
