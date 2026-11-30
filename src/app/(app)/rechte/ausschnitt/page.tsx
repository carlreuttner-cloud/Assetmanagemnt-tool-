import { notFound } from "next/navigation";
import { Formular } from "@/components/formular";
import { Karte, Seitenkopf } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { AUSSCHNITT_BEREICHE, DATEN_BEREICHE, KERN_BEREICHE, type Bereich } from "@/lib/auth/rechte";
import { ladeRechteverwaltung, type Ziele } from "@/lib/daten/rechte";
import { ausschnittSpeichern } from "../aktionen";
import { Haken } from "../felder";

const LEER: Ziele = { portfolioIds: [], gesellschaftIds: [], hausIds: [], hausverwaltungIds: [] };

/** Ausschnitt eines Bereichs für eine Gruppe (?gruppe=) oder einen Benutzer (?benutzer=) festlegen. */
export default async function AusschnittPage({ searchParams }: PageProps<"/rechte/ausschnitt">) {
  const kontext = await pruefeZugriff("benutzerverwaltung");
  const sp = await searchParams;
  const eins = (x: string | string[] | undefined) => (Array.isArray(x) ? x[0] : x) ?? "";
  const bereich = eins(sp.bereich) as Bereich;
  if (!(AUSSCHNITT_BEREICHE as readonly string[]).includes(bereich)) notFound();
  const t = texte(kontext.mandant.sprache);
  const tr = t.rechte;
  const ta = tr.ausschnitt;
  const v = await ladeRechteverwaltung(kontext);
  const gruppe = v.gruppen.find((g) => g.id === eins(sp.gruppe));
  const benutzer = gruppe ? undefined : v.benutzer.find((b) => b.mitgliedschaftId === eins(sp.benutzer));
  if (!gruppe && !benutzer) notFound();
  const name = gruppe?.name ?? benutzer!.name;
  const ziele = (gruppe ?? benutzer!).ausschnitte[bereich] ?? LEER;
  const eingeschraenkt = ziele.portfolioIds.length + ziele.gesellschaftIds.length + ziele.hausIds.length + ziele.hausverwaltungIds.length > 0;
  const zurueck = gruppe ? { href: `/rechte/gruppen/${gruppe.id}`, text: gruppe.name } : { href: `/rechte/benutzer/${benutzer!.mitgliedschaftId}`, text: benutzer!.name };
  const wirkung = (DATEN_BEREICHE as readonly string[]).includes(bereich) ? ta.wirkungDaten : (KERN_BEREICHE as readonly string[]).includes(bereich) ? ta.wirkungKern : ta.wirkungSeiten;
  const wirksam = benutzer?.bereichsUmfang[bereich];

  return (
    <div className="space-y-6">
      <Seitenkopf titel={fuelle(ta.titel, { bereich: tr.bereiche[bereich], name })} beschreibung={gruppe ? ta.fuerGruppe : ta.fuerBenutzer} zurueck={zurueck} />
      <Karte titel={ta.regel}>
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
          <li>{ta.regelEng}</li>
          <li>{wirkung}</li>
          <li>{gruppe ? ta.regelGruppen : ta.regelBenutzer}</li>
          <li>{ta.regelHausverwaltung}</li>
        </ul>
        {wirksam && (
          <p className="mt-3 text-sm font-medium text-slate-800" data-wirksam-ausschnitt>
            {fuelle(ta.wirksam, { gesellschaften: wirksam.gesellschaftIds === "alle" ? ta.alle : wirksam.gesellschaftIds.length, haeuser: wirksam.hausIds === "alle" ? ta.alle : wirksam.hausIds.length })}
          </p>
        )}
      </Karte>
      <Formular aktion={ausschnittSpeichern} absenden={t.allgemein.speichern}>
        <input type="hidden" name="bereich" value={bereich} />
        {gruppe ? <input type="hidden" name="gruppeId" value={gruppe.id} /> : <input type="hidden" name="mitgliedschaftId" value={benutzer!.mitgliedschaftId} />}
        <Karte titel={ta.auswahl}>
          <div className="space-y-2 text-sm">
            <label className="flex items-center gap-2">
              <input type="radio" name="modus" value="" defaultChecked={!eingeschraenkt} />
              {ta.wieGrund}
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="modus" value="eingeschraenkt" defaultChecked={eingeschraenkt} />
              {ta.eingeschraenkt}
            </label>
          </div>
          <div className="mt-4 grid gap-6 lg:grid-cols-4">
            <fieldset>
              <legend className="mb-1 text-sm font-medium text-slate-700">{ta.hausverwaltungen}</legend>
              <p className="mb-1 text-xs text-slate-500">{ta.hausverwaltungenHinweis}</p>
              {v.hausverwaltungen.map((h) => (
                <Haken key={h.id} name="hausverwaltung" wert={h.id} an={ziele.hausverwaltungIds.includes(h.id)} text={h.name} />
              ))}
              {v.hausverwaltungen.length === 0 && <p className="text-xs text-slate-500">–</p>}
            </fieldset>
            <fieldset>
              <legend className="mb-1 text-sm font-medium text-slate-700">{tr.portfolios}</legend>
              {v.portfolios.map((p) => (
                <Haken key={p.id} name="portfolio" wert={p.id} an={ziele.portfolioIds.includes(p.id)} text={p.name} />
              ))}
            </fieldset>
            <fieldset className="max-h-96 overflow-y-auto">
              <legend className="mb-1 text-sm font-medium text-slate-700">{tr.gesellschaften}</legend>
              {v.gesellschaften.map((x) => (
                <Haken key={x.id} name="gesellschaft" wert={x.id} an={ziele.gesellschaftIds.includes(x.id)} text={x.name} />
              ))}
            </fieldset>
            <fieldset className="max-h-96 overflow-y-auto">
              <legend className="mb-1 text-sm font-medium text-slate-700">{tr.haeuser}</legend>
              {v.haeuser.map((h) => (
                <Haken key={h.id} name="haus" wert={h.id} an={ziele.hausIds.includes(h.id)} text={h.bezeichnung} />
              ))}
            </fieldset>
          </div>
        </Karte>
      </Formular>
    </div>
  );
}
