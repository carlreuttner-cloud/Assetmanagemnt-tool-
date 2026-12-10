import Link from "next/link";
import type { ReactNode } from "react";
import { AntwortAnsicht } from "@/app/(app)/ki-fragen/bausteine";
import { alleBereitenUebernehmen, karteAendern, karteAktion } from "@/app/(app)/einspielen/aktionen";
import { rechts } from "@/components/klassen";
import { Marke, Tabelle } from "@/components/ui";
import { fuelle, texte, type Texte } from "@/i18n";
import type { Kontext } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { MAX_DOKUMENT_MB } from "@/lib/dateispeicher";
import { findeSitzung, ladeKandidaten, ladeNachrichten, ladeSitzungen, ladeVorbelegung, type NachrichtAnsicht } from "@/lib/daten/einspielen";
import { ART_INFO, EINSPIEL_ARTEN, type EinspielArt } from "@/lib/einspielen/arten";
import type { Kandidat } from "@/lib/einspielen/erkennung";
import { ZEILEN_GRUPPEN, istBereit, kartenLage, zaehle, type KartenLage, type Vorschlag, type VorschlagZeile, type ZeilenGruppe } from "@/lib/einspielen/vorschlag";
import { formatierer, type Formatierer } from "@/lib/format";
import type { FrageDaten, GepruefteAntwort } from "@/lib/ki-antwort";
import { EinspielEingabe } from "./eingabe";
import { AktionsKnopf, KarteFormular, ZuordnungFormular } from "./karte-formular";

/**
 * Das Fenster „Daten einspielen“ (Seite und Seitenleiste zeigen dasselbe): Verlauf der Sitzung wie in einem Chat,
 * je Datei eine Karte mit Vorschlag, darunter die Eingabe. Alles wird auf dem Server gerendert; die Karten
 * bekommen ihre Zahlen aus dem gespeicherten, geprüften Vorschlag.
 */

type Parameter = Record<string, string | string[] | undefined>;
const ein = (w: string | string[] | undefined) => (typeof w === "string" && w ? w : null);

const SICHERHEIT_TON = { hoch: "gut", mittel: "warnung", niedrig: "schlecht" } as const;
const STATUS_TON = { OFFEN: "neutral", RUECKFRAGE: "warnung", UEBERNOMMEN: "gut", ABGELEGT: "gut", VERWORFEN: "neutral", FEHLER: "schlecht" } as const;

function wertText(z: VorschlagZeile, w: string | null, t: Texte, f: Formatierer): ReactNode {
  if (w === null || w === "") return <span className="text-slate-500">{t.allgemein.unbekannt}</span>;
  if (z.typ === "betrag") return f.betrag(w);
  if (z.typ === "prozent") return f.prozent(w, 3);
  if (z.typ === "datum") return f.datum(w.slice(0, 10) as never);
  return w;
}

const istZahl = (z: VorschlagZeile) => z.typ === "betrag" || z.typ === "prozent" || z.typ === "zahl";

