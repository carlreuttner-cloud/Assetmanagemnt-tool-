import { Formular } from "@/components/formular";
import { Ankreuzfeld, Karte, Leer, Seitenkopf } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { ladeAnfragePosten } from "@/lib/daten/mailversand";
import { entwuerfeJeHausverwaltung } from "@/lib/mailversand";
import { einParam } from "@/lib/filter";
import { entwuerfeErstellen } from "../aktionen";

/** Vorschau der Anfragen je Hausverwaltung; gespeichert wird erst als Entwurf, verschickt wird nichts. */
export default async function NeueAnfrageSeite({ searchParams }: PageProps<"/mailversand/neu">) {
  const kontext = await pruefeZugriff("mieter", "schreiben");
  const t = texte(kontext.mandant.sprache);
  const tm = t.mailversand;
  const sp = await searchParams;
  const anlass = sp.anlass === "RUECKSTAND" ? "RUECKSTAND" : "MIETERHOEHUNG";
  const mv = einParam(sp.mv);
  const g = einParam(sp.g);
  const posten = kontext.rechte.hausverwaltungsdetails ? await ladeAnfragePosten(kontext, anlass, { mv, g }) : [];
  const v = tm.vorlagen;
  const entwuerfe = entwuerfeJeHausverwaltung(posten, { ...v[anlass], zeile: v.zeile, anredeMitName: v.anredeMitName, anredeOhneName: v.anredeOhneName }, { name: kontext.benutzer.name, mandant: kontext.mandant.name });
  return (
    <div className="space-y-6">
      <Seitenkopf titel={fuelle(tm.neuTitel, { anlass: tm.anlaesse[anlass] })} beschreibung={tm.neuHinweis} zurueck={{ href: "/mailversand", text: tm.titel }} />
      {entwuerfe.length === 0 ? (
        <Karte>
          <Leer>{tm.keinePosten}</Leer>
        </Karte>
      ) : (
        <>
          {entwuerfe.map((e, i) => (
            <Karte key={e.hausverwaltungId ?? `ohne-${i}`} titel={`${tm.vorschau}: ${e.hausverwaltung ?? tm.ohneHv} · ${e.mietverhaeltnisIds.length} ${tm.mieter}`}>
              <dl className="mb-3 grid grid-cols-[6rem_1fr] gap-x-3 gap-y-1 text-sm" data-vorschau={e.hausverwaltung ?? ""}>
                <dt className="text-slate-500">{tm.an}</dt>
                <dd>{e.an || <span className="text-amber-700">{tm.ohneAdresse}</span>}</dd>
                <dt className="text-slate-500">{tm.betreff}</dt>
                <dd className="font-medium">{e.betreff}</dd>
              </dl>
              <pre className="whitespace-pre-wrap rounded-lg bg-slate-50 p-3 font-sans text-sm text-slate-800">{e.text}</pre>
            </Karte>
          ))}
          <Karte>
            <Formular aktion={entwuerfeErstellen} absenden={tm.entwuerfeSpeichern}>
              <input type="hidden" name="anlass" value={anlass} />
              {mv && <input type="hidden" name="mv" value={mv} />}
              {g && <input type="hidden" name="g" value={g} />}
              <Ankreuzfeld name="mitAufgabe" label={tm.mitAufgabe} wert />
              <p className="text-xs text-slate-500">{tm.regel}</p>
            </Formular>
          </Karte>
        </>
      )}
    </div>
  );
}
