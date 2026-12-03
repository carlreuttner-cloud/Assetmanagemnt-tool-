import Link from "next/link";
import { Hinweismarke, MitHerleitung, Unbekannt } from "@/components/herleitung";
import { Karte, Leer, Seitenkopf, Tabelle, EINGABE_KLASSE, knopfKlasse, rechts } from "@/components/ui";
import { fuelle, texte, type Texte } from "@/i18n";
import { ansichtStichtag, kontextZum, pruefeZugriff, type Kontext } from "@/lib/auth/kontext";
import { heute, type IsoDatum } from "@/lib/datum";
import { ladeRechengrundlage } from "@/lib/daten/portfolio";
import { einParam } from "@/lib/filter";
import { formatierer, type Formatierer } from "@/lib/format";
import { gruppenKennzahlen, type Kennzahlen } from "@/lib/kennzahlen";
import { gueltigerStand, standSchnellwahl } from "@/lib/stand";
import { vergleichsZeilen, type VergleichArt, type VergleichWert, type VergleichZeile } from "@/lib/stand-vergleich";

const JE_GESELLSCHAFT = ["verkehrswert", "restschuld", "ltv", "sollMonat", "leerstand"] as const;

/** Kennzahlen der sichtbaren Ansicht zu einem Stichtag: gesamt und je Gesellschaft. */
async function ladeZum(kontext: Kontext, datum: IsoDatum, heuteIso: IsoDatum) {
  const k = kontextZum(kontext, datum >= heuteIso ? null : datum);
  const { haeuser, kredite, referenzwerte } = await ladeRechengrundlage(k, { bereich: true });
  const jeGesellschaft = new Map<string, Kennzahlen>();
  for (const id of new Set([...haeuser.map((h) => h.gesellschaftId), ...kredite.map((x) => x.gesellschaftId)])) {
    jeGesellschaft.set(id, gruppenKennzahlen(haeuser.filter((h) => h.gesellschaftId === id), kredite.filter((x) => x.gesellschaftId === id), referenzwerte, datum));
  }
  return { gesamt: gruppenKennzahlen(haeuser, kredite, referenzwerte, datum), jeGesellschaft };
}

function Wert({ w, art, t, f }: { w: VergleichWert; art: VergleichArt; t: Texte; f: Formatierer }) {
  if (w.wert === null) return <Unbekannt t={t} />;
  const text = art === "betrag" ? f.betragGanz(w.wert) : art === "prozent" ? f.prozent(w.wert, 1) : art === "faktor" ? f.faktor(w.wert) : f.zahl(w.wert);
  return (
    <>
      {text}
      {w.unvollstaendig && <Hinweismarke>{t.allgemein.unvollstaendig}</Hinweismarke>}
    </>
  );
}

function Differenz({ z, t, f }: { z: VergleichZeile; t: Texte; f: Formatierer }) {
  if (!z.differenz) return <Unbekannt t={t} />;
  const d = z.differenz.absolut;
  const vz = d.greaterThan(0) ? "+" : "";
  const text = z.art === "betrag" ? f.betragGanz(d) : z.art === "prozent" ? fuelle(t.stand.vergleich.punkte, { wert: f.faktor(d, 1) }) : z.art === "faktor" ? f.faktor(d) : f.zahl(d);
  return (
    <>
      {vz}
      {text}
      {z.unvollstaendig && <Hinweismarke>{t.allgemein.unvollstaendig}</Hinweismarke>}
    </>
  );
}

const sortwert = (w: { toFixed(): string } | null | undefined) => (w ? w.toFixed() : "");

