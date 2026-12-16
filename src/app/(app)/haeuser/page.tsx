import Link from "next/link";
import { Bearbeitbar } from "@/components/bearbeitbar";
import { bearbeitenRechte, ladeWertquellen } from "@/lib/daten/bearbeiten";
import { AuswahlFilter, FilterZeile } from "@/components/auswahl-filter";
import { Begriff, Kennzahl } from "@/components/herleitung";
import { LeerstandZelle, NutzungsartPunkt } from "@/components/nutzungsart";
import { KnopfLink, Leer, MieteZelle, Reiter, Seitenkopf, Tabelle, rechts } from "@/components/ui";
import { fuelle, texte, type Texte } from "@/i18n";
import { zaehleVerkaufte } from "@/lib/daten/verkaeufe";
import { ansichtStichtag, pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { ladeHausverwaltungen, ladeZuordnungen, passtZuHv, verwaltungJeHaus } from "@/lib/daten/hausverwaltung";
import { erlaubt, ladeRechengrundlage } from "@/lib/daten/portfolio";
import { formatierer, type Formatierer } from "@/lib/format";
import { addiere, hausKennzahlen, kennzahlenAus, leereSummen, type Kennzahlen, type Summen } from "@/lib/kennzahlen";
import { NUTZUNGSARTEN, nutzungsartAus, type Nutzungsart } from "@/lib/nutzungsart";
import { hvOptionen } from "../hausverwaltungen/ton";
import { ExportDaten } from "@/components/export-daten";
import { exportHaeuser } from "@/lib/export/seiten/bestand";
import { exportKopf } from "@/lib/export/seiten/kopf";

export default async function HaeuserSeite({ searchParams }: PageProps<"/haeuser">) {
  const { gesellschaft, art: artParam, hv: hvParam, sort: sortParam } = await searchParams;
  const hv = typeof hvParam === "string" && hvParam ? hvParam : undefined;
  const sort = sortParam === "hv" ? "hv" : undefined;
  const art = nutzungsartAus(artParam);
  const kontext = await pruefeZugriff("haeuser");
  const t = texte(kontext.mandant.sprache);
  const f = formatierer(kontext.mandant);
  const stichtag = ansichtStichtag(kontext);
  const filter = typeof gesellschaft === "string" && gesellschaft ? gesellschaft : undefined;

  const grundlage = await ladeRechengrundlage(kontext, { bereich: true });
  const verkaufte = await zaehleVerkaufte(kontext, { gesellschaftId: filter });
  const [haeuser, gesellschaften, zuordnungen, verwaltungen] = await Promise.all([
    kontext.db.haus.findMany({
      where: { id: erlaubt(grundlage.sicht.hausIds), gesellschaftId: filter },
      orderBy: [{ ort: "asc" }, { bezeichnung: "asc" }],
      include: { gesellschaft: { select: { name: true } } },
    }),
    kontext.db.gesellschaft.findMany({
      where: { id: erlaubt(grundlage.sicht.gesellschaftIds) },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    ladeZuordnungen(kontext),
    ladeHausverwaltungen(kontext),
  ]);
  const hvJeHaus = verwaltungJeHaus(zuordnungen, stichtag);
  const { kredite, referenzwerte } = grundlage;
  const daten = new Map(grundlage.haeuser.map((h) => [h.id, h]));
  const zeilen = haeuser
    .map((h) => ({ h, k: hausKennzahlen(daten.get(h.id)!, kredite, referenzwerte, stichtag) }))
    // Filter Nutzungsart: nur Häuser, die Einheiten dieser Art haben
    .filter((z) => !art || z.k.nachArt[art].einheiten > 0)
    .filter((z) => passtZuHv(hv, hvJeHaus.get(z.h.id)));
  // Sortierung nach Hausverwaltung: Häuser ohne Hausverwaltung zuletzt
  if (sort === "hv") zeilen.sort((a, b) => (hvJeHaus.get(a.h.id)?.name ?? "\uffff").localeCompare(hvJeHaus.get(b.h.id)?.name ?? "\uffff", "de") || a.h.bezeichnung.localeCompare(b.h.bezeichnung, "de"));
  // Bearbeiten-Modus (Grundregel 3)
  const qHaus = await ladeWertquellen(kontext, "Haus", zeilen.map((z) => z.h.id));
  const hb = (id: string) => ({ tabelle: "Haus" as const, id, darf: bearbeitenRechte(kontext).haeuser, quellen: qHaus, t, f });
  const href = (werte: { gesellschaft?: string; art?: Nutzungsart; hv?: string; sort?: string }) => {
    const p = new URLSearchParams();
    for (const [k, w] of Object.entries(werte)) if (w) p.set(k, w);
    const q = p.toString();
    return q ? `/haeuser?${q}` : "/haeuser";
  };
  const aktuell = { gesellschaft: filter, art, hv, sort };
  const th = t.hausverwaltungen;
  // Summenzeile: Häuser plus anteilige Kredite (über die Häuser summiert)
  const summe = kennzahlenAus(zeilen.reduce<Summen>((s, z) => addiere(s, z.k), leereSummen()));
  const schreiben = darf(kontext.rechte, "haeuser", "schreiben");
  const tk = t.kennzahlen;

  // Excel-Export (Layout „Klassisch“): dieselben Kennzahlen je Haus, gruppiert nach Gesellschaft
  const exportModell = () =>
    exportHaeuser(
    [...zeilen]
      .sort((a, b) => a.h.gesellschaft.name.localeCompare(b.h.gesellschaft.name, "de"))
      .map(({ h, k }) => ({
        name: h.bezeichnung,
        gruppe: { id: h.gesellschaftId, name: h.gesellschaft.name },
        k,
        herleitung: [[h.plz, h.ort].filter(Boolean).join(" "), hvJeHaus.get(h.id) ? `${th.kurz}: ${hvJeHaus.get(h.id)!.name}` : ""].filter(Boolean).join(" · "),
      })),
    [filter ? (gesellschaften.find((g) => g.id === filter)?.name ?? "") : "", art ? t.nutzungsarten[art] : "", hv ? (hv === "ohne" ? th.ohne : (verwaltungen.find((v) => v.id === hv)?.name ?? "")) : ""].filter(Boolean),
    exportKopf(kontext),
    t,
    f,
  );

  return (
    <div>
      <ExportDaten modell={exportModell} />
      <Seitenkopf
        titel={t.haeuser.titel}
        beschreibung={t.seiten.haeuser}
        aktionen={schreiben && <KnopfLink href={`/haeuser/neu${filter ? `?gesellschaft=${filter}` : ""}`} art="primaer">{t.haeuser.neu}</KnopfLink>}
      />
      {verkaufte > 0 && (
        <p className="-mt-2 mb-4 text-sm text-slate-600" data-verkaufte-hinweis>
          {verkaufte === 1 ? t.verkauf.hinweisListeEins : fuelle(t.verkauf.hinweisListe, { anzahl: verkaufte })}{" "}
          <Link href={`/verkaufte-haeuser${filter ? `?g=${filter}` : ""}`} className="text-sky-700 underline">
            {t.verkauf.anzeigen}
          </Link>
        </p>
      )}

      {(gesellschaften.length > 1 || verwaltungen.length > 0) && (
        <FilterZeile>
          {gesellschaften.length > 1 && (
            <AuswahlFilter
              name="gesellschaft"
              label={t.listen.gesellschaft}
              optionen={[
                { href: href({ ...aktuell, gesellschaft: undefined }), text: t.haeuser.alleGesellschaften, aktiv: !filter },
                ...gesellschaften.map((g) => ({ href: href({ ...aktuell, gesellschaft: g.id }), text: g.name, aktiv: filter === g.id })),
              ]}
            />
          )}
          {verwaltungen.length > 0 && (
            <>
              <AuswahlFilter name="hv" label={th.filter} optionen={hvOptionen(verwaltungen, hv, (w) => href({ ...aktuell, hv: w }), t)} />
              <AuswahlFilter
                name="sort"
                label={th.sortierung}
                optionen={[
                  { href: href({ ...aktuell, sort: undefined }), text: th.sortStandard, aktiv: !sort },
                  { href: href({ ...aktuell, sort: "hv" }), text: th.sortHv, aktiv: sort === "hv" },
                ]}
              />
            </>
          )}
        </FilterZeile>
      )}
      <Reiter
        eintraege={[
          { href: href({ ...aktuell, art: undefined }), text: t.nutzung.alle, aktiv: !art },
          ...NUTZUNGSARTEN.map((a) => ({
            href: href({ ...aktuell, art: a }),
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

      <div className="rounded-xl border border-slate-200 bg-white">
        {zeilen.length === 0 ? (
          <div className="p-5">
            {filter || art || hv ? (
              <Leer aktionen={[{ href: "/haeuser", text: t.leerZustand.filterZuruecksetzen }]}>{t.leerZustand.filter}</Leer>
            ) : (
              <Leer
                aktionen={[
                  ...(darf(kontext.rechte, "haeuser", "schreiben") ? [{ href: "/haeuser/neu", text: t.leerZustand.hausAnlegen }] : []),
                  ...(darf(kontext.rechte, "import", "schreiben") ? [{ href: "/import", text: t.leerZustand.importieren }] : []),
                ]}
              >
                {t.leerZustand.haeuser}
              </Leer>
            )}
          </div>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{t.haeuser.bezeichnung}</th>
                <th className={rechts}>{tk.einheiten}</th>
                <FlaechenKopf t={t} />
                <th className={rechts}>{tk.verkehrswert}</th>
                <th className={rechts}>{tk.restschuld}</th>
                <th className={rechts}>
                  <Begriff k="LTV" t={t} />
                </th>
                <th className={rechts}>
                  {tk.sollMiete} ({t.allgemein.monat} / {t.allgemein.jahr})
                </th>
                <th className={rechts}>
                  {tk.istMiete} ({t.allgemein.monat} / {t.allgemein.jahr})
                </th>
                <th className={rechts}>{tk.leerstand}</th>
              </tr>
            </thead>
            <tbody>
              {zeilen.map(({ h, k }) => (
                <tr key={h.id} className="hover:bg-slate-50">
                  <td>
                    <Bearbeitbar
                      {...hb(h.id)}
                      feld="bezeichnung"
                      wert={h.bezeichnung}
                      anzeige={
                        <Link href={`/haeuser/${h.id}`} className="font-medium hover:underline">
                          {h.bezeichnung}
                        </Link>
                      }
                    />
                    <div className="text-xs text-slate-500">
                      {[h.plz, h.ort].filter(Boolean).join(" ")} · {h.gesellschaft.name}
                    </div>
                    {hvJeHaus.get(h.id) && (
                      <div className="text-xs text-slate-500" data-hv={hvJeHaus.get(h.id)!.name}>
                        {th.kurz}:{" "}
                        <Link href={`/hausverwaltungen/${hvJeHaus.get(h.id)!.id}`} className="hover:underline">
                          {hvJeHaus.get(h.id)!.name}
                        </Link>
                      </div>
                    )}
                  </td>
                  <td className={rechts}>
                    {k.einheiten}
                    {k.leereEinheiten > 0 && <div className="text-xs text-slate-500">{k.leereEinheiten} {t.haeuser.leer}</div>}
                  </td>
                  <FlaechenZellen k={k} f={f} t={t} />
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
                  <td className={rechts}>
                    <MieteZelle monat={f.betrag(k.istMonat)} jahr={f.betrag(k.istJahr)} />
                  </td>
                  <td className={rechts}>
                    <LeerstandZelle quote={f.prozent(k.leerstandQuote, 1)} nachArt={k.nachArt} t={t} f={f} />
                  </td>
                </tr>
              ))}
            </tbody>
            {zeilen.length > 1 && (
              <tfoot>
                <tr>
                  <td>{t.allgemein.summe}</td>
                  <td className={rechts}>{summe.einheiten}</td>
                  <FlaechenZellen k={summe} f={f} t={t} />
                  <td className={rechts}>
                    <Kennzahl art="verkehrswert" k={summe} t={t} f={f} stichtag={stichtag} ganz ausrichtung="rechts" />
                  </td>
                  <td className={rechts}>
                    <Kennzahl art="restschuld" k={summe} t={t} f={f} stichtag={stichtag} ganz ausrichtung="rechts" />
                  </td>
                  <td className={rechts}>
                    <Kennzahl art="ltv" k={summe} t={t} f={f} stichtag={stichtag} ausrichtung="rechts" />
                  </td>
                  <td className={rechts}>
                    <MieteZelle monat={f.betrag(summe.sollMonat)} jahr={f.betrag(summe.sollJahr)} />
                  </td>
                  <td className={rechts}>
                    <MieteZelle monat={f.betrag(summe.istMonat)} jahr={f.betrag(summe.istJahr)} />
                  </td>
                  <td className={rechts}>
                    <LeerstandZelle quote={f.prozent(summe.leerstandQuote, 1)} nachArt={summe.nachArt} t={t} f={f} />
                  </td>
                </tr>
              </tfoot>
            )}
          </Tabelle>
        )}
      </div>
    </div>
  );
}

/** Spaltenköpfe Wohnfläche, Gewerbefläche und Stellplätze (je m², Stellplätze mit Stückzahl), mit Farbpunkt. */
function FlaechenKopf({ t }: { t: Texte }) {
  const kopf: Array<[Nutzungsart, string]> = [
    ["WOHNUNG", `${t.nutzung.wohnflaeche} (m²)`],
    ["GEWERBE", `${t.nutzung.gewerbeflaeche} (m²)`],
    ["STELLPLATZ", `${t.nutzung.stellplaetze} (m²)`],
  ];
  return (
    <>
      {kopf.map(([a, text]) => (
        <th key={a} className={rechts}>
          <span className="inline-flex items-center gap-1.5">
            <NutzungsartPunkt art={a} />
            {text}
          </span>
        </th>
      ))}
    </>
  );
}

/** Fläche je Nutzungsart; leer vermietete Anteile klein darunter. Keine Einheiten der Art: „–“. */
function FlaechenZellen({ k, f, t }: { k: Kennzahlen; f: Formatierer; t: Texte }) {
  return (
    <>
      {NUTZUNGSARTEN.map((a) => {
        const x = k.nachArt[a];
        if (x.einheiten === 0) return <td key={a} className={`${rechts} text-slate-500`}>–</td>;
        const stellplatz = a === "STELLPLATZ";
        return (
          <td key={a} className={rechts}>
            {f.zahl(x.flaeche)}
            {stellplatz && <div className="text-xs text-slate-500">{`${x.einheiten} ${t.nutzung.stueck}`}</div>}
            {x.leereEinheiten > 0 && (
              <div className="text-xs text-slate-500">
                {f.zahl(x.leerFlaeche)} {t.nutzung.leer}
              </div>
            )}
          </td>
        );
      })}
    </>
  );
}
