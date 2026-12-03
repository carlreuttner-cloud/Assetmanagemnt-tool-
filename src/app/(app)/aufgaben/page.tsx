import Link from "next/link";
import { Formular } from "@/components/formular";
import { Auswahl, Feld, Felder, Kachel, Kacheln, Karte, Leer, Marke, Reiter, Seitenkopf, Tabelle, type Ton } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { AUFGABEN_FILTER, faelligkeit, passtFilter, sortiereAufgaben, type Faelligkeit } from "@/lib/aufgaben";
import { heute } from "@/lib/datum";
import { ladeAufgaben, ladeZustaendige } from "@/lib/daten/aufgaben";
import { formatierer } from "@/lib/format";
import { aufgabeAnlegen, aufgabeErledigen, aufgabeLoeschen, aufgabeWiederOeffnen, aufgabeZuweisen } from "./aktionen";

const FAELLIG_TON: Record<Faelligkeit, Ton> = { ohne: "neutral", ueberfaellig: "schlecht", heute: "warnung", bald: "warnung", spaeter: "neutral" };

export default async function AufgabenSeite({ searchParams }: PageProps<"/aufgaben">) {
  const kontext = await pruefeZugriff("uebersicht", "schreiben");
  const t = texte(kontext.mandant.sprache);
  const ta = t.aufgaben;
  const f = formatierer(kontext.mandant);
  const sp = await searchParams;
  const stichtag = heute();
  const filter = AUFGABEN_FILTER.find((x) => x === sp.filter) ?? "offen";
  const [alle, personen] = await Promise.all([ladeAufgaben(kontext), ladeZustaendige(kontext)]);
  const me = kontext.benutzer.id;
  const liste = sortiereAufgaben(alle.filter((a) => passtFilter(a, filter, me, stichtag)));
  const zaehle = (x: (typeof AUFGABEN_FILTER)[number]) => alle.filter((a) => passtFilter(a, x, me, stichtag)).length;
  const offen = alle.filter((a) => a.status === "OFFEN");
  const optionen = personen.map((p) => ({ wert: p.id, text: p.name }));

  return (
    <div className="space-y-6">
      <Seitenkopf titel={ta.titel} beschreibung={ta.beschreibung} />

      <Kacheln>
        <Kachel titel={ta.kacheln.offen} wert={offen.length} />
        <Kachel titel={ta.kacheln.meine} wert={zaehle("meine")} />
        <Kachel titel={ta.kacheln.ueberfaellig} wert={zaehle("ueberfaellig")} ton={zaehle("ueberfaellig") > 0 ? "schlecht" : undefined} />
        <Kachel titel={ta.kacheln.ohneZustaendig} wert={offen.filter((a) => !a.zustaendigId).length} />
      </Kacheln>

      <Karte titel={ta.titel}>
        <Reiter eintraege={AUFGABEN_FILTER.map((x) => ({ href: x === "offen" ? "/aufgaben" : `/aufgaben?filter=${x}`, text: `${ta.filter[x]} (${zaehle(x)})`, aktiv: filter === x }))} />
        {liste.length === 0 ? (
          <Leer>{ta.keine}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{ta.spalten.aufgabe}</th>
                <th>{ta.spalten.faellig}</th>
                <th>{ta.spalten.zustaendig}</th>
                <th>{ta.spalten.quelle}</th>
                <th>{ta.spalten.status}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {liste.map((a) => {
                const fl = a.status === "OFFEN" ? faelligkeit(a.faelligAm, stichtag) : null;
                const objekt = [a.gesellschaft?.name, a.haus?.bezeichnung].filter(Boolean).join(" · ");
                return (
                  <tr key={a.id} className="align-top" data-aufgabe={a.titel}>
                    <td className="max-w-md">
                      {a.href ? (
                        <Link href={a.href} className="font-medium hover:underline">
                          {a.titel}
                        </Link>
                      ) : (
                        <span className="font-medium">{a.titel}</span>
                      )}
                      {objekt && <div className="text-xs text-slate-500">{objekt}</div>}
                      {a.beschreibung && <div className="mt-1 whitespace-pre-line text-xs text-slate-700">{a.beschreibung}</div>}
                      {a.mails.length > 0 && (
                        <ul className="mt-1 text-xs" data-aufgabe-mails>
                          {a.mails.map((m) => (
                            <li key={m.id}>
                              ✉{" "}
                              <Link href={`/mailversand/${m.id}`} className="text-teal-700 hover:underline">
                                {m.betreff}
                              </Link>{" "}
                              <span className="text-slate-500">({t.mailversand.stati[m.status]})</span>
                            </li>
                          ))}
                        </ul>
                      )}
                      {a.grundlage && (
                        <details className="mt-1 text-xs text-slate-600">
                          <summary className="cursor-pointer">{ta.grundlage}</summary>
                          <p className="mt-1">{a.grundlage}</p>
                        </details>
                      )}
                      <div className="mt-1 text-xs text-slate-400">
                        {fuelle(ta.angelegtVon, { name: a.erstelltVon, datum: f.datumZeit(a.erstelltAm) })}
                        {a.erledigtAm && ` · ${fuelle(ta.erledigtVon, { name: a.erledigtVon ?? "", datum: f.datumZeit(a.erledigtAm) })}`}
                      </div>
                    </td>
                    <td className="whitespace-nowrap">
                      {a.faelligAm ? f.datum(a.faelligAm) : <span className="text-slate-400">{ta.faelligkeit.ohne}</span>}
                      {fl && fl !== "ohne" && fl !== "spaeter" && (
                        <div>
                          <Marke ton={FAELLIG_TON[fl]}>{ta.faelligkeit[fl]}</Marke>
                        </div>
                      )}
                    </td>
                    <td className="min-w-48">
                      {a.status === "OFFEN" ? (
                        <Formular aktion={aufgabeZuweisen.bind(null, a.id)} absenden={ta.zuweisen} art="sekundaer" className="space-y-1">
                          <Auswahl name="zustaendigId" label="" wert={a.zustaendigId} optionen={optionen} leerText={ta.niemand} />
                        </Formular>
                      ) : (
                        (a.zustaendig?.name ?? "–")
                      )}
                    </td>
                    <td>{ta.quelle[a.quelle]}</td>
                    <td>
                      <Marke ton={a.status === "OFFEN" ? "warnung" : "gut"}>{ta.status[a.status]}</Marke>
                    </td>
                    <td className="space-y-2 whitespace-nowrap">
                      {a.status === "OFFEN" ? (
                        <Formular aktion={aufgabeErledigen.bind(null, a.id)} absenden={ta.erledigen} className="" />
                      ) : (
                        <Formular aktion={aufgabeWiederOeffnen.bind(null, a.id)} absenden={ta.wiederOeffnen} art="sekundaer" className="" />
                      )}
                      <Formular aktion={aufgabeLoeschen.bind(null, a.id)} absenden={ta.loeschen} inline bestaetigen={ta.loeschenFrage} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Tabelle>
        )}
        <p className="mt-3 text-xs text-slate-500">{ta.hinweis}</p>
      </Karte>

      <Karte titel={ta.neu}>
        <Formular aktion={aufgabeAnlegen} absenden={ta.anlegen} zuruecksetzen>
          <Felder>
            <Feld name="titel" label={ta.titelFeld} platzhalter={ta.titelPlatzhalter} pflicht />
            <Feld name="faelligAm" label={ta.faelligAm} typ="date" />
            <Auswahl name="zustaendigId" label={ta.zustaendig} wert={me} optionen={optionen} leerText={ta.niemand} />
            <Feld name="beschreibung" label={ta.beschreibungFeld} />
          </Felder>
        </Formular>
      </Karte>
    </div>
  );
}