export default async function StichtagsvergleichSeite({ searchParams }: PageProps<"/stichtagsvergleich">) {
  const sp = await searchParams;
  const kontext = await pruefeZugriff("uebersicht");
  const t = texte(kontext.mandant.sprache);
  const tv = t.stand.vergleich;
  const f = formatierer(kontext.mandant);
  const heuteIso = heute();
  const schnell = standSchnellwahl(heuteIso);
  // Voreinstellung: das Jahresende vor dem Stand der Ansicht (heute oder „Stand zum“) gegen diesen Stand
  const bRoh = gueltigerStand(einParam(sp.b), heuteIso) ?? ansichtStichtag(kontext);
  const roh = { a: gueltigerStand(einParam(sp.a), heuteIso) ?? (`${Number(bRoh.slice(0, 4)) - 1}-12-31` as IsoDatum), b: bRoh };
  const getauscht = roh.a > roh.b;
  const a = getauscht ? roh.b : roh.a;
  const b = getauscht ? roh.a : roh.b;

  const [za, zb, gesellschaften] = await Promise.all([
    ladeZum(kontext, a, heuteIso),
    ladeZum(kontext, b, heuteIso),
    kontextZum(kontext, null).db.gesellschaft.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const zeilen = vergleichsZeilen(za.gesamt, zb.gesamt);
  const leer = gruppenKennzahlen([], [], [], a);
  const ids = gesellschaften.filter((g) => za.jeGesellschaft.has(g.id) || zb.jeGesellschaft.has(g.id));
  const da = f.datum(a);
  const db = f.datum(b);

  return (
    <div className="space-y-6">
      <Seitenkopf titel={tv.titel} beschreibung={tv.beschreibung} />

      <form method="get" className="flex flex-wrap items-end gap-3 text-sm print:hidden" data-vergleich-wahl>
        <label className="block">
          <span className="font-medium text-slate-700">{tv.a}</span>
          <input type="date" name="a" defaultValue={a} max={heuteIso} className={EINGABE_KLASSE} />
        </label>
        <label className="block">
          <span className="font-medium text-slate-700">{tv.b}</span>
          <input type="date" name="b" defaultValue={b} max={heuteIso} className={EINGABE_KLASSE} />
        </label>
        <button type="submit" className={knopfKlasse("sekundaer")}>
          {tv.anwenden}
        </button>
        <span className="pb-2 text-xs text-slate-500">
          {tv.schnell}:{" "}
          {schnell.map((s) => (
            <Link key={s.datum} href={`/stichtagsvergleich?a=${s.datum}&b=${heuteIso}`} className="mr-2 text-slate-700 hover:underline" title={t.stand.schnell[s.art]}>
              {fuelle(tv.heuteGegen, { datum: f.datum(s.datum) })}
            </Link>
          ))}
        </span>
      </form>
      {getauscht && <p className="text-sm text-amber-700">{tv.reihenfolge}</p>}

      <Karte titel={`${tv.gesamt}: ${da} → ${db}`}>
        <Tabelle>
          <thead>
            <tr>
              <th>{tv.kennzahl}</th>
              <th className={rechts}>{da}</th>
              <th className={rechts}>{db}</th>
              <th className={rechts}>{tv.differenz}</th>
              <th className={rechts}>{tv.prozent}</th>
            </tr>
          </thead>
          <tbody>
            {zeilen.map((z) => (
              <tr key={z.schluessel} data-vergleich={z.schluessel}>
                <td>{tv.zeilen[z.schluessel]}</td>
                <td className={rechts} data-sortwert={sortwert(z.a.wert)}>
                  <Wert w={z.a} art={z.art} t={t} f={f} />
                </td>
                <td className={rechts} data-sortwert={sortwert(z.b.wert)}>
                  <Wert w={z.b} art={z.art} t={t} f={f} />
                </td>
                <td className={rechts} data-sortwert={sortwert(z.differenz?.absolut)}>
                  <MitHerleitung
                    wert={<Differenz z={z} t={t} f={f} />}
                    herleitung={{ berechnung: `${tv.zeilen[z.schluessel]} ${db} − ${tv.zeilen[z.schluessel]} ${da}`, quelle: tv.herleitung, stichtag: `${da} / ${db}` }}
                    t={t}
                    ausrichtung="rechts"
                  />
                </td>
                <td className={rechts} data-sortwert={sortwert(z.differenz?.prozent)}>
                  {z.art === "betrag" || z.art === "anzahl" ? z.differenz?.prozent ? `${z.differenz.prozent.greaterThan(0) ? "+" : ""}${f.prozent(z.differenz.prozent, 1)}` : z.differenz ? "" : <Unbekannt t={t} /> : ""}
                </td>
              </tr>
            ))}
          </tbody>
        </Tabelle>
      </Karte>

      <Karte titel={tv.jeGesellschaft}>
        {ids.length === 0 ? (
          <Leer>{t.allgemein.unbekannt}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{tv.gesellschaft}</th>
                {JE_GESELLSCHAFT.map((s) => (
                  <th key={s} className={rechts} colSpan={1}>
                    {tv.zeilen[s]}
                    <div className="font-normal normal-case text-slate-500">
                      {da} → {db}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ids.map((g) => {
                const gz = vergleichsZeilen(za.jeGesellschaft.get(g.id) ?? leer, zb.jeGesellschaft.get(g.id) ?? leer, JE_GESELLSCHAFT);
                return (
                  <tr key={g.id}>
                    <td>
                      <Link href={`/gesellschaften/${g.id}`} className="font-medium hover:underline">
                        {g.name}
                      </Link>
                    </td>
                    {gz.map((z) => (
                      <td key={z.schluessel} className={rechts} data-sortwert={sortwert(z.differenz?.absolut)}>
                        <Wert w={z.a} art={z.art} t={t} f={f} /> → <Wert w={z.b} art={z.art} t={t} f={f} />
                        <div className="text-xs text-slate-500">
                          <Differenz z={z} t={t} f={f} />
                        </div>
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </Tabelle>
        )}
      </Karte>
    </div>
  );
}
