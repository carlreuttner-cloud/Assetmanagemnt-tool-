import Link from "next/link";
import { Bearbeitbar } from "@/components/bearbeitbar";
import { bearbeitenRechte, ladeWertquellen } from "@/lib/daten/bearbeiten";
import { RestschuldWert, ZinssatzWert } from "@/components/herleitung";
import { aktiveSicherungen } from "@/lib/kredit";
import { ZinsbindungMarke } from "@/components/kredit-marken";
import { KnopfLink, Leer, Marke, Reiter, Seitenkopf, Tabelle, rechts } from "@/components/ui";
import { texte } from "@/i18n";
import { ansichtStichtag, pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { erlaubt, ladeRechengrundlage } from "@/lib/daten/portfolio";
import { auswahlOptionen, einParam, filterHref } from "@/lib/filter";
import { formatierer } from "@/lib/format";
import { restschuldNachweis, zinsbindung } from "@/lib/kredit";
import { ibanLesbar } from "@/lib/suche";
import { AuswahlFilter, FilterZeile } from "@/components/auswahl-filter";
import { ExportDaten } from "@/components/export-daten";
import { exportKredite, exportKreditEntwicklung, type KrediteGrundlage } from "@/lib/export/seiten/kredite";
import { exportKopf } from "@/lib/export/seiten/kopf";

const ZINSARTEN = ["FEST", "VARIABEL"] as const;

export default async function KrediteSeite({ searchParams }: PageProps<"/kredite">) {
  const sp = await searchParams;
  const kontext = await pruefeZugriff("gesellschaften");
  const t = texte(kontext.mandant.sprache);
  const f = formatierer(kontext.mandant);
  const tl = t.listen;
  const tk = t.kredite;
  const stichtag = ansichtStichtag(kontext);
  const zinsArt = ZINSARTEN.find((z) => z === sp.zins);
  const filter = { g: einParam(sp.g), zins: zinsArt };

  const grundlage = await ladeRechengrundlage(kontext, { bereich: true });
  const { kredite: daten, referenzwerte, sicht } = grundlage;
  const [gesellschaften, kredite] = await Promise.all([
    kontext.db.gesellschaft.findMany({ where: { id: erlaubt(sicht.gesellschaftIds) }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    kontext.db.kredit.findMany({
      where: { gesellschaftId: erlaubt(sicht.gesellschaftIds, filter.g), zinsArt },
      orderBy: [{ gesellschaft: { name: "asc" } }, { bezeichnung: "asc" }],
      select: {
        id: true,
        bezeichnung: true,
        bank: true,
        kreditnummer: true,
        iban: true,
        zinsArt: true,
        kreditart: true,
        referenzzins: true,
        ursprungsbetrag: true,
        gesellschaft: { select: { id: true, name: true } },
      },
    }),
  ]);
  const nachId = new Map(daten.map((k) => [k.id, k]));
  const schreiben = darf(kontext.rechte, "gesellschaften", "schreiben");

  // Bearbeiten-Modus (Grundregel 3)
  const qKredit = await ladeWertquellen(kontext, "Kredit", kredite.map((k) => k.id));
  const kb = (id: string) => ({ tabelle: "Kredit" as const, id, darf: bearbeitenRechte(kontext).gesellschaften, quellen: qKredit, t, f });

  // Excel-Export (Layout „Klassisch“): Übersicht und Entwicklung aus denselben Daten wie die Tabelle
  const exportGrundlage: KrediteGrundlage = {
    kredite: kredite.map((k) => ({ ...k, daten: nachId.get(k.id) })),
    haeuser: grundlage.haeuser,
    referenzwerte,
    stichtag,
    filter: [filter.g ? gesellschaften.find((g) => g.id === filter.g)?.name ?? "" : "", filter.zins ? t.zinsArten[filter.zins] : ""].filter(Boolean),
  };
  const kopf = exportKopf(kontext);

  return (
    <div>
      <ExportDaten modell={() =>
          exportKredite(exportGrundlage, kopf, t, f)} name={t.export.seiten.uebersicht} />
      <ExportDaten modell={() =>
          exportKreditEntwicklung(exportGrundlage, kopf, t, f)} name={t.export.seiten.entwicklung} />
      <Seitenkopf
        titel={t.navigation.kredite}
        beschreibung={t.seiten.kredite}
        aktionen={
          schreiben && (
            <KnopfLink href={`/gesellschaften/kredite/neu${filter.g ? `?gesellschaft=${filter.g}` : ""}`} art="primaer">
              {tk.neu}
            </KnopfLink>
          )
        }
      />
      {gesellschaften.length > 1 && (
        <FilterZeile>
          <AuswahlFilter name="g" label={tl.gesellschaft} optionen={auswahlOptionen("/kredite", filter, "g", tl.alleGesellschaften, gesellschaften)} />
        </FilterZeile>
      )}
      <Reiter
        eintraege={[
          { href: filterHref("/kredite", filter, "zins", undefined), text: tl.alleZinsarten, aktiv: !filter.zins },
          ...ZINSARTEN.map((z) => ({ href: filterHref("/kredite", filter, "zins", z), text: t.zinsArten[z], aktiv: filter.zins === z })),
        ]}
      />

      <div className="rounded-xl border border-slate-200 bg-white">
        {kredite.length === 0 ? (
          <div className="p-5">
            {filter.g || filter.zins ? (
              <Leer aktionen={[{ href: "/kredite", text: t.leerZustand.filterZuruecksetzen }]}>{t.leerZustand.filter}</Leer>
            ) : (
              <Leer
                aktionen={[
                  ...(schreiben ? [{ href: "/gesellschaften/kredite/neu", text: t.leerZustand.kreditAnlegen }] : []),
                  ...(darf(kontext.rechte, "import", "schreiben") ? [{ href: "/import", text: t.leerZustand.importieren }] : []),
                ]}
              >
                {t.leerZustand.kredite}
              </Leer>
            )}
          </div>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{tk.bezeichnung}</th>
                <th>{tl.gesellschaft}</th>
                <th>{tk.bank}</th>
                <th>{tk.iban}</th>
                <th>{tk.zinsArt}</th>
                <th className={rechts}>{tk.ursprungsbetrag}</th>
                <th className={rechts}>{tk.zinssatzAktuell}</th>
                <th className={rechts}>{tl.belegteRestschuld}</th>
                <th>{tk.zinsbindung}</th>
              </tr>
            </thead>
            <tbody>
              {kredite.map((k) => {
                const d = nachId.get(k.id);
                return (
                  <tr key={k.id} className="hover:bg-slate-50">
                    <td>
                      <Bearbeitbar
                        {...kb(k.id)}
                        feld="bezeichnung"
                        wert={k.bezeichnung}
                        anzeige={
                          <Link href={`/gesellschaften/kredite/${k.id}`} className="font-medium hover:underline">
                            {k.bezeichnung}
                          </Link>
                        }
                      />
                      <div className="text-xs text-slate-500">
                        <Bearbeitbar {...kb(k.id)} feld="kreditnummer" wert={k.kreditnummer} anzeige={k.kreditnummer ?? ""} />
                      </div>
                      {k.kreditart !== "BANK" && <Marke ton="warnung">{t.kreditarten[k.kreditart]}</Marke>}
                    </td>
                    <td>
                      <Link href={`/gesellschaften/${k.gesellschaft.id}`} className="hover:underline">
                        {k.gesellschaft.name}
                      </Link>
                    </td>
                    <td>
                      <Bearbeitbar {...kb(k.id)} feld="bank" wert={k.bank} anzeige={k.bank ?? ""} />
                    </td>
                    <td className="whitespace-nowrap font-mono text-xs">{k.iban && ibanLesbar(k.iban)}</td>
                    <td>
                      {t.zinsArten[k.zinsArt]}
                      {k.referenzzins && <div className="text-xs text-slate-500">{k.referenzzins}</div>}
                      {d && aktiveSicherungen(d, stichtag).map((x) => (
                        <div key={x.id} className="text-xs text-teal-700">
                          {t.zinssicherungen.arten[x.art]} {f.prozent(x.satz, 2)}
                        </div>
                      ))}
                    </td>
                    <td className={rechts}>
                      <Bearbeitbar {...kb(k.id)} feld="ursprungsbetrag" wert={k.ursprungsbetrag} rechts />
                    </td>
                    <td className={rechts}>{d && <ZinssatzWert k={d} referenzwerte={referenzwerte} stichtag={stichtag} t={t} f={f} />}</td>
                    <td className={rechts}>{d && <RestschuldWert nachweis={restschuldNachweis(d, stichtag)} kreditId={d.id} t={t} f={f} />}</td>
                    <td>{d && <ZinsbindungMarke zb={zinsbindung(d, stichtag)} t={t} f={f} />}</td>
                  </tr>
                );
              })}
            </tbody>
          </Tabelle>
        )}
      </div>
    </div>
  );
}
