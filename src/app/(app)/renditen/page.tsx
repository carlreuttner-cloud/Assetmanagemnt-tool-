import Link from "next/link";
import { ExportDaten } from "@/components/export-daten";
import { exportRenditen, type RenditeExportZeile } from "@/lib/export/seiten/renditen";
import { exportKopf } from "@/lib/export/seiten/kopf";
import type { ReactNode } from "react";
import { Begriff, Glossar, MitHerleitung, Unbekannt } from "@/components/herleitung";
import { Seitennavigation } from "@/components/seitennavigation";
import { Kachel, Kacheln, Karte, Leer, Seitenkopf, Tabelle, knopfKlasse, rechts } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { bereichsSicht } from "@/lib/auth/auswahl";
import { ansichtStichtag, pruefeZugriff } from "@/lib/auth/kontext";
import { herleitungenBeimAufklappen } from "@/lib/herleitung-anfrage";
import { idFilter } from "@/lib/auth/sichtbarkeit";
import { isoDatum } from "@/lib/datum";
import { formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import type { Bewegung } from "@/lib/kapitalkonto";
import { rendite, renditeInklNav, type Rendite, type RenditeInklNav } from "@/lib/rendite";
import { ladeNavJeGesellschaft } from "@/lib/daten/gebuehren";
import type { Decimal } from "@/lib/geld";
import { seitenweise, seitenweiseGruppen, sortiereNach, zahlWert, type Spalten } from "@/lib/seiten";

/** Teil einer Rendite inkl. NAV: Zahlungen und heutiger NAV-Anteil (null = unbekannt). */
type Anteil = { name: string; bewegungen: Bewegung[]; navAnteil: Decimal | null; grund: string | null };
type InklNav = { wert: RenditeInklNav; fehlen: Anteil[]; anteile: Anteil[] } | { wert: null; fehlen: Anteil[]; anteile: Anteil[] };

/** Eine Tabellenzeile mit ihren Werten (für Anzeige und Sortierung auf dem Server). */
type Zeile = { name: string; r: Rendite; n: InklNav };

export default async function RenditenSeite({ searchParams }: PageProps<"/renditen">) {
  const sp = await searchParams;
  const suche = typeof sp.q === "string" ? sp.q.trim() : "";
  const kontext = await pruefeZugriff("gesellschaften");
  await herleitungenBeimAufklappen();
  const t = texte(kontext.mandant.sprache);
  const tr = t.renditen;
  const f = formatierer(kontext.mandant);
  const stichtag = ansichtStichtag(kontext);
  const vorjahr = Number(stichtag.slice(0, 4)) - 1;
  const sicht = await bereichsSicht(kontext);
  const gesellschaften = (
    await kontext.db.gesellschaft.findMany({
      where: { id: idFilter(sicht.gesellschaftIds) },
      orderBy: { name: "asc" },
      select: { id: true, name: true, gesellschafter: { orderBy: { name: "asc" }, select: { id: true, name: true, beteiligungProzent: true, bewegungen: { select: { art: true, datum: true, betrag: true } } } } },
    })
  )
    .filter((g) => g.gesellschafter.length > 0)
    .map((g) => ({
      ...g,
      gesellschafter: g.gesellschafter.map((gs) => ({
        id: gs.id,
        name: gs.name,
        beteiligung: gs.beteiligungProzent === null ? null : dezimal(gs.beteiligungProzent),
        bewegungen: gs.bewegungen.map((b): Bewegung => ({ art: b.art, datum: isoDatum(b.datum), betrag: dezimal(b.betrag) })),
      })),
    }));
  const navs = await ladeNavJeGesellschaft(kontext, stichtag);
  const navGrund = (gid: string) => {
    const n = navs.get(gid);
    if (!n) return tr.navGruende.keineDaten;
    if (n.nav !== null) return null;
    return fuelle(tr.navGruende.luecke, { luecken: n.luecken.filter((l) => l.art !== "liquideMittel").map((l) => l.bezug ?? "").join(", ") });
  };
  // Anteil je Gesellschafter: NAV der Gesellschaft × Beteiligung
  const anteilVon = (g: (typeof gesellschaften)[number], gs: (typeof gesellschaften)[number]["gesellschafter"][number]): Anteil => {
    const nav = navs.get(g.id)?.nav ?? null;
    const grund = navGrund(g.id) ?? (gs.beteiligung === null ? tr.navGruende.beteiligung : null);
    return { name: g.name, bewegungen: gs.bewegungen, navAnteil: nav !== null && gs.beteiligung !== null ? nav.times(gs.beteiligung).dividedBy(100) : null, grund };
  };
  const gesamtAnteil = (g: (typeof gesellschaften)[number]): Anteil => {
    const nav = navs.get(g.id)?.nav ?? null;
    return { name: g.name, bewegungen: g.gesellschafter.flatMap((gs) => gs.bewegungen), navAnteil: nav, grund: navGrund(g.id) };
  };
  /** Rendite inkl. NAV über bekannte Anteile; Anteile mit unbekanntem NAV fehlen und werden genannt. */
  const inklNav = (anteile: Anteil[]): InklNav => {
    const bekannt = anteile.filter((a) => a.navAnteil !== null);
    const fehlen = anteile.filter((a) => a.navAnteil === null);
    if (bekannt.length === 0) return { wert: null, fehlen, anteile };
    const summe = bekannt.reduce((x, a) => x.plus(a.navAnteil!.isNegative() ? 0 : a.navAnteil!), dezimal(0));
    return { wert: renditeInklNav(bekannt.flatMap((a) => a.bewegungen), stichtag, summe), fehlen, anteile: bekannt };
  };

  const alle = gesellschaften.flatMap((g) => g.gesellschafter.flatMap((gs) => gs.bewegungen));
  const portfolio = rendite(alle, stichtag);
  const portfolioNav = inklNav(gesellschaften.map(gesamtAnteil));
  const investoren = new Map<string, { bewegungen: Bewegung[]; gesellschaften: string[]; anteile: Anteil[] }>();
  for (const g of gesellschaften)
    for (const gs of g.gesellschafter) {
      const i = investoren.get(gs.name) ?? { bewegungen: [], gesellschaften: [], anteile: [] };
      i.bewegungen.push(...gs.bewegungen);
      i.gesellschaften.push(g.name);
      i.anteile.push(anteilVon(g, gs));
      investoren.set(gs.name, i);
    }

  const zeitraum = (r: Rendite) => (r.ersteZahlung && r.letzteZahlung ? fuelle(tr.zeitraum, { von: f.datum(r.ersteZahlung), bis: f.datum(r.letzteZahlung), anzahl: r.anzahl }) : undefined);
  const fehlt = (r: Rendite) => (r.ohneDatum > 0 ? [fuelle(tr.ohneDatum, { anzahl: r.ohneDatum })] : undefined);
  const irrWert = (r: Rendite): ReactNode =>
    r.irr === null ? (
      // Ohne Rückfluss gibt es keinen realisierten IRR; das ist keine Datenlücke.
      r.irrGrund === "keinRueckfluss" || r.irrGrund === "keineLoesung" ? (
        <span className="text-xs italic text-slate-500">{tr.irrGruende[r.irrGrund]}</span>
      ) : (
        <Unbekannt t={t} grund={tr.irrGruende[r.irrGrund!]} />
      )
    ) : (
      <MitHerleitung
        wert={<span className={r.irr.isNegative() ? "text-red-700" : undefined}>{f.prozent(r.irr, 2)}</span>}
        herleitung={{ berechnung: tr.herleitungIrr, werte: [[tr.spalten.einlagen, f.betragGanz(r.einlagen)], [tr.spalten.rueckfluesse, f.betragGanz(r.rueckfluesse)]], stichtag: zeitraum(r), fehlt: fehlt(r) }}
        t={t}
        ausrichtung="rechts"
      />
    );
  const multipleWert = (r: Rendite): ReactNode =>
    r.multiple === null ? (
      <Unbekannt t={t} />
    ) : (
      <MitHerleitung
        wert={`${f.faktor(r.multiple, 2)}×`}
        herleitung={{ berechnung: tr.herleitungMultiple, werte: [[tr.rueckzahlungen, f.betragGanz(r.rueckzahlungen)], [tr.ausschuettungen, f.betragGanz(r.ausschuettungen)], [tr.spalten.einlagen, f.betragGanz(r.einlagen)]], fehlt: fehlt(r) }}
        t={t}
        ausrichtung="rechts"
      />
    );
  const navHerleitung = (n: InklNav & { wert: RenditeInklNav }, art: "irr" | "multiple") => ({
    berechnung: art === "irr" ? tr.herleitungIrrNav : tr.herleitungMultipleNav,
    werte: [
      ...n.anteile.map((a): [string, string] => [
        fuelle(tr.navAnteil, { name: a.name }),
        a.navAnteil!.isNegative() ? fuelle(tr.navNegativ, { betrag: f.betragGanz(a.navAnteil!) }) : f.betragGanz(a.navAnteil!),
      ]),
      [tr.restwert, f.betragGanz(n.wert.restwert)] as [string, string],
    ],
    stichtag: f.datum(n.wert.stichtag),
    quelle: tr.navQuelle,
    fehlt: n.fehlen.length > 0 ? n.fehlen.map((a) => `${a.name}: ${a.grund ?? t.allgemein.unbekannt}`) : undefined,
    hinweis: tr.navHinweis,
  });
  const navMarke = (n: InklNav) => (n.fehlen.length > 0 && n.wert ? <span className="ml-1 text-[10px] uppercase text-amber-700">{tr.teilweise}</span> : null);
  const irrNavWert = (n: InklNav): ReactNode => {
    if (!n.wert) return <Unbekannt t={t} grund={n.fehlen.map((a) => a.grund).filter(Boolean).join("; ") || undefined} />;
    const w = n.wert;
    if (w.irr === null) return <Unbekannt t={t} grund={tr.irrGruende[w.irrGrund!]} />;
    return (
      <MitHerleitung
        wert={
          <>
            <span className={w.irr.isNegative() ? "text-red-700" : undefined}>{f.prozent(w.irr, 2)}</span>
            {navMarke(n)}
          </>
        }
        herleitung={navHerleitung(n as InklNav & { wert: RenditeInklNav }, "irr")}
        t={t}
        ausrichtung="rechts"
      />
    );
  };
  const multipleNavWert = (n: InklNav): ReactNode => {
    if (!n.wert) return <Unbekannt t={t} grund={n.fehlen.map((a) => a.grund).filter(Boolean).join("; ") || undefined} />;
    if (n.wert.multiple === null) return <Unbekannt t={t} />;
    return (
      <MitHerleitung
        wert={
          <>
            {`${f.faktor(n.wert.multiple, 2)}×`}
            {navMarke(n)}
          </>
        }
        herleitung={navHerleitung(n as InklNav & { wert: RenditeInklNav }, "multiple")}
        t={t}
        ausrichtung="rechts"
      />
    );
  };
  const cocQuote = (r: Rendite) => r.cashOnCash.find((c) => c.jahr === vorjahr)?.quote ?? null;
  const cocWert = (r: Rendite): ReactNode => {
    const j = r.cashOnCash.find((c) => c.jahr === vorjahr);
    if (!j || j.quote === null) return <Unbekannt t={t} />;
    return (
      <MitHerleitung
        wert={f.prozent(j.quote, 1)}
        herleitung={{ berechnung: tr.herleitungCoc, werte: r.cashOnCash.map((c) => [String(c.jahr), c.quote === null ? t.allgemein.unbekannt : `${f.prozent(c.quote, 1)} (${f.betragGanz(c.ausschuettungen)} ÷ ${f.betragGanz(c.kapital)})`]), fehlt: fehlt(r) }}
        t={t}
        ausrichtung="rechts"
      />
    );
  };
  const kopf = (erste: ReactNode) => (
    <thead>
      <tr>
        <th>{erste}</th>
        <th className={rechts}>{tr.spalten.einlagen}</th>
        <th className={rechts}>{tr.spalten.rueckfluesse}</th>
        <th className={rechts}>
          <Begriff k="EkMultiple" t={t}>{tr.spalten.multiple}</Begriff>
        </th>
        <th className={rechts}>
          <Begriff k="InklNav" t={t}>{tr.spalten.multipleNav}</Begriff>
        </th>
        <th className={rechts}>
          <Begriff k="IRR" t={t}>{tr.spalten.irr}</Begriff>
        </th>
        <th className={rechts}>
          <Begriff k="InklNav" t={t}>{tr.spalten.irrNav}</Begriff>
        </th>
        <th className={rechts}>
          <Begriff k="CashOnCash" t={t}>{fuelle(tr.spalten.coc, { jahr: vorjahr })}</Begriff>
        </th>
      </tr>
    </thead>
  );
  const zeile = (name: ReactNode, { r, n }: Zeile, schluessel: string, attr: Record<string, string>, fett = false) => (
    <tr key={schluessel} {...attr} className={fett ? "font-semibold" : undefined}>
      <td>
        {name}
        {(zeitraum(r) || r.ohneDatum > 0) && (
          <div className="text-xs font-normal text-slate-500">
            {zeitraum(r)}
            {r.ohneDatum > 0 && <span className="text-amber-700"> · {fuelle(tr.ohneDatum, { anzahl: r.ohneDatum })}</span>}
          </div>
        )}
      </td>
      <td className={rechts}>{f.betragGanz(r.einlagen)}</td>
      <td className={rechts}>{f.betragGanz(r.rueckfluesse)}</td>
      <td className={rechts} data-sortwert={r.multiple?.toFixed(4) ?? ""}>{multipleWert(r)}</td>
      <td className={rechts} data-sortwert={n.wert?.multiple?.toFixed(4) ?? ""}>{multipleNavWert(n)}</td>
      <td className={rechts} data-sortwert={r.irr?.toFixed(4) ?? ""}>{irrWert(r)}</td>
      <td className={rechts} data-sortwert={n.wert?.irr?.toFixed(4) ?? ""}>{irrNavWert(n)}</td>
      <td className={rechts} data-sortwert={zahlWert(cocQuote(r)) ?? ""}>{cocWert(r)}</td>
    </tr>
  );

  // Seitenweise Tabellen (100 je Seite): sortiert und gefiltert auf dem Server über alle Einträge
  const spalten: Spalten<Zeile> = [
    (z) => z.name,
    (z) => zahlWert(z.r.einlagen),
    (z) => zahlWert(z.r.rueckfluesse),
    (z) => zahlWert(z.r.multiple),
    (z) => zahlWert(z.n.wert?.multiple),
    (z) => zahlWert(z.r.irr),
    (z) => zahlWert(z.n.wert?.irr),
    (z) => zahlWert(cocQuote(z.r)),
  ];
  const passt = (...namen: string[]) => !suche || namen.some((x) => x.toLocaleLowerCase("de").includes(suche.toLocaleLowerCase("de")));
  const gesellschaftZeilen = gesellschaften
    .map((g) => {
      const kinder = g.gesellschafter.filter((gs) => passt(g.name, gs.name));
      return {
        g,
        name: g.name,
        r: rendite(g.gesellschafter.flatMap((gs) => gs.bewegungen), stichtag),
        n: inklNav([gesamtAnteil(g)]),
        kinder: kinder.map((gs) => ({ gs, name: gs.name, r: rendite(gs.bewegungen, stichtag), n: inklNav([anteilVon(g, gs)]) })),
      };
    })
    .filter((z) => z.kinder.length > 0);
  const investorZeilen = [...investoren.entries()]
    .sort(([a], [b]) => a.localeCompare(b, "de"))
    .filter(([name, i]) => passt(name, ...i.gesellschaften))
    .map(([name, i]) => ({ name, i, r: rendite(i.bewegungen, stichtag), n: inklNav(i.anteile) }));
  const seiteGes = seitenweiseGruppen(gesellschaftZeilen, sp, spalten, (z) => 1 + z.kinder.length);
  const seiteInv = seitenweise(investorZeilen, sp, spalten, undefined, "inv");

  const exportZeile = (name: string, { r, n }: Zeile, unter?: string): RenditeExportZeile => ({
    name,
    unter,
    r,
    nav: n.wert,
    fehlen: n.fehlen.length,
    gruende: n.fehlen.map((a) => `${a.name}: ${a.grund ?? t.allgemein.unbekannt}`).join("; "),
    coc: cocQuote(r),
  });

  return (
    <div className="max-w-7xl space-y-6">
      {gesellschaften.length > 0 && (
        <ExportDaten
          modell={() =>
          exportRenditen(
            {
              gesellschaften: gesellschaftZeilen.map((z) => ({
                gesamt: exportZeile(z.name, z),
                kinder: z.kinder.map((k) => exportZeile(k.name, k)),
                vollstaendig: z.kinder.length === z.g.gesellschafter.length,
              })),
              investoren: investorZeilen.map((z) => exportZeile(z.name, z, z.i.gesellschaften.join(", "))),
              portfolio: exportZeile(t.export.seiten.renditenExport.portfolio, { name: "", r: portfolio, n: portfolioNav }),
              vorjahr,
              suche,
            },
            exportKopf(kontext),
            t,
            f,
          )}
        />
      )}
      <Seitenkopf titel={t.navigation.renditen} beschreibung={t.seiten.renditen} />
      <p className="text-sm text-slate-600">{tr.hinweis}</p>
      {gesellschaften.length === 0 ? (
        <Leer>{tr.keine}</Leer>
      ) : (
        <>
          <Kacheln>
            <Kachel titel={<Begriff k="IRR" t={t}>{tr.kacheln.irr}</Begriff>} wert={irrWert(portfolio)} unter={tr.ohneRestwert} />
            <Kachel
              titel={<Begriff k="InklNav" t={t}>{tr.kacheln.irrNav}</Begriff>}
              wert={irrNavWert(portfolioNav)}
              unter={portfolioNav.fehlen.length > 0 ? fuelle(tr.ohneGesellschaften, { anzahl: portfolioNav.fehlen.length }) : tr.mitRestwert}
              ton={portfolioNav.fehlen.length > 0 ? "warnung" : undefined}
            />
            <Kachel titel={<Begriff k="EkMultiple" t={t}>{tr.kacheln.multiple}</Begriff>} wert={multipleWert(portfolio)} unter={portfolio.ohneDatum > 0 ? fuelle(tr.ohneDatum, { anzahl: portfolio.ohneDatum }) : tr.ohneRestwertKurz} ton={portfolio.ohneDatum > 0 ? "warnung" : undefined} />
            <Kachel titel={<Begriff k="InklNav" t={t}>{tr.kacheln.multipleNav}</Begriff>} wert={multipleNavWert(portfolioNav)} unter={tr.mitRestwert} />
            <Kachel titel={tr.kacheln.einlagen} wert={f.betragGanz(portfolio.einlagen)} />
            <Kachel titel={tr.kacheln.rueckfluesse} wert={f.betragGanz(portfolio.rueckfluesse)} unter={`${tr.rueckzahlungen} ${f.betragGanz(portfolio.rueckzahlungen)} · ${tr.ausschuettungen} ${f.betragGanz(portfolio.ausschuettungen)}`} />
          </Kacheln>

          <form action="/renditen" className="flex flex-wrap items-end gap-2 text-sm">
            <input name="q" defaultValue={suche} placeholder={tr.suche} aria-label={tr.suche} className="w-72 rounded-md border border-slate-300 bg-white px-2.5 py-1.5" />
            <button className={knopfKlasse("sekundaer")}>{tr.filtern}</button>
            {suche && (
              <Link href="/renditen" className="px-1 text-sm text-slate-600 hover:underline">
                {tr.zuruecksetzen}
              </Link>
            )}
          </form>
          {suche && <p className="-mt-3 text-xs text-slate-500">{fuelle(tr.treffer, { gesellschaften: gesellschaftZeilen.length, investoren: investorZeilen.length, suche })}</p>}

          <Karte titel={tr.jeGesellschaft}>
            <p className="-mt-2 mb-3 text-xs text-slate-500">{tr.seitenHinweis}</p>
            {gesellschaftZeilen.length === 0 ? (
              <Leer>{tr.keineTreffer}</Leer>
            ) : (
              <>
                <Tabelle seite={seiteGes}>
                  {kopf(tr.spalten.gesellschaft)}
                  <tbody>
                    {seiteGes.zeilen.flatMap((z) => [
                      zeile(
                        <Link href={`/gesellschaften/${z.g.id}/gesellschafter`} className="hover:underline">
                          {z.g.name}
                        </Link>,
                        z,
                        z.g.id,
                        { "data-rendite-gesellschaft": z.g.name },
                        true,
                      ),
                      ...sortiereNach(z.kinder, seiteGes.sortierung, spalten).map((k) =>
                        zeile(<span className="pl-4">{k.gs.name}</span>, k, k.gs.id, { "data-rendite-gesellschafter": k.gs.name, "data-sortierung-anhang": "" }),
                      ),
                    ])}
                  </tbody>
                </Tabelle>
                <Seitennavigation seite={seiteGes} pfad="/renditen" sp={sp} t={t} f={f} />
              </>
            )}
          </Karte>

          <Karte titel={tr.jeInvestor}>
            <p className="-mt-2 mb-3 text-xs text-slate-500">{tr.jeInvestorHinweis}</p>
            {investorZeilen.length === 0 ? (
              <Leer>{tr.keineTreffer}</Leer>
            ) : (
              <>
                <Tabelle seite={seiteInv}>
                  {kopf(tr.spalten.investor)}
                  <tbody>
                    {seiteInv.zeilen.map((z) =>
                      zeile(
                        <>
                          {z.name}
                          <div className="text-xs font-normal text-slate-500">{z.i.gesellschaften.join(", ")}</div>
                        </>,
                        z,
                        z.name,
                        { "data-rendite-investor": z.name },
                      ),
                    )}
                  </tbody>
                </Tabelle>
                <Seitennavigation seite={seiteInv} pfad="/renditen" sp={sp} t={t} f={f} />
              </>
            )}
          </Karte>
        </>
      )}
      <Glossar begriffe={["IRR", "EkMultiple", "Realisiert", "InklNav", "NAV", "Rueckfluss", "CashOnCash", "Kapitalsaldo"]} t={t} />
    </div>
  );
}
