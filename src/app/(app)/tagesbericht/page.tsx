import Link from "next/link";
import { Formular } from "@/components/formular";
import { Feld, Kachel, Kacheln, Karte, Leer, Marke, Seitenkopf, Tabelle } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { ladeLieferungen } from "@/lib/daten/lieferungen";
import { ladeTagesbericht } from "@/lib/daten/tagesbericht";
import { heute, istIsoDatum, type IsoDatum } from "@/lib/datum";
import { formatierer } from "@/lib/format";
import { berichtSenden } from "./aktionen";

/** Heute → Tagesbericht: was über Import-Adresse und Team-Postfach hereinkam (automatisch, wartet, abgelehnt). */
export default async function TagesberichtSeite({ searchParams }: PageProps<"/tagesbericht">) {
  const kontext = await pruefeZugriff("einspielen");
  const t = texte(kontext.mandant.sprache);
  const tb = t.tagesbericht;
  const f = formatierer(kontext.mandant);
  const roh = (await searchParams).tag;
  const tag: IsoDatum = typeof roh === "string" && istIsoDatum(roh) && roh <= heute() ? (roh as IsoDatum) : heute();
  // Gemeinsame Eingänge betreffen den ganzen Bestand: nur für Benutzer ohne eingeschränkten Datenumfang.
  const sicht = await sichtbarkeit(kontext);
  const ganz = sicht.hausIds === "alle" && sicht.gesellschaftIds === "alle";
  const b = ganz ? await ladeTagesbericht(kontext.db, tag) : { tag, mails: 0, quarantaene: 0, automatisch: [], wartet: [], abgelehnt: [] };
  const arten = t.einspielen.arten as Record<string, string>;
  const importArten = t.importprotokoll.arten as Record<string, string>;
  const gruende = tb.gruende as Record<string, string>;
  const quellen = tb.quellen as Record<string, string>;
  const schreiben = darf(kontext.rechte, "einspielen", "schreiben");
  const angehalten = ganz ? await kontext.db.teamPostfach.findMany({ where: { pausiertGrund: { not: null } }, select: { id: true, adresse: true } }) : [];
  const lieferungenFehlen = ganz ? (await ladeLieferungen(kontext)).fehlt : 0;
  const einrichten = kontext.rolle === "ADMIN" && darf(kontext.rechte, "teamPostfach", "schreiben");
  return (
    <div className="max-w-6xl space-y-6">
      <Seitenkopf titel={tb.titel} beschreibung={tb.beschreibung} />
      {!ganz ? (
        <Leer>{t.stammdaten.ganzerBestand}</Leer>
      ) : (
        <>
          <form method="get" className="flex flex-wrap items-end gap-3" data-bericht-tag>
            <div className="w-48">
              <Feld name="tag" label={tb.tag} typ="date" wert={tag} />
            </div>
            <button type="submit" className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
              {tb.anzeigen}
            </button>
            <span className="pb-2 text-sm text-slate-600">
              {f.datum(tag)}
              {tag === heute() ? ` (${tb.heute})` : ""}
            </span>
          </form>

          {angehalten.map((p) => (
            <p key={p.id} className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" data-postfach-angehalten>
              {fuelle(t.teamPostfach.angehaltenHinweis, { adresse: p.adresse })}{" "}
              {einrichten && (
                <Link href="/team-postfach" className="underline">
                  {t.teamPostfach.zurEinrichtung}
                </Link>
              )}
            </p>
          ))}
          {lieferungenFehlen > 0 && (
            <p className="rounded-md border border-slate-200 bg-white p-3 text-sm text-slate-700" data-lieferungen-fehlen>
              {fuelle(t.lieferungen.heuteHinweis, { anzahl: lieferungenFehlen })}{" "}
              <Link href="/lieferungen" className="underline">
                {t.lieferungen.heuteLink}
              </Link>
            </p>
          )}

          <Kacheln>
            <Kachel titel={tb.kacheln.mails} wert={b.mails} />
            <Kachel titel={tb.kacheln.automatisch} wert={b.automatisch.length} />
            <Kachel titel={tb.kacheln.wartet} wert={b.wartet.length} ton={b.wartet.length > 0 ? "warnung" : undefined} />
            <Kachel titel={tb.kacheln.quarantaene} wert={b.quarantaene} />
            <Kachel titel={tb.kacheln.abgelehnt} wert={b.abgelehnt.length} />
          </Kacheln>

          <Karte titel={tb.automatischTitel} einklappbar={false}>
            <p className="-mt-2 mb-3 text-sm text-slate-600">{tb.automatischHinweis}</p>
            {b.automatisch.length === 0 ? (
              <Leer>{tb.automatischLeer}</Leer>
            ) : (
              <Tabelle>
                <thead>
                  <tr>
                    <th>{tb.spalten.zeit}</th>
                    <th>{tb.spalten.datei}</th>
                    <th>{tb.spalten.art}</th>
                    <th>{tb.spalten.quelle}</th>
                    <th>{tb.spalten.ergebnis}</th>
                    <th data-nicht-sortieren>{tb.spalten.aktion}</th>
                  </tr>
                </thead>
                <tbody>
                  {b.automatisch.map((x) => (
                    <tr key={x.id} data-bericht-automatisch={x.id}>
                      <td className="whitespace-nowrap" data-sortwert={x.zeit.toISOString()}>
                        {f.datumZeit(x.zeit)}
                      </td>
                      <td>{x.dateiname}</td>
                      <td>{importArten[x.art] ?? x.art}</td>
                      <td>{quellen[x.quelle] ?? x.quelle}</td>
                      <td>
                        {x.zusammenfassung} {x.rueckgaengig && <Marke ton="neutral">{tb.rueckgaengig}</Marke>}
                      </td>
                      <td>
                        <Link href={`/importe/${x.id}`} className="underline">
                          {tb.ansehen}
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Tabelle>
            )}
          </Karte>

          <Karte titel={tb.wartetTitel} einklappbar={false}>
            <p className="-mt-2 mb-3 text-sm text-slate-600">{tb.wartetHinweis}</p>
            {b.wartet.length === 0 ? (
              <Leer>{tb.wartetLeer}</Leer>
            ) : (
              <Tabelle>
                <thead>
                  <tr>
                    <th>{tb.spalten.zeit}</th>
                    <th>{tb.spalten.datei}</th>
                    <th>{tb.spalten.absender}</th>
                    <th>{tb.spalten.art}</th>
                    <th>{tb.spalten.objekt}</th>
                    <th>{tb.spalten.stichtag}</th>
                    <th>{tb.spalten.grund}</th>
                    <th data-nicht-sortieren>{tb.spalten.aktion}</th>
                  </tr>
                </thead>
                <tbody>
                  {b.wartet.map((x) => (
                    <tr key={x.id} data-bericht-wartet={x.id}>
                      <td className="whitespace-nowrap" data-sortwert={x.zeit.toISOString()}>
                        {f.datumZeit(x.zeit)}
                      </td>
                      <td>{x.dateiname}</td>
                      <td className="text-xs">{x.absender ?? t.allgemein.unbekannt}</td>
                      <td>{x.art ? (arten[x.art] ?? x.art) : t.allgemein.unbekannt}</td>
                      <td>{x.objekt ?? t.allgemein.unbekannt}</td>
                      <td data-sortwert={x.stichtag ?? ""}>{x.stichtag ? f.datum(x.stichtag) : t.allgemein.unbekannt}</td>
                      <td className="text-xs text-slate-600">{x.gruende.map((g) => gruende[g] ?? g).join("; ")}</td>
                      <td>
                        <Link href={`/einspielen?sitzung=${x.sitzungId}#karte-${x.id}`} className="underline">
                          {tb.pruefen}
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Tabelle>
            )}
            {b.quarantaene > 0 && (
              <p className="mt-3 text-sm text-slate-700">
                {fuelle(tb.quarantaeneText, { anzahl: b.quarantaene })}{" "}
                <Link href="/posteingang?ansicht=quarantaene" className="underline">
                  {tb.quarantaeneLink}
                </Link>
              </p>
            )}
          </Karte>

          <Karte titel={tb.abgelehntTitel} einklappbar={false}>
            {b.abgelehnt.length === 0 ? (
              <Leer>{tb.abgelehntLeer}</Leer>
            ) : (
              <Tabelle>
                <thead>
                  <tr>
                    <th>{tb.spalten.zeit}</th>
                    <th>{tb.spalten.datei}</th>
                    <th>{tb.spalten.quelle}</th>
                    <th>{tb.spalten.ergebnis}</th>
                  </tr>
                </thead>
                <tbody>
                  {b.abgelehnt.map((x) => (
                    <tr key={x.id}>
                      <td className="whitespace-nowrap" data-sortwert={x.zeit.toISOString()}>
                        {f.datumZeit(x.zeit)}
                      </td>
                      <td>{x.dateiname}</td>
                      <td>{quellen[x.quelle] ?? x.quelle}</td>
                      <td>{x.text}</td>
                    </tr>
                  ))}
                </tbody>
              </Tabelle>
            )}
          </Karte>

          {schreiben && <Formular aktion={berichtSenden.bind(null, tag)} absenden={tb.senden} art="sekundaer" />}
        </>
      )}
    </div>
  );
}
