import Link from "next/link";
import { Formular } from "@/components/formular";
import { Kachel, Kacheln, Karte, Leer, Marke, Seitenkopf, Tabelle, type Ton } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { ladeLieferungen, type VorgabeZeile } from "@/lib/daten/lieferungen";
import { formatierer } from "@/lib/format";
import { datumFormat } from "@/lib/intl";
import { LIEFER_ARTEN, STATUS_RANG, monatsAnfang, type LieferStatus, type LieferZelle } from "@/lib/lieferungen";
import { erinnerungSchreiben, erwartungenSpeichern } from "./aktionen";

const TON: Record<LieferStatus, Ton> = { geliefert: "gut", liegtVor: "gut", wartet: "warnung", fehlt: "schlecht", offen: "neutral", nichtNoetig: "neutral", unbekannt: "neutral" };

/** Daten → Lieferungen: je Hausverwaltung, Bank und Gesellschaft, was in den letzten sechs Monaten geliefert wurde und was fehlt. */
export default async function LieferungenSeite() {
  const kontext = await pruefeZugriff("einspielen");
  const t = texte(kontext.mandant.sprache);
  const tl = t.lieferungen;
  const f = formatierer(kontext.mandant);
  const [l, sicht] = await Promise.all([ladeLieferungen(kontext), sichtbarkeit(kontext)]);
  const schreiben = darf(kontext.rechte, "einspielen", "schreiben");
  const darfErinnern = darf(kontext.rechte, "mieter", "schreiben") && kontext.rechte.hausverwaltungsdetails && sicht.hausIds === "alle";
  const dokumente = darf(kontext.rechte, "dokumente", "lesen");
  const monatKurz = datumFormat(kontext.mandant.sprache, { month: "short", year: "2-digit", timeZone: "UTC" });
  const monatText = (m: string) => monatKurz.format(new Date(`${monatsAnfang(m)}T00:00:00Z`));

  const zelle = (c: LieferZelle) => {
    const linkText = c.status === "wartet" ? tl.pruefen : c.status === "fehlt" ? tl.nachtragen : tl.ansehen;
    return (
      <td key={c.monat} data-sortwert={STATUS_RANG[c.status]} data-liefer-status={c.status} title={c.grund ? tl.gruende[c.grund] : undefined}>
        <Marke ton={TON[c.status]}>{tl.status[c.status]}</Marke>
        {(c.datum || c.href) && (
          <span className="mt-0.5 block text-xs text-slate-500">
            {c.datum && f.datum(c.datum)}{" "}
            {c.href && (
              <Link href={c.href} className="underline">
                {linkText}
              </Link>
            )}
          </span>
        )}
      </td>
    );
  };
  const monatsKopf = l.monate.map((m) => <th key={m}>{monatText(m)}</th>);

  const vorgabenTabelle = (zeilen: VorgabeZeile[]) => (
    <Tabelle>
      <thead>
        <tr>
          <th>{tl.objekt}</th>
          <th>{tl.dokument}</th>
          {monatsKopf}
        </tr>
      </thead>
      <tbody>
        {zeilen.map((z) => (
          <tr key={`${z.objektId}:${z.vorgabe}`}>
            <td>
              <Link href={z.href} className="hover:underline">
                {z.objekt}
              </Link>
            </td>
            <td>{z.vorgabe}</td>
            {z.zellen.map(zelle)}
          </tr>
        ))}
      </tbody>
    </Tabelle>
  );

  return (
    <div className="space-y-6">
      <Seitenkopf titel={tl.titel} beschreibung={tl.beschreibung} />
      <Kacheln>
        <Kachel titel={tl.kacheln.fehlt} wert={String(l.fehlt)} unter={tl.kachelHinweis.fehlt} ton={l.fehlt > 0 ? "schlecht" : "gut"} />
        <Kachel titel={tl.kacheln.wartet} wert={String(l.wartet)} unter={tl.kachelHinweis.wartet} ton={l.wartet > 0 ? "warnung" : undefined} href={l.wartet > 0 ? "/einspielen" : undefined} hrefText={t.navigation.einspielen} />
        <Kachel titel={tl.kacheln.hausverwaltungen} wert={String(l.hausverwaltungen.length)} unter={tl.kachelHinweis.hausverwaltungen} />
      </Kacheln>

      <Karte titel={tl.legendeTitel} anfangsZu>
        <ul className="space-y-1 text-sm text-slate-600" data-lieferungen-legende>
          {(Object.keys(tl.legende) as Array<keyof typeof tl.legende>).map((k) => (
            <li key={k}>{tl.legende[k]}</li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-slate-600">{tl.monatsregel}</p>
      </Karte>

      <h2 className="text-lg font-semibold text-slate-900">{tl.hvTitel}</h2>
      {l.hausverwaltungen.length === 0 && <Leer>{tl.hvLeer}</Leer>}
      {l.hausverwaltungen.map((hv) => {
        const fehlt = hv.zeilen.flatMap((z) => z.zellen).filter((c) => c.status === "fehlt").length;
        return (
          <Karte
            key={hv.id}
            titel={
              <span>
                {hv.name} <Marke ton={fehlt > 0 ? "schlecht" : "gut"}>{fehlt > 0 ? fuelle(tl.fehltAnzahl, { anzahl: fehlt }) : tl.allesDa}</Marke>
              </span>
            }
          >
            <div className="space-y-4" data-lieferungen-hv={hv.id}>
              <p className="text-sm text-slate-600">{[hv.ansprechpartner, hv.email ?? tl.ohneMail].filter(Boolean).join(" · ")}</p>
              <Tabelle>
                <thead>
                  <tr>
                    <th>{tl.haus}</th>
                    <th>{tl.lieferung}</th>
                    {monatsKopf}
                  </tr>
                </thead>
                <tbody>
                  {hv.zeilen.map((z) => (
                    <tr key={`${z.hausId}:${z.art}`} data-lieferung={`${z.haus}|${z.art}`}>
                      <td>
                        <Link href={`/haeuser/${z.hausId}`} className="hover:underline">
                          {z.haus}
                        </Link>
                      </td>
                      <td>{tl.arten[z.art]}</td>
                      {z.zellen.map(zelle)}
                    </tr>
                  ))}
                </tbody>
              </Tabelle>
              {fehlt > 0 &&
                (darfErinnern ? (
                  <div>
                    <Formular aktion={erinnerungSchreiben.bind(null, hv.id)} absenden={tl.erinnerung} art="sekundaer" />
                    <p className="mt-1 text-xs text-slate-500">{tl.erinnerungHinweis}</p>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">{tl.erinnerungKeinRecht}</p>
                ))}
              {schreiben && (
                <details className="rounded-md border border-slate-200 p-3" data-lieferungen-erwartung>
                  <summary className="cursor-pointer text-sm font-medium text-slate-700">{tl.erwartungTitel}</summary>
                  <p className="my-2 text-xs text-slate-500">{tl.erwartungHinweis}</p>
                  <Formular aktion={erwartungenSpeichern.bind(null, hv.id)} absenden={tl.erwartungSpeichern} art="sekundaer">
                    <div className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]">
                      {hv.haeuser.map((h) => (
                        <div key={h.id} className="contents">
                          <span className="font-medium text-slate-700">{h.name}</span>
                          {LIEFER_ARTEN.map((art) => (
                            <label key={art} className="flex items-center gap-2">
                              <input type="checkbox" name={`${h.id}:${art}`} defaultChecked={hv.erwartung[`${h.id}:${art}`]} className="h-4 w-4 rounded border-slate-300" />
                              <span>{tl.arten[art]}</span>
                            </label>
                          ))}
                        </div>
                      ))}
                    </div>
                  </Formular>
                </details>
              )}
            </div>
          </Karte>
        );
      })}

      {dokumente && (
        <>
          <h2 className="text-lg font-semibold text-slate-900">{tl.bankenTitel}</h2>
          <p className="text-sm text-slate-600">
            {tl.vorgabenHinweis}{" "}
            <Link href="/dokumente" className="underline">
              {tl.zurCheckliste}
            </Link>
          </p>
          {l.banken.length === 0 && <Leer>{tl.vorgabenLeer}</Leer>}
          {l.banken.map((b) => (
            <Karte key={b.name} titel={b.name || tl.ohneBank}>
              {vorgabenTabelle(b.zeilen)}
            </Karte>
          ))}
          <h2 className="text-lg font-semibold text-slate-900">{tl.gesellschaftenTitel}</h2>
          {l.gesellschaften.length === 0 ? <Leer>{tl.vorgabenLeer}</Leer> : <Karte>{vorgabenTabelle(l.gesellschaften)}</Karte>}
        </>
      )}
    </div>
  );
}
