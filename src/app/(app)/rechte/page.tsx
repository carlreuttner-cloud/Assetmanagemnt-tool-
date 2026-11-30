import Link from "next/link";
import { Formular } from "@/components/formular";
import { Auswahl, Feld, Felder, Karte, Leer, Seitenkopf, Tabelle, knopfKlasse } from "@/components/ui";
import { fuelle, texte, type Texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { AUSSCHNITT_BEREICHE, BEREICHE, VORLAGEN, type Bereich } from "@/lib/auth/rechte";
import { ladeRechteverwaltung, type GruppenZeile } from "@/lib/daten/rechte";
import { formatierer } from "@/lib/format";
import { DEMO_DATENSAETZE } from "@/lib/demo/pruefung";
import { ladeDemoMandant } from "@/lib/demo/zuruecksetzen";
import { ansichtStarten, gruppeAnlegen } from "./aktionen";
import { AusschnittMarke } from "./ausschnitt-teile";
import { demoZuruecksetzen } from "./demo-aktion";
import { BenutzerZelle, DetailsZelle, GruppenZelle } from "./zellen";

/** Spalten der Rechte-Tabelle (die Rechteverwaltung selbst bleibt Admins vorbehalten). */
const SPALTEN = BEREICHE.filter((b) => b !== "benutzerverwaltung");

const mitAusschnitt = (b: Bereich) => (AUSSCHNITT_BEREICHE as readonly string[]).includes(b);

function umfangText(g: GruppenZeile, t: Texte) {
  const tr = t.rechte;
  if (g.rechte.alleDaten) return tr.alleDatenKurz;
  const { portfolioIds, gesellschaftIds, hausIds, hausverwaltungIds } = g.freigaben;
  if (portfolioIds.length + gesellschaftIds.length + hausIds.length + hausverwaltungIds.length === 0) return tr.keinUmfang;
  const teile = [fuelle(tr.umfangZusammenfassung, { portfolios: portfolioIds.length, gesellschaften: gesellschaftIds.length, haeuser: hausIds.length })];
  if (hausverwaltungIds.length > 0) teile.push(fuelle(tr.umfangHausverwaltungen, { anzahl: hausverwaltungIds.length }));
  return teile.join(", ");
}

export default async function RechtePage() {
  const kontext = await pruefeZugriff("benutzerverwaltung");
  const t = texte(kontext.mandant.sprache);
  const tr = t.rechte;
  const f = formatierer(kontext.mandant);
  const v = await ladeRechteverwaltung(kontext);
  const mandant = await ladeDemoMandant(kontext.mandant.id);
  const td = t.demoReset;
  // Nur für Demo-Mandanten mit hinterlegtem Datensatz und nur für Admins (nicht in „Ansicht als …“)
  const demoReset = mandant.istDemo && (DEMO_DATENSAETZE as readonly string[]).includes(mandant.slug) && kontext.rolle === "ADMIN" && !kontext.ansichtAls;
  const gruppeName = new Map(v.gruppen.map((g) => [g.id, g.name]));
  const kopf = (
    <tr>
      <th>{tr.name}</th>
      {SPALTEN.map((b) => (
        <th key={b} className="text-center" title={tr.bereiche[b]}>
          {tr.bereicheKurz[b]}
        </th>
      ))}
      <th className="text-center" title={tr.detailsHinweis}>
        {tr.detailsKurz}
      </th>
      <th>{tr.umfang}</th>
    </tr>
  );

  return (
    <div className="space-y-6">
      <Seitenkopf
        titel={tr.titel}
        beschreibung={tr.beschreibung}
        aktionen={
          <div className="flex flex-wrap gap-2">
            <Link href="/rechte/anmeldung" className={knopfKlasse("sekundaer")}>
              {t.anmeldung.link}
            </Link>
            <Link href="/rechte/anmeldeprotokoll" className={knopfKlasse("sekundaer")}>
              {t.anmeldeprotokoll.titel}
            </Link>
            <Link href="/rechte/branding" className={knopfKlasse("sekundaer")}>
              {t.branding.link}
            </Link>
            <Link href="/rechte/api-schluessel" className={knopfKlasse("sekundaer")}>
              {t.apiSchluessel.link}
            </Link>
          </div>
        }
      />
      <p className="text-xs text-slate-500">
        {tr.klickHinweis} {tr.legende} {tr.ausschnitt.legende}
      </p>

      <Karte titel={tr.gruppen}>
        {v.gruppen.length === 0 ? (
          <Leer>{tr.keineGruppen}</Leer>
        ) : (
          <div className="rechte-matrix [&_td]:!px-1.5 [&_th]:!px-1.5 [&_th]:!text-[10px]">
          <Tabelle>
            <thead>{kopf}</thead>
            <tbody>
              {v.gruppen.map((g) => (
                <tr key={g.id} data-gruppe={g.name}>
                  <td>
                    <Link href={`/rechte/gruppen/${g.id}`} className="font-medium hover:underline">
                      {g.name}
                    </Link>
                    <div className="text-xs text-slate-500">
                      {g.vorlage ? `${tr.vorlage}: ${tr.vorlagen[g.vorlage as keyof typeof tr.vorlagen]} · ` : ""}
                      {g.mitglieder.length} {tr.mitglieder}
                    </div>
                  </td>
                  {SPALTEN.map((b) => (
                    <td key={b} className="text-center">
                      <GruppenZelle gruppeId={g.id} bereich={b} stufe={g.rechte.bereiche[b] ?? "aus"} t={t} name={`${g.name} · ${tr.bereiche[b]}`} />
                      {mitAusschnitt(b) && g.rechte.bereiche[b] && <AusschnittMarke href={`/rechte/ausschnitt?gruppe=${g.id}&bereich=${b}`} ziele={g.ausschnitte[b]} v={v} t={t} />}
                    </td>
                  ))}
                  <td className="text-center">
                    <DetailsZelle felder={{ gruppeId: g.id }} an={g.rechte.hausverwaltungsdetails} t={t} name={g.name} />
                  </td>
                  <td className="text-xs text-slate-600">{umfangText(g, t)}</td>
                </tr>
              ))}
            </tbody>
          </Tabelle>
          </div>
        )}
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-medium text-slate-700">{tr.neueGruppe}</summary>
          <div className="mt-3 max-w-2xl">
            <Formular aktion={gruppeAnlegen} absenden={tr.neueGruppe}>
              <Felder>
                <Feld name="name" label={tr.name} pflicht />
                <Auswahl name="vorlage" label={tr.vorlage} optionen={VORLAGEN.map((x) => ({ wert: x, text: tr.vorlagen[x] }))} pflicht hinweis={tr.vorlageHinweis} />
                <Feld name="beschreibung" label={tr.beschreibungFeld} breit />
              </Felder>
            </Formular>
          </div>
        </details>
      </Karte>

      <Karte titel={tr.benutzer}>
        <div className="rechte-matrix [&_td]:!px-1.5 [&_th]:!px-1.5 [&_th]:!text-[10px]">
        <Tabelle>
          <thead>{kopf}</thead>
          <tbody>
            {v.benutzer.map((b) => {
              const admin = b.rolle === "ADMIN";
              return (
                <tr key={b.mitgliedschaftId} data-benutzer={b.email}>
                  <td>
                    <Link href={`/rechte/benutzer/${b.mitgliedschaftId}`} className="font-medium hover:underline">
                      {b.name}
                    </Link>
                    <div className="text-xs text-slate-500">
                      {t.rollen[b.rolle]} · {b.gruppenIds.length > 0 ? b.gruppenIds.map((id) => gruppeName.get(id)).join(", ") : tr.keineGruppe}
                    </div>
                    {kontext.rolle === "ADMIN" && b.mitgliedschaftId !== kontext.mitgliedschaftId && (
                      <form action={ansichtStarten} className="mt-1">
                        <input type="hidden" name="mitgliedschaftId" value={b.mitgliedschaftId} />
                        <button className="text-xs text-teal-700 hover:underline" title={tr.ansichtAlsTitel}>
                          {tr.ansichtAls}
                        </button>
                      </form>
                    )}
                  </td>
                  {SPALTEN.map((bereich: Bereich) => (
                    <td key={bereich} className="text-center">
                      <BenutzerZelle
                        mitgliedschaftId={b.mitgliedschaftId}
                        bereich={bereich}
                        stufe={b.wirksam.bereiche[bereich] ?? "aus"}
                        einzel={b.einzel?.bereiche?.[bereich] !== undefined}
                        t={t}
                        name={`${b.name} · ${tr.bereiche[bereich]}`}
                        aktiv={!admin}
                      />
                      {!admin && mitAusschnitt(bereich) && b.wirksam.bereiche[bereich] && (
                        <AusschnittMarke href={`/rechte/ausschnitt?benutzer=${b.mitgliedschaftId}&bereich=${bereich}`} ziele={b.ausschnitte[bereich]} v={v} t={t} ausGruppe={!!b.bereichsUmfang[bereich]} />
                      )}
                    </td>
                  ))}
                  <td className="text-center">
                    <DetailsZelle
                      felder={{ mitgliedschaftId: b.mitgliedschaftId }}
                      an={b.wirksam.hausverwaltungsdetails}
                      einzel={b.einzel?.hausverwaltungsdetails != null}
                      t={t}
                      name={b.name}
                      benutzer
                      aktiv={!admin}
                    />
                  </td>
                  <td className="text-xs text-slate-600" title={admin ? tr.adminHinweis : undefined}>
                    {b.umfang.gesellschaftIds === "alle"
                      ? tr.alleDatenKurz
                      : fuelle(tr.umfangBenutzer, { gesellschaften: b.umfang.gesellschaftIds.length, haeuser: b.umfang.hausIds === "alle" ? "–" : b.umfang.hausIds.length })}
                    {b.freigaben.some((x) => !x.freigabe) && <div>{b.freigaben.filter((x) => !x.freigabe).length} {tr.sperre}</div>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Tabelle>
        </div>
      </Karte>

      {demoReset && (
        <Karte titel={td.titel}>
          <div className="max-w-2xl space-y-3 text-sm text-slate-700">
            <p>{fuelle(td.erklaerung, { mandant: mandant.name })}</p>
            <p>{td.bleibt}</p>
            <Formular aktion={demoZuruecksetzen} absenden={td.knopf} art="gefahr" laeuftText={td.laeuft} zuruecksetzen>
              <Feld name="mandantName" label={fuelle(td.eingabe, { mandant: mandant.name })} pflicht />
            </Formular>
          </div>
        </Karte>
      )}

      <Karte titel={tr.protokoll}>
        {v.protokoll.length === 0 ? (
          <Leer>{tr.protokollLeer}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{tr.wann}</th>
                <th>{tr.wer}</th>
                <th>{tr.was}</th>
              </tr>
            </thead>
            <tbody>
              {v.protokoll.map((p) => {
                const werte = (p.neueWerte ?? p.alteWerte) as Record<string, unknown> | null;
                const name = typeof werte?.name === "string" ? ` „${werte.name}“` : "";
                return (
                  <tr key={p.id}>
                    <td className="whitespace-nowrap">{f.datumZeit(p.zeitpunkt)}</td>
                    <td>{p.benutzer?.name ?? "–"}</td>
                    <td>
                      {tr.protokollTabellen[p.tabelle as keyof typeof tr.protokollTabellen] ?? p.tabelle}
                      {name} {p.tabelle === "Mandant" ? td.protokoll : tr.aktionen[p.aktion]}
                    </td>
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
