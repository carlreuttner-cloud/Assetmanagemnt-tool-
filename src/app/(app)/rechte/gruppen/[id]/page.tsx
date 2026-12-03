import { notFound } from "next/navigation";
import { Formular } from "@/components/formular";
import { Feld, Felder, Karte, Seitenkopf } from "@/components/ui";
import { texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { BEREICHE } from "@/lib/auth/rechte";
import { ladeRechteverwaltung } from "@/lib/daten/rechte";
import { DOKUMENT_KATEGORIEN } from "@/lib/dokument-vorschlag";
import { DETAIL_REITER, FESTE_REITER, seitenJeEbene } from "@/lib/navigation";
import { gruppeLoeschen, gruppeSpeichern } from "../../aktionen";
import { AusschnittTabelle } from "../../ausschnitt-teile";
import { Haken, ReiterAuswahl } from "../../felder";

export default async function GruppePage({ params }: PageProps<"/rechte/gruppen/[id]">) {
  const kontext = await pruefeZugriff("benutzerverwaltung");
  const { id } = await params;
  const t = texte(kontext.mandant.sprache);
  const tr = t.rechte;
  const v = await ladeRechteverwaltung(kontext);
  const g = v.gruppen.find((x) => x.id === id);
  if (!g) notFound();
  const loeschen = gruppeLoeschen.bind(null, id);
  const reiterGruppen = seitenJeEbene().map((n) => ({
    schluessel: n.schluessel,
    text: t.navigationEbenen[n.schluessel],
    reiter: n.seiten
      .filter((r) => !FESTE_REITER.includes(r.pfad))
      .map((r) => ({ pfad: r.pfad, text: t.navigation[r.textSchluessel], an: !g.rechte.reiterAus.includes(r.pfad), detail: DETAIL_REITER.includes(r.pfad) })),
  })).filter((n) => n.reiter.length > 0);

  return (
    <div className="space-y-6">
      <Seitenkopf titel={g.name} beschreibung={g.beschreibung ?? undefined} zurueck={{ href: "/rechte", text: tr.titel }} />
      <Formular aktion={gruppeSpeichern} absenden={t.allgemein.speichern}>
        <input type="hidden" name="id" value={g.id} />
        <Karte>
          <Felder>
            <Feld name="name" label={tr.name} wert={g.name} pflicht />
            <Feld name="beschreibung" label={tr.beschreibungFeld} wert={g.beschreibung} />
          </Felder>
        </Karte>

        <Karte titel={tr.rechteJeBereich}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {BEREICHE.map((b) => (
              <label key={b} className="block text-sm">
                <span className="font-medium text-slate-700">{tr.bereiche[b]}</span>
                <select name={`b_${b}`} defaultValue={g.rechte.bereiche[b] ?? ""} className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm">
                  <option value="">{tr.stufen.aus}</option>
                  <option value="lesen">{tr.stufen.lesen}</option>
                  <option value="schreiben">{tr.stufen.schreiben}</option>
                </select>
              </label>
            ))}
          </div>
          <div className="mt-4">
            <Haken name="details" wert="an" an={g.rechte.hausverwaltungsdetails} text={tr.details} hinweis={tr.detailsHinweis} />
          </div>
        </Karte>

        <Karte titel={tr.reiter}>
          <p className="mb-3 text-xs text-slate-500">{tr.reiterHinweis}</p>
          <ReiterAuswahl gruppen={reiterGruppen} texte={{ gruppeAn: tr.gruppeAn, gruppeAus: tr.gruppeAus, detailsHinweis: tr.detailsHinweis, detailsKurz: tr.detailsKurz }} />
        </Karte>

        <Karte titel={tr.dokumenttypen}>
          <div className="space-y-2 text-sm">
            <label className="flex items-center gap-2">
              <input type="radio" name="dokumentModus" value="alle" defaultChecked={g.rechte.dokumenttypen === null} />
              {tr.alleDokumenttypen}
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="dokumentModus" value="auswahl" defaultChecked={g.rechte.dokumenttypen !== null} />
              {tr.dokumenttypen}:
            </label>
            <div className="grid gap-1 pl-6 sm:grid-cols-2 lg:grid-cols-3">
              {DOKUMENT_KATEGORIEN.map((k) => (
                <Haken key={k.name} name="dokumenttyp" wert={k.name} an={g.rechte.dokumenttypen?.includes(k.name) ?? false} text={k.name} />
              ))}
            </div>
            <p className="text-xs text-slate-500">{tr.dokumenttypenHinweis}</p>
          </div>
        </Karte>

        <Karte titel={tr.umfang}>
          <p className="mb-3 text-xs text-slate-500">{tr.umfangHinweis}</p>
          <Haken name="alleDaten" wert="an" an={g.rechte.alleDaten} text={tr.alleDaten} />
          <div className="mt-4 grid gap-6 lg:grid-cols-4">
            <fieldset>
              <legend className="mb-1 text-sm font-medium text-slate-700">{tr.ausschnitt.hausverwaltungen}</legend>
              <p className="mb-1 text-xs text-slate-500">{tr.umfangHvHinweis}</p>
              {v.hausverwaltungen.map((h) => (
                <Haken key={h.id} name="hausverwaltung" wert={h.id} an={g.freigaben.hausverwaltungIds.includes(h.id)} text={h.name} />
              ))}
            </fieldset>
            <fieldset>
              <legend className="mb-1 text-sm font-medium text-slate-700">{tr.portfolios}</legend>
              {v.portfolios.map((p) => (
                <Haken key={p.id} name="portfolio" wert={p.id} an={g.freigaben.portfolioIds.includes(p.id)} text={p.name} />
              ))}
            </fieldset>
            <fieldset>
              <legend className="mb-1 text-sm font-medium text-slate-700">{tr.gesellschaften}</legend>
              {v.gesellschaften.map((x) => (
                <Haken key={x.id} name="gesellschaft" wert={x.id} an={g.freigaben.gesellschaftIds.includes(x.id)} text={x.name} />
              ))}
            </fieldset>
            <fieldset className="max-h-80 overflow-y-auto">
              <legend className="mb-1 text-sm font-medium text-slate-700">{tr.haeuser}</legend>
              {v.haeuser.map((h) => (
                <Haken key={h.id} name="haus" wert={h.id} an={g.freigaben.hausIds.includes(h.id)} text={h.bezeichnung} />
              ))}
            </fieldset>
          </div>
        </Karte>

        <Karte titel={tr.mitglieder}>
          <div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
            {v.benutzer.map((b) => (
              <Haken key={b.mitgliedschaftId} name="mitglied" wert={b.mitgliedschaftId} an={g.mitglieder.includes(b.mitgliedschaftId)} text={`${b.name} (${t.rollen[b.rolle]})`} />
            ))}
          </div>
        </Karte>
      </Formular>

      <Karte titel={tr.ausschnitt.karte}>
        <p className="mb-3 text-xs text-slate-500">{tr.ausschnitt.karteHinweis}</p>
        <AusschnittTabelle ausschnitte={g.ausschnitte} v={v} t={t} link={(b) => `/rechte/ausschnitt?gruppe=${g.id}&bereich=${b}`} />
      </Karte>

      <Formular aktion={loeschen} absenden={tr.gruppeLoeschen} art="gefahr" bestaetigen={t.allgemein.loeschenBestaetigen} />
    </div>
  );
}
