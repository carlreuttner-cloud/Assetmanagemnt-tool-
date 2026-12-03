import Link from "next/link";
import { notFound } from "next/navigation";
import { Formular } from "@/components/formular";
import { Angaben, Feld, Felder, Karte, Marke, Seitenkopf, Textfeld } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { sichtbareMietverhaeltnisse } from "@/lib/daten/mailversand";
import { mailSichtbar } from "@/lib/mailversand";
import { isoDatum } from "@/lib/datum";
import { formatierer } from "@/lib/format";
import { mailVersandEingerichtet } from "@/lib/mail-senden";
import { entwurfLoeschen, entwurfSenden, entwurfSpeichern } from "../aktionen";

/** Entwurf prüfen und bearbeiten, dann „Senden“ (nur auf Klick). Gesendete Mails nur lesend. */
export default async function MailSeite({ params }: PageProps<"/mailversand/[id]">) {
  const kontext = await pruefeZugriff("mieter", "schreiben");
  const t = texte(kontext.mandant.sprache);
  const tm = t.mailversand;
  const f = formatierer(kontext.mandant);
  const { id } = await params;
  const m = await kontext.db.mailversand.findFirst({ where: { id }, include: { hausverwaltung: { select: { id: true, name: true } }, aufgabe: { select: { id: true, titel: true, status: true } } } });
  if (!m || !mailSichtbar(m, await sichtbareMietverhaeltnisse(kontext))) notFound();
  const mvs = await kontext.db.mietverhaeltnis.findMany({ where: { id: { in: m.mietverhaeltnisIds } }, select: { id: true, mieter: { select: { name: true } }, einheit: { select: { bezeichnung: true, haus: { select: { bezeichnung: true } } } } } });
  const entwurf = m.status !== "GESENDET";
  return (
    <div className="space-y-6">
      <Seitenkopf titel={m.betreff} beschreibung={tm.regel} zurueck={{ href: "/mailversand", text: tm.titel }} />
      <Karte>
        <Angaben
          eintraege={[
            [tm.status, <Marke key="s" ton={m.status === "GESENDET" ? "gut" : m.status === "FEHLER" ? "schlecht" : "warnung"}>{tm.stati[m.status]}</Marke>],
            [tm.anlass, tm.anlaesse[m.anlass as keyof typeof tm.anlaesse] ?? m.anlass],
            [tm.hausverwaltung, m.hausverwaltung ? <Link key="hv" href="/hausverwaltungen" className="hover:underline">{m.hausverwaltung.name}</Link> : tm.ohneHv],
            [tm.erstellt, fuelle(tm.durch, { datum: f.datum(isoDatum(m.erstelltAm)!), name: m.erstelltVon })],
            ...(m.gesendetAm ? [[tm.gesendet, fuelle(tm.durch, { datum: f.datum(isoDatum(m.gesendetAm)!), name: m.gesendetVon ?? "" })] as [string, string]] : []),
            ...(m.aufgabe ? [[tm.aufgabe, <Link key="a" href="/aufgaben" className="hover:underline">{m.aufgabe.titel}</Link>] as [string, React.ReactNode]] : []),
            [
              tm.mieter,
              <ul key="mv" className="space-y-0.5">
                {mvs.map((x) => (
                  <li key={x.id}>
                    <Link href={`/mieter/vertraege/${x.id}`} className="hover:underline">
                      {x.mieter.name}
                    </Link>
                    <span className="text-xs text-slate-500"> · {x.einheit.bezeichnung} · {x.einheit.haus.bezeichnung}</span>
                  </li>
                ))}
              </ul>,
            ],
          ]}
        />
        {m.fehler && <p className="mt-3 text-sm text-red-700">{fuelle(tm.fehlerSenden, { fehler: m.fehler })}</p>}
      </Karte>
      {entwurf ? (
        <Karte titel={tm.vorschau}>
          {!mailVersandEingerichtet() && <p className="mb-3 text-sm text-amber-700">{tm.nichtEingerichtet}</p>}
          <Formular aktion={entwurfSenden.bind(null, m.id)} absenden={tm.senden} bestaetigen={tm.sendenFrage}>
            <Felder>
              <Feld name="an" label={tm.an} wert={m.an} pflicht hinweis={!m.an ? tm.ohneAdresse : undefined} />
              <Feld name="cc" label={tm.cc} wert={m.cc} />
              <Feld name="betreff" label={tm.betreff} wert={m.betreff} pflicht breit />
              <Textfeld name="text" label={tm.text} wert={m.text} zeilen={16} />
            </Felder>
          </Formular>
          <div className="mt-4 flex flex-wrap gap-3 border-t border-slate-100 pt-4">
            <Formular aktion={entwurfLoeschen.bind(null, m.id)} absenden={tm.verwerfen} art="gefahr" bestaetigen={tm.verwerfenFrage} inline />
          </div>
          <p className="mt-3 text-xs text-slate-500">{tm.testpostfach}</p>
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer text-slate-600">{tm.speichern}</summary>
            <div className="mt-2">
              <Formular aktion={entwurfSpeichern.bind(null, m.id)} absenden={tm.speichern} art="sekundaer">
                <Felder>
                  <Feld name="an" label={tm.an} wert={m.an} />
                  <Feld name="cc" label={tm.cc} wert={m.cc} />
                  <Feld name="betreff" label={tm.betreff} wert={m.betreff} pflicht breit />
                  <Textfeld name="text" label={tm.text} wert={m.text} zeilen={16} />
                </Felder>
              </Formular>
            </div>
          </details>
        </Karte>
      ) : (
        <Karte titel={tm.vorschau}>
          <dl className="mb-3 grid grid-cols-[6rem_1fr] gap-x-3 gap-y-1 text-sm">
            <dt className="text-slate-500">{tm.an}</dt>
            <dd>{m.an}</dd>
            {m.cc && (
              <>
                <dt className="text-slate-500">{tm.cc}</dt>
                <dd>{m.cc}</dd>
              </>
            )}
          </dl>
          <pre className="whitespace-pre-wrap rounded-lg bg-slate-50 p-3 font-sans text-sm text-slate-800">{m.text}</pre>
        </Karte>
      )}
    </div>
  );
}