function ZeilenTabelle({ gruppe, zeilen, eingangId, offen, t, f }: { gruppe: ZeilenGruppe; zeilen: VorschlagZeile[]; eingangId: string | null; offen: boolean; t: Texte; f: Formatierer }) {
  const te = t.einspielen;
  const mitAlt = zeilen.some((z) => z.alt !== null);
  const mitWahl = offen && gruppe !== "unveraendert" && gruppe !== "fehler";
  const hinweis = te.gruppenHinweise[gruppe];
  return (
    <details open={gruppe !== "unveraendert"} className="rounded-md border border-slate-200" data-einspiel-gruppe={gruppe}>
      <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-slate-800">
        {te.gruppen[gruppe]} ({zeilen.length})
      </summary>
      <div className="px-3 pb-3">
        {hinweis && <p className={`mb-2 text-xs ${gruppe === "konflikt" ? "text-amber-900" : "text-slate-600"}`}>{hinweis}</p>}
        <Tabelle>
          <thead>
            <tr>
              {mitWahl && <th data-nicht-sortieren>{gruppe === "konflikt" ? te.spalten.entscheidung : te.spalten.wahl}</th>}
              <th>{te.spalten.bezeichnung}</th>
              <th>{te.spalten.feld}</th>
              {mitAlt && <th className={zeilen.every(istZahl) ? rechts : ""}>{te.spalten.alt}</th>}
              <th className={zeilen.every(istZahl) ? rechts : ""}>{te.spalten.neu}</th>
              <th>{te.spalten.herkunft}</th>
            </tr>
          </thead>
          <tbody>
            {zeilen.map((z) => (
              <tr key={z.schluessel} data-einspiel-zeile={z.schluessel}>
                {mitWahl && (
                  <td>
                    {gruppe === "konflikt" ? (
                      <span className="flex flex-col gap-1 text-xs">
                        {(["uebernehmen", "ablegen", "verwerfen"] as const).map((e) => (
                          <label key={e} className="flex items-center gap-1.5 whitespace-nowrap">
                            <input type="radio" name={`k:${z.schluessel}`} value={e} required />
                            {te.konfliktWahl[e]}
                          </label>
                        ))}
                      </span>
                    ) : z.waehlbar ? (
                      <input type="checkbox" name="z" value={z.schluessel} defaultChecked={z.gewaehlt} aria-label={`${te.spalten.wahl}: ${z.bezeichnung} ${z.feld}`} />
                    ) : null}
                  </td>
                )}
                <td>{z.bezeichnung}</td>
                <td>
                  {z.feld}
                  {z.hinweis && <span className="block text-xs text-slate-500">{z.hinweis}</span>}
                </td>
                {mitAlt && (
                  <td className={istZahl(z) ? rechts : ""} data-sortwert={istZahl(z) ? (z.alt ?? "") : undefined}>
                    {z.alt === null ? "" : wertText(z, z.alt, t, f)}
                    {z.altStichtag && z.alt !== null && <span className="block text-xs text-slate-500">{fuelle(te.altStichtag, { datum: f.datum(z.altStichtag) })}</span>}
                  </td>
                )}
                <td className={istZahl(z) ? rechts : ""} data-sortwert={istZahl(z) ? (z.neu ?? "") : undefined}>
                  {gruppe === "fehler" && z.neu === null ? "" : wertText(z, z.neu, t, f)}
                </td>
                <td className="text-xs text-slate-600">
                  {z.fundstelle &&
                    (eingangId ? (
                      <a href={`/api/einspielen/${eingangId}${z.seite ? `#page=${z.seite}` : ""}`} target="_blank" rel="noreferrer" className="underline" title={te.herkunftOeffnen}>
                        {z.fundstelle}
                      </a>
                    ) : (
                      z.fundstelle
                    ))}
                  {z.zitat && <span className="block max-w-md text-slate-500">„{z.zitat}“</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </Tabelle>
      </div>
    </details>
  );
}

function zusammenfassung(v: Vorschlag, t: Texte): string {
  const te = t.einspielen;
  const z = zaehle(v.zeilen);
  const teile = (["neu", "geaendert", "aelter", "konflikt", "ohneStichtag", "unveraendert", "fehler"] as const).filter((g) => z[g] > 0).map((g) => fuelle(te.zusammenfassungTeile[g], { n: z[g] }));
  return teile.length ? fuelle(te.zusammenfassung, { teile: teile.join(", ") }) : te.zusammenfassungLeer;
}

function Kopf({ n, v, t, f }: { n: NachrichtAnsicht; v: Vorschlag; t: Texte; f: Formatierer }) {
  const te = t.einspielen;
  const e = v.erkennung;
  const info = ART_INFO[e.art.art];
  const artGruende = e.art.gruende.map((g) => fuelle(te.artGruende[g.schluessel], g.werte)).join("; ");
  const objektGruende = e.objekt.gruende.map((g) => fuelle(te.objektGruende[g.schluessel], g.werte)).join("; ");
  const zeile = (name: string, wert: ReactNode, grund?: string | null) => (
    <div className="flex flex-wrap gap-x-2 text-sm">
      <dt className="w-24 shrink-0 text-slate-500">{name}</dt>
      <dd className="min-w-0 flex-1">
        {wert}
        {grund && <span className="block text-xs text-slate-500">{grund}</span>}
      </dd>
    </div>
  );
  return (
    <dl className="space-y-1" data-einspiel-kopf>
      {zeile(
        te.kopf.art,
        <>
          <span className="font-medium">{te.arten[e.art.art]}</span> <Marke ton={SICHERHEIT_TON[e.art.sicherheit]}>{te.sicherheit[e.art.sicherheit]}</Marke>
        </>,
        artGruende,
      )}
      {(info.ziel.length > 0 || e.objekt.objekt) &&
        zeile(
          te.kopf.zuordnung,
          e.objekt.objekt ? (
            <>
              <span className="font-medium">{e.objekt.objekt.name}</span> <Marke ton={SICHERHEIT_TON[e.objekt.sicherheit]}>{te.sicherheit[e.objekt.sicherheit]}</Marke>
            </>
          ) : (
            <span className="text-amber-800">{te.kopf.ohneObjekt}</span>
          ),
          objektGruende,
        )}
      {zeile(
        te.kopf.stichtag,
        e.stichtag ? <span className="font-medium">{f.datum(e.stichtag.datum)}</span> : <span className={info.stichtagNoetig ? "text-amber-800" : "text-slate-500"}>{te.kopf.ohneStichtag}</span>,
        e.stichtag ? fuelle(te.stichtagQuellen[e.stichtag.quelle], { beleg: e.stichtag.beleg }) : null,
      )}
      <p className="text-xs text-slate-500">
        {fuelle(te.ki[e.ki], { modell: e.kiModell ?? "" })}
        {n.eingangId && (
          <>
            {" · "}
            <a href={`/api/einspielen/${n.eingangId}`} target="_blank" rel="noreferrer" className="underline">
              {te.dateiOeffnen}
            </a>
          </>
        )}
      </p>
    </dl>
  );
}

function ZuordnungFelder({ v, kandidaten, t }: { v: Vorschlag; kandidaten: Kandidat[]; t: Texte }) {
  const te = t.einspielen;
  const e = v.erkennung;
  const ziel = e.art.art === "KONTOAUSZUG" ? (["kredit"] as const) : ART_INFO[e.art.art].ziel;
  const auswahl = kandidaten.filter((k) => (ziel as readonly string[]).includes(k.art)).sort((a, b) => a.name.localeCompare(b.name, "de"));
  // Kreditvertrag ohne bekannten Kredit: Stammdaten aus dem PDF anlegen („Neuen Kredit anlegen bei …“).
  const neuBei = e.art.art === "KREDITVERTRAG" ? kandidaten.filter((k) => k.art === "gesellschaft").sort((a, b) => a.name.localeCompare(b.name, "de")) : [];
  const fragen = stammFragen(v);
  const feld = "w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm";
  const schnell = v.hindernis === "artUnklar" ? [...new Set([e.art.art, ...e.art.alternativen])].filter((a) => a !== "SONSTIGES") : [];
  return (
    <>
      {schnell.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" data-einspiel-rueckfrage-art>
          <span className="text-sm">{te.rueckfrageArt}</span>
          {schnell.map((a) => (
            <button key={a} type="submit" name="artSchnell" value={a} className="rounded-md bg-white px-2.5 py-1 text-sm font-medium text-slate-800 ring-1 ring-inset ring-slate-300 hover:bg-slate-100">
              {te.arten[a]}
            </button>
          ))}
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block">
          <span className="mb-1 block text-xs text-slate-600">{te.zuordnung.art}</span>
          <select name="art" defaultValue={e.art.art} className={feld}>
            {EINSPIEL_ARTEN.map((a: EinspielArt) => (
              <option key={a} value={a}>
                {te.arten[a]}
              </option>
            ))}
          </select>
        </label>
        {ziel.length > 0 && (
          <label className="block">
            <span className="mb-1 block text-xs text-slate-600">{te.zuordnung.objekt}</span>
            <select name="objekt" defaultValue={e.objekt.objekt ? `${e.objekt.objekt.art}:${e.objekt.objekt.id}` : ""} className={feld}>
              <option value="">{te.zuordnung.objektLeer}</option>
              {auswahl.map((k) => (
                <option key={`${k.art}:${k.id}`} value={`${k.art}:${k.id}`}>
                  {ziel.length > 1 ? `${te.vorbelegungArten[k.art]}: ` : ""}
                  {k.name}
                </option>
              ))}
              {neuBei.map((k) => (
                <option key={`neu:${k.id}`} value={`gesellschaft:${k.id}`}>
                  {fuelle(t.stammdaten.neuerKredit.option, { gesellschaft: k.name })}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="block">
          <span className="mb-1 block text-xs text-slate-600">{te.zuordnung.stichtag}</span>
          <input type="date" name="stichtag" defaultValue={e.stichtag?.datum ?? ""} className={feld} />
        </label>
      </div>
      {neuBei.length > 0 && v.hindernis === "objektFehlt" && <p className="text-sm">{t.stammdaten.neuerKredit.frage}</p>}
      {fragen.length > 0 && (
        <div className="space-y-2" data-einspiel-stammfragen>
          <p className="text-sm font-medium">{t.stammdaten.frageTitel}</p>
          {fragen.map((q) => (
            <label key={q.schluessel} className="block">
              <span className="mb-1 block text-xs text-slate-600">{q.text}</span>
              <select name={`sw:${q.schluessel}`} defaultValue="" className={feld}>
                <option value="">{t.stammdaten.frageLeer}</option>
                {q.kandidaten.map((k) => (
                  <option key={k.wahl} value={k.wahl}>
                    {k.name}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      )}
      <p className="text-xs text-slate-500">{te.zuordnung.hinweis}</p>
    </>
  );
}

type StammFrage = { schluessel: string; text: string; kandidaten: Array<{ wahl: string; name: string }> };

/** Rückfragen der Stammdaten (mehrdeutige Verweise), wie sie der Vorschlag gespeichert hat. */
function stammFragen(v: Vorschlag): StammFrage[] {
  if (typeof v.angaben.stammFragen !== "string") return [];
  try {
    const liste = JSON.parse(v.angaben.stammFragen) as unknown;
    return Array.isArray(liste) ? (liste as StammFrage[]) : [];
  } catch {
    return [];
  }
}

function seitenName(seite: string, t: Texte): string {
  const namen = t.einspielen.seitenNamen as Record<string, string>;
  return namen[seite] ?? (seite.startsWith("/haeuser/") ? namen.haus : seite);
}

function DateiKarte({ n, kandidaten, schreiben, t, f }: { n: NachrichtAnsicht; kandidaten: Kandidat[]; schreiben: boolean; t: Texte; f: Formatierer }) {
  const te = t.einspielen;
  const v = n.vorschlag;
  const rueckgaengig = n.importvorgang?.status === "RUECKGAENGIG";
  const kopfzeile = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="min-w-0 truncate text-base font-semibold" title={n.dateiname ?? ""}>
        {n.dateiname}
      </h3>
      {n.status && <Marke ton={rueckgaengig ? "warnung" : STATUS_TON[n.status]}>{rueckgaengig ? te.status.RUECKGAENGIG : v?.hindernis === "kiGrenze" && n.status === "RUECKFRAGE" ? te.status.wartet : te.status[n.status]}</Marke>}
    </div>
  );
  if (!v) {
    return (
      <article id={`karte-${n.id}`} className="space-y-2 rounded-lg border border-red-200 bg-white p-4" data-einspiel-karte={n.id} data-status={n.status ?? ""}>
        {kopfzeile}
        <p className="text-sm text-red-700">{n.text}</p>
      </article>
    );
  }
  const offen = schreiben && (n.status === "OFFEN" || n.status === "RUECKFRAGE");
  const gruppen = ZEILEN_GRUPPEN.map((g) => ({ g, zeilen: v.zeilen.filter((z) => z.gruppe === g) })).filter((x) => x.zeilen.length > 0);
  const uebernehmbar = !v.hindernis && gruppen.some((x) => x.g !== "unveraendert" && x.g !== "fehler");
  const tabellen = gruppen.map((x) => <ZeilenTabelle key={x.g} gruppe={x.g} zeilen={x.zeilen} eingangId={n.eingangId} offen={offen && uebernehmbar} t={t} f={f} />);
  const fehlendListe = typeof v.angaben.fehlendeEinheiten === "string" && v.angaben.fehlendeEinheiten ? v.angaben.fehlendeEinheiten.split(", ") : [];
  const fehlend = fehlendListe.length ? { anzahl: fehlendListe.length, einheiten: fehlendListe.slice(0, 8).join(", ") + (fehlendListe.length > 8 ? " …" : "") } : null;
  return (
    <article id={`karte-${n.id}`} className="scroll-mt-24 space-y-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm" data-einspiel-karte={n.id} data-status={n.status ?? ""} data-lage={kartenLage(v)}>
      {kopfzeile}
      <Kopf n={n} v={v} t={t} f={f} />
      {(offen || !n.importvorgang?.zusammenfassung) && (
        <p className="text-sm" data-einspiel-zusammenfassung>
          {v.hindernis && v.hindernis !== "nichtsNeues" ? fuelle(te.hindernisse[v.hindernis], { grund: "", spalten: "", bereich: "", ...v.hindernisWerte }) : v.hindernis === "nichtsNeues" ? te.hindernisse.nichtsNeues : zusammenfassung(v, t)}
          {!v.hindernis && typeof v.angaben.neuerKreditText === "string" && <> {v.angaben.neuerKreditText}</>}
        </p>
      )}
      {typeof v.angaben.stammHinweise === "string" && offen && <p className="text-xs text-slate-600">{v.angaben.stammHinweise}</p>}
      {v.angaben.stammKi === "genutzt" && offen && <p className="text-xs text-slate-600">{fuelle(t.stammdaten.kiSpalten, { modell: String(v.angaben.modell ?? "") })}</p>}
      {fehlend && <p className="text-xs text-slate-600">{fuelle(te.fehlendeEinheiten, fehlend)}</p>}
      {offen && v.automatik && !v.automatik.sicher && (
        <p className="text-xs text-slate-600" data-einspiel-automatik>
          {fuelle(te.automatikNicht, { gruende: v.automatik.gruende.map((g) => (t.tagesbericht.gruende as Record<string, string>)[g] ?? g).join("; ") })}
        </p>
      )}
      {n.importvorgang?.automatisch && (
        <p className="text-xs text-slate-600" data-einspiel-automatisch>
          <Marke ton="neutral">{te.automatisch}</Marke> {te.automatischHinweis}
        </p>
      )}
      {v.doppelt && offen && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {fuelle(te.doppelt, { datum: f.datum(v.doppelt.am.slice(0, 10) as never) })}{" "}
          <Link href={`/importe/${v.doppelt.importId}`} className="underline">
            {te.doppeltVorgang}
          </Link>
        </p>
      )}
      {v.hindernis === "seite" && v.seite && offen && (
        <p className="text-sm">
          <Link href={v.seite} className="font-medium underline">
            {fuelle(te.knoepfe.weiter, { seite: seitenName(v.seite, t) })}
          </Link>
        </p>
      )}
      {offen ? (
        <>
          <ZuordnungFormular aktion={karteAendern.bind(null, n.id)} titel={te.knoepfe.zuordnung} anwenden={te.knoepfe.anwenden} laeuft={te.knoepfe.laeuft} offen={(n.status === "RUECKFRAGE" && v.hindernis !== "keinRecht") || stammFragen(v).length > 0}>
            <ZuordnungFelder v={v} kandidaten={kandidaten} t={t} />
          </ZuordnungFormular>
          <KarteFormular aktion={karteAktion.bind(null, n.id)} knoepfe={{ uebernehmen: uebernehmbar ? te.knoepfe.uebernehmen : null, ablegen: te.knoepfe.ablegen, verwerfen: te.knoepfe.verwerfen, laeuft: te.knoepfe.laeuft }} doppelt={v.doppelt ? te.doppeltBestaetigen : null}>
            {tabellen}
          </KarteFormular>
        </>
      ) : (
        <>
          {n.importvorgang?.zusammenfassung && <p className="text-sm text-slate-700">{n.importvorgang.zusammenfassung}</p>}
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm" data-nicht-drucken>
            {n.importvorgang && (
              <Link href={`/importe/${n.importvorgang.id}`} className="underline">
                {te.knoepfe.vorgang}
              </Link>
            )}
            {n.importvorgang && n.status !== "VERWORFEN" && !rueckgaengig && (
              <Link href={`/importe/${n.importvorgang.id}#rueckgaengig`} className="underline">
                {te.knoepfe.rueckgaengig}
              </Link>
            )}
            {n.dokumentId && (
              <a href={`/api/dokumente/${n.dokumentId}`} className="underline" target="_blank" rel="noreferrer">
                {te.knoepfe.dokument}
              </a>
            )}
          </div>
          {tabellen.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-slate-600">{zusammenfassung(v, t)}</summary>
              <div className="mt-2 space-y-2">{tabellen}</div>
            </details>
          )}
        </>
      )}
    </article>
  );
}

function Sammelzeile({ sitzungId, karten, t, schreiben }: { sitzungId: string; karten: NachrichtAnsicht[]; t: Texte; schreiben: boolean }) {
  const te = t.einspielen;
  const offene = karten.filter((n) => n.vorschlag && (n.status === "OFFEN" || n.status === "RUECKFRAGE"));
  const abgelehnt = karten.filter((n) => n.status === "FEHLER").length;
  if (offene.length + abgelehnt < 2) return null;
  const lagen: Record<KartenLage, number> = { bereit: 0, konflikt: 0, rueckfrage: 0, nichtErkannt: 0, ablage: 0, seite: 0, nichts: 0 };
  for (const n of offene) lagen[n.vorschlag!.doppelt && kartenLage(n.vorschlag!) === "bereit" ? "rueckfrage" : kartenLage(n.vorschlag!)]++;
  const teile = [...(Object.keys(lagen) as KartenLage[]).filter((l) => lagen[l] > 0).map((l) => fuelle(te.sammel[l], { n: lagen[l] })), ...(abgelehnt ? [fuelle(te.sammel.fehler, { n: abgelehnt })] : [])];
  const bereit = offene.filter((n) => istBereit(n.vorschlag!)).length;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3" data-einspiel-sammel>
      <p className="text-sm font-medium">{fuelle(te.sammel.text, { anzahl: offene.length + abgelehnt, teile: teile.join(", ") })}</p>
      {schreiben && bereit > 0 && <AktionsKnopf aktion={alleBereitenUebernehmen.bind(null, sitzungId)} text={fuelle(te.knoepfe.alleBereiten, { anzahl: bereit })} laeuft={te.knoepfe.laeuft} />}
    </div>
  );
}

export async function EinspielFenster({ kontext, parameter, pfad }: { kontext: Kontext; parameter: Parameter; pfad: string }) {
  const t = texte(kontext.mandant.sprache);
  const te = t.einspielen;
  const f = formatierer(kontext.mandant);
  const schreiben = darf(kontext.rechte, "einspielen", "schreiben");
  const vorbelegung = await ladeVorbelegung(kontext, ein(parameter.objektArt), ein(parameter.objektId));
  const sitzung = await findeSitzung(kontext, vorbelegung, ein(parameter.sitzung));
  const [nachrichten, sitzungen] = await Promise.all([sitzung ? ladeNachrichten(kontext, sitzung.id) : Promise.resolve([]), ladeSitzungen(kontext)]);
  const offene = nachrichten.some((n) => n.status === "OFFEN" || n.status === "RUECKFRAGE");
  const kandidaten = offene && schreiben ? await ladeKandidaten(kontext) : [];
  const frageIds = nachrichten.flatMap((n) => (n.kiFrageId ? [n.kiFrageId] : []));
  const fragen = frageIds.length && darf(kontext.rechte, "kiAssistent") ? await kontext.db.kiFrage.findMany({ where: { id: { in: frageIds }, benutzerId: kontext.benutzer.id }, select: { id: true, status: true, daten: true, antwort: true, fehler: true } }) : [];
  const objektParameter = vorbelegung ? `&objektArt=${vorbelegung.art}&objektId=${vorbelegung.id}` : "";
  const andere = sitzungen.filter((s) => s.id !== sitzung?.id);

  return (
    <div className="space-y-4" data-einspiel-fenster>
      {sitzung && sitzung.benutzerId === null && (
        <p className="rounded-md bg-sky-50 px-3 py-2 text-sm text-sky-900" data-einspiel-gemeinsam>
          {fuelle(te.gemeinsam, { quelle: (t.tagesbericht.quellen as Record<string, string>)[sitzung.quelle] ?? sitzung.quelle })}{" "}
          <Link href="/tagesbericht" className="underline">
            {t.tagesbericht.titel}
          </Link>
        </p>
      )}
      {vorbelegung && (
        <p className="rounded-md bg-teal-50 px-3 py-2 text-sm text-teal-900" data-einspiel-vorbelegung>
          {fuelle(te.vorbelegung, { art: te.vorbelegungArten[vorbelegung.art], name: vorbelegung.name })}
        </p>
      )}
      {andere.length > 0 && (
        <details className="text-sm" data-nicht-drucken>
          <summary className="cursor-pointer text-slate-600">
            {te.verlauf.frueher} ({andere.length})
          </summary>
          <ul className="mt-2 space-y-1">
            {andere.map((s) => (
              <li key={s.id}>
                <Link href={`${pfad}?sitzung=${s.id}${objektParameter}`} className="underline">
                  {fuelle(te.verlauf.eintrag, { datum: f.datumZeit(s.geaendertAm), anzahl: s.anzahl })}
                </Link>
                {s.dateien.length > 0 && <span className="text-slate-500"> · {s.dateien.join(", ").slice(0, 120)}</span>}
              </li>
            ))}
          </ul>
        </details>
      )}
      {nachrichten.length === 0 && <p className="text-sm text-slate-500">{te.verlauf.leer}</p>}
      {schreiben && (
        <p className="text-sm text-slate-600" data-einspiel-vorlage data-nicht-drucken>
          <a href="/api/einspielen/vorlage" download className="font-medium underline">
            {t.stammdaten.vorlage.herunterladen}
          </a>
          {nachrichten.length === 0 && <> · {t.stammdaten.vorlage.hinweis}</>}
        </p>
      )}
      <div className="space-y-3" data-einspiel-verlauf>
        {nachrichten.map((n) => {
          if (n.rolle === "BENUTZER") {
            return (
              <div key={n.id} className="ml-auto max-w-2xl rounded-lg bg-slate-100 px-3 py-2 text-sm" data-einspiel-nachricht="benutzer">
                <p className="text-xs text-slate-500">
                  {te.verlauf.du} · {f.datumZeit(n.erstelltAm)}
                </p>
                {n.text && <p className="whitespace-pre-wrap">{n.text}</p>}
                {n.dateiname && <p className="text-slate-600">{n.dateiname}</p>}
              </div>
            );
          }
          if (n.dateiname) return <DateiKarte key={n.id} n={n} kandidaten={kandidaten} schreiben={schreiben} t={t} f={f} />;
          const frage = fragen.find((x) => x.id === n.kiFrageId);
          const antwort = frage?.antwort as unknown as GepruefteAntwort | null;
          const daten = frage?.daten as unknown as FrageDaten | null;
          return (
            <div key={n.id} className="space-y-2 rounded-lg border border-slate-200 bg-white p-4" data-einspiel-nachricht="antwort">
              <p className="text-xs text-slate-500">{te.frage.antwort}</p>
              {n.text && <p className="text-sm">{n.text}</p>}
              {frage && (frage.status === "FEHLER" || !antwort || !daten ? <p className="text-sm text-red-700">{frage.fehler ?? t.ki.fehlerFormat}</p> : <AntwortAnsicht antwort={antwort} daten={daten} t={t} f={f} waehrung={kontext.mandant.waehrung} />)}
              {frage && (
                <Link href={`/ki-fragen/${frage.id}`} className="text-sm underline">
                  {te.frage.ansehen}
                </Link>
              )}
            </div>
          );
        })}
      </div>
      {sitzung && <Sammelzeile sitzungId={sitzung.id} karten={nachrichten} t={t} schreiben={schreiben} />}
      {schreiben ? (
        <EinspielEingabe
          sitzungId={sitzung?.id ?? null}
          objektArt={vorbelegung?.art ?? null}
          objektId={vorbelegung?.id ?? null}
          maxMb={MAX_DOKUMENT_MB}
          texte={{ ...te.eingabe, neu: te.verlauf.neu }}
        />
      ) : (
        <p className="text-sm text-slate-600">{te.eingabe.keinRecht}</p>
      )}
    </div>
  );
}
