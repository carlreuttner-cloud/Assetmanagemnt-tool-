import { Karte, Leer, Reiter, Seitenkopf, knopfKlasse } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { ansichtStichtag, pruefeZugriff } from "@/lib/auth/kontext";
import { ladeAuswertung, ladeMieterMieten } from "@/lib/daten/auswertung";
import { einParam } from "@/lib/filter";
import { formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import { gruppenKennzahlen, hausKennzahlen } from "@/lib/kennzahlen";
import { MietauslaufKarte } from "@/components/ertrag";
import { waleNachArt } from "@/lib/ertrag";
import { verlauf, verlaufStichtage } from "@/lib/auswertung";
import { ExportDaten } from "@/components/export-daten";
import { exportAuswertungVerlauf } from "@/lib/export/seiten/entwicklung";
import { exportKopf } from "@/lib/export/seiten/kopf";
import { AmpelTeil, BrueckenTeil, FinanzierungTeil, KartenTeil, VergleichTabelle, VerlaufTeil, VerteilungTeil, type VergleichSeite } from "./teile";

const ANSICHTEN = ["verlauf", "karte", "ampel", "bruecken", "finanzierung", "verteilung", "vergleich"] as const;
type Ansicht = (typeof ANSICHTEN)[number];

export default async function AuswertungenSeite({ searchParams }: PageProps<"/auswertungen">) {
  const kontext = await pruefeZugriff("gesellschaften");
  const t = texte(kontext.mandant.sprache);
  const ta = t.auswertungen;
  const f = formatierer(kontext.mandant);
  const sp = await searchParams;
  const ansicht: Ansicht = ANSICHTEN.find((x) => x === einParam(sp.ansicht)) ?? "verlauf";
  const stichtag = ansichtStichtag(kontext);
  const vergleich = ansicht === "vergleich";
  const filter = vergleich ? {} : { portfolioId: einParam(sp.p), gesellschaftId: einParam(sp.g), hausId: einParam(sp.h) };
  const a = await ladeAuswertung(kontext, stichtag, filter);

  const params = new URLSearchParams();
  for (const [k, v] of [["p", filter.portfolioId], ["g", filter.gesellschaftId], ["h", filter.hausId]] as const) if (v) params.set(k, v);
  const href = (x: Ansicht) => {
    const p = new URLSearchParams(x === "vergleich" ? undefined : params);
    if (x !== "verlauf") p.set("ansicht", x);
    const s = p.toString();
    return s ? `/auswertungen?${s}` : "/auswertungen";
  };
  const ebene = a.haus
    ? fuelle(ta.ebene.haus, { name: a.haus.bezeichnung })
    : filter.gesellschaftId && a.gesellschaften.length === 1
      ? fuelle(ta.ebene.gesellschaft, { name: a.gesellschaften[0].name })
      : filter.portfolioId
        ? fuelle(ta.ebene.portfolio, { name: a.portfolios.find((p) => p.id === filter.portfolioId)?.name ?? "" })
        : ta.ebene.alles;
  const auswahlKlasse = "mt-1 block w-56 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm";

  // Vergleich: zwei Gesellschaften ("g:<id>") oder Häuser ("h:<id>") nebeneinander
  const seite = (wert: string | undefined): VergleichSeite | null => {
    if (!wert) return null;
    const [art, id] = wert.split(":");
    if (art === "g") {
      const g = a.alleGesellschaften.find((x) => x.id === id);
      if (!g) return null;
      return { name: g.name, href: `/gesellschaften/${g.id}`, k: gruppenKennzahlen(a.haeuser.filter((h) => h.gesellschaftId === g.id), a.kredite.filter((k) => k.gesellschaftId === g.id), a.referenzwerte, stichtag) };
    }
    const h = art === "h" ? a.haeuser.find((x) => x.id === id) : undefined;
    const info = h ? a.hausInfo.get(h.id) : undefined;
    return h && info ? { name: info.bezeichnung, href: `/haeuser/${h.id}`, k: hausKennzahlen(h, a.kredite, a.referenzwerte, stichtag) } : null;
  };
  const links = vergleich ? seite(einParam(sp.a)) : null;
  const rechtsSeite = vergleich ? seite(einParam(sp.b)) : null;
  const vergleichAuswahl = (name: "a" | "b", label: string) => (
    <label className="text-sm">
      <span className="block text-slate-700">{label}</span>
      <select name={name} defaultValue={einParam(sp[name]) ?? ""} className={auswahlKlasse}>
        <option value="">{ta.vergleich.waehlen}</option>
        <optgroup label={ta.vergleich.gruppeGesellschaften}>
          {a.alleGesellschaften.map((g) => (
            <option key={g.id} value={`g:${g.id}`}>{g.name}</option>
          ))}
        </optgroup>
        <optgroup label={ta.vergleich.gruppeHaeuser}>
          {a.alleHaeuser.map((h) => (
            <option key={h.id} value={`h:${h.id}`}>{h.bezeichnung}</option>
          ))}
        </optgroup>
      </select>
    </label>
  );

  const mieter =
    ansicht === "verteilung" && a.darfMieter && a.details
      ? (await ladeMieterMieten(kontext, a.haeuser.map((h) => h.id), stichtag)).map((m) => ({ id: m.mieter.id, name: m.mieter.name, sollMiete: dezimal(m.sollMiete) }))
      : null;

  return (
    <div className="max-w-7xl space-y-6">
      {ansicht === "verlauf" && a.haeuser.length > 0 && (
        <ExportDaten
          modell={() =>
          exportAuswertungVerlauf(
            // dieselben Punkte wie VerlaufTeil (./teile.tsx)
            { ebene, punkte: verlauf(a.haeuser, a.kredite, a.referenzwerte, verlaufStichtage(a.stichtag, 5), a.haus ? "haus" : "gruppe").filter((p) => p.haeuser > 0), stichtag, filter: [] },
            exportKopf(kontext),
            t,
            f,
          )}
        />
      )}
      <Seitenkopf titel={t.navigation.auswertungen} beschreibung={t.seiten.auswertungen} />
      <Reiter eintraege={ANSICHTEN.map((x) => ({ href: href(x), text: ta.ansichten[x], aktiv: x === ansicht }))} />

      {vergleich ? (
        <Karte titel={ta.vergleich.titel}>
          <form method="get" className="mb-4 flex flex-wrap items-end gap-3" data-nicht-drucken>
            <input type="hidden" name="ansicht" value="vergleich" />
            {vergleichAuswahl("a", ta.vergleich.a)}
            {vergleichAuswahl("b", ta.vergleich.b)}
            <button type="submit" className={knopfKlasse("sekundaer")}>{ta.vergleich.vergleichen}</button>
          </form>
          {links && rechtsSeite ? <VergleichTabelle links={links} rechts={rechtsSeite} t={t} f={f} stichtag={stichtag} mitRueckstand={a.details} /> : <p className="text-sm text-slate-600">{ta.vergleich.hinweis}</p>}
        </Karte>
      ) : (
        <>
          <Karte>
            <form method="get" className="flex flex-wrap items-end gap-3" data-nicht-drucken>
              {ansicht !== "verlauf" && <input type="hidden" name="ansicht" value={ansicht} />}
              <label className="text-sm">
                <span className="block text-slate-700">{ta.filter.portfolio}</span>
                <select name="p" defaultValue={filter.portfolioId ?? ""} className={auswahlKlasse}>
                  <option value="">{ta.filter.alle}</option>
                  {a.portfolios.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </label>
              <label className="text-sm">
                <span className="block text-slate-700">{ta.filter.gesellschaft}</span>
                <select name="g" defaultValue={filter.gesellschaftId ?? ""} className={auswahlKlasse}>
                  <option value="">{ta.filter.alle}</option>
                  {a.alleGesellschaften.map((g) => (
                    <option key={g.id} value={g.id}>{g.name}</option>
                  ))}
                </select>
              </label>
              <label className="text-sm">
                <span className="block text-slate-700">{ta.filter.haus}</span>
                <select name="h" defaultValue={filter.hausId ?? ""} className={auswahlKlasse}>
                  <option value="">{ta.filter.alle}</option>
                  {a.alleHaeuser.map((h) => (
                    <option key={h.id} value={h.id}>{h.bezeichnung}</option>
                  ))}
                </select>
              </label>
              <button type="submit" className={knopfKlasse("sekundaer")}>{ta.filter.anwenden}</button>
              {params.size > 0 && (
                <a href={ansicht === "verlauf" ? "/auswertungen" : `/auswertungen?ansicht=${ansicht}`} className="pb-1.5 text-sm text-teal-700 hover:underline">
                  {ta.filter.zuruecksetzen}
                </a>
              )}
            </form>
            <p className="mt-3 text-sm text-slate-600" data-ausschnitt>
              {fuelle(ta.ausschnitt, { name: ebene, haeuser: a.haeuser.length, kredite: a.kredite.length, datum: f.datum(stichtag) })}
            </p>
          </Karte>
          {a.haeuser.length === 0 ? (
            <Leer>{ta.leer}</Leer>
          ) : ansicht === "verlauf" ? (
            <VerlaufTeil a={a} t={t} f={f} />
          ) : ansicht === "karte" ? (
            <KartenTeil a={a} t={t} f={f} />
          ) : ansicht === "ampel" ? (
            <AmpelTeil a={a} t={t} f={f} />
          ) : ansicht === "bruecken" ? (
            <BrueckenTeil a={a} t={t} f={f} />
          ) : ansicht === "finanzierung" ? (
            <FinanzierungTeil a={a} t={t} f={f} />
          ) : (
            <>
              <MietauslaufKarte wale={waleNachArt(a.haeuser, stichtag)} t={t} f={f} stichtag={stichtag} id="mietauslauf" />
              <VerteilungTeil a={a} t={t} f={f} mieter={mieter} />
            </>
          )}
        </>
      )}
    </div>
  );
}
