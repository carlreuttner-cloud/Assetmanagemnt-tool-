import { notFound } from "next/navigation";
import { Formular } from "@/components/formular";
import { Ankreuzfeld, Auswahl, Feld, Felder, Karte, Leer, Marke, Seitenkopf, Tabelle, Textfeld } from "@/components/ui";
import { rechts } from "@/components/klassen";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { ladeLaeufe, ladePostfaecher, type PostfachAnsicht } from "@/lib/daten/team-postfach";
import { formatierer } from "@/lib/format";
import { geheimnisEingerichtet } from "@/lib/geheimnis";
import { postfachAktiv, postfachJetzt, postfachLoeschen, postfachSpeichern, postfachTesten } from "./aktionen";

/** Verwaltung → Team-Postfach: Einrichtung, Verbindungstest, „Jetzt abgleichen“ und Protokoll der Läufe. Nur für Admins. */
export default async function TeamPostfachSeite() {
  const kontext = await pruefeZugriff("teamPostfach", "schreiben");
  if (kontext.rolle !== "ADMIN") notFound();
  const t = texte(kontext.mandant.sprache);
  const tp = t.teamPostfach;
  const f = formatierer(kontext.mandant);
  const [postfaecher, laeufe] = await Promise.all([ladePostfaecher(kontext), ladeLaeufe(kontext)]);
  const automatikErlaubt = darf(kontext.rechte, "importAutomatik", "schreiben");
  const schluessel = geheimnisEingerichtet();
  const fehlerTexte = tp.fehler as Record<string, string>;
  const fehlerText = (roh: string | null) => (roh ? (fehlerTexte[roh.split(":")[0]] ?? tp.fehler.sonst) : "");

  const formular = (p: PostfachAnsicht | null) => (
    <Formular aktion={postfachSpeichern.bind(null, p?.id ?? null)} absenden={tp.speichern} zuruecksetzen={!p}>
      <Felder>
        <Auswahl name="anbieter" label={tp.anbieter} wert={p?.anbieter ?? "MICROSOFT"} optionen={(["MICROSOFT", "GOOGLE", "IMAP"] as const).map((a) => ({ wert: a, text: tp.anbieterNamen[a] }))} />
        <Feld name="adresse" label={tp.adresse} typ="email" wert={p?.adresse} pflicht autoComplete="off" />
        <Feld name="uhrzeit" label={tp.uhrzeit} typ="time" wert={p?.uhrzeit ?? "06:00"} pflicht />
        <Auswahl name="modus" label={tp.modus} wert={p?.modus ?? (automatikErlaubt ? "AUTOMATISCH" : "NUR_VORSCHLAGEN")} optionen={(["NUR_VORSCHLAGEN", "AUTOMATISCH"] as const).map((m) => ({ wert: m, text: tp.modi[m] }))} />
      </Felder>
      {!automatikErlaubt && <p className="text-xs text-slate-500">{tp.modusRecht}</p>}
      <Textfeld name="ausnahmen" label={tp.ausnahmen} wert={p?.ordnerAusnahmen.join("\n")} zeilen={2} />
      <p className="-mt-2 text-xs text-slate-500">{tp.ausnahmenHinweis}</p>
      <fieldset className="space-y-3 rounded-md border border-slate-200 p-3">
        <legend className="px-1 text-sm font-medium text-slate-700">{tp.zugang}</legend>
        <p className="text-xs text-slate-500">
          {tp.zugangHinweis} {p ? tp.zugangBehalten : ""}
        </p>
        <p className="text-xs font-medium text-slate-600">{tp.anbieterNamen.MICROSOFT}</p>
        <Felder>
          <Feld name="verzeichnisId" label={tp.felder.verzeichnisId} autoComplete="off" />
          <Feld name="anwendungId" label={tp.felder.anwendungId} autoComplete="off" />
          <Feld name="geheimnis" label={tp.felder.geheimnis} typ="password" autoComplete="new-password" />
        </Felder>
        <p className="text-xs font-medium text-slate-600">{tp.anbieterNamen.GOOGLE}</p>
        <Felder>
          <Feld name="clientId" label={tp.felder.clientId} autoComplete="off" />
          <Feld name="clientGeheimnis" label={tp.felder.clientGeheimnis} typ="password" autoComplete="new-password" />
          <Feld name="erneuerungsToken" label={tp.felder.erneuerungsToken} typ="password" autoComplete="new-password" />
        </Felder>
        <p className="text-xs font-medium text-slate-600">{tp.anbieterNamen.IMAP}</p>
        <Felder>
          <Feld name="host" label={tp.felder.host} autoComplete="off" />
          <Feld name="port" label={tp.felder.port} typ="number" platzhalter="993" />
          <Feld name="benutzer" label={tp.felder.benutzer} autoComplete="off" />
          <Feld name="passwort" label={tp.felder.passwort} typ="password" autoComplete="new-password" />
        </Felder>
        <Ankreuzfeld name="ohneTls" label={tp.felder.ohneTls} />
      </fieldset>
    </Formular>
  );

  return (
    <div className="max-w-6xl space-y-6">
      <Seitenkopf titel={tp.titel} beschreibung={tp.beschreibung} />
      {!schluessel && <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{tp.schluesselFehlt}</p>}
      <p className="text-sm text-slate-600">{tp.dienstHinweis}</p>

      {postfaecher.map((p) => (
        <Karte key={p.id} titel={p.adresse} einklappbar={false}>
          <div className="space-y-4" data-postfach={p.id}>
            <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
              <div>
                <dt className="inline text-slate-500">{tp.anbieter}: </dt>
                <dd className="inline">{tp.anbieterNamen[p.anbieter]}</dd>
              </div>
              <div>
                <dt className="inline text-slate-500">{tp.stand}: </dt>
                <dd className="inline" data-postfach-stand={p.aktiv ? "aktiv" : "angehalten"}>
                  <Marke ton={p.aktiv ? "gut" : "warnung"}>{p.aktiv ? tp.aktiv : tp.angehalten}</Marke> {p.laeuftSeit && <Marke ton="neutral">{tp.laeuft}</Marke>} {p.angefordertAm && <Marke ton="neutral">{tp.angefordert}</Marke>}
                </dd>
              </div>
              <div>
                <dt className="inline text-slate-500">{tp.uhrzeit}: </dt>
                <dd className="inline">{p.uhrzeit}</dd>
              </div>
              <div>
                <dt className="inline text-slate-500">{tp.modus} </dt>
                <dd className="inline">{tp.modi[p.modus]}</dd>
              </div>
              <div>
                <dt className="inline text-slate-500">{tp.letzterLauf}: </dt>
                <dd className="inline">{p.letzterLauf ? f.datumZeit(p.letzterLauf) : tp.nie}</dd>
              </div>
              <div>
                <dt className="inline text-slate-500">{tp.letzterErfolg}: </dt>
                <dd className="inline">{p.letzterErfolg ? f.datumZeit(p.letzterErfolg) : tp.nie}</dd>
              </div>
            </dl>
            {p.pausiertGrund && <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{(tp.pausiert as Record<string, string>)[p.pausiertGrund] ?? tp.angehalten}</p>}
            <div className="flex flex-wrap items-start gap-2">
              <Formular aktion={postfachTesten.bind(null, p.id)} absenden={tp.testen} art="sekundaer" className="" laeuftText={tp.testLaeuft} />
              <Formular aktion={postfachJetzt.bind(null, p.id)} absenden={tp.jetzt} art="sekundaer" className="" />
              <Formular aktion={postfachAktiv.bind(null, p.id, !p.aktiv)} absenden={p.aktiv ? tp.pausieren : tp.fortsetzen} art="sekundaer" className="" />
              <Formular aktion={postfachLoeschen.bind(null, p.id)} absenden={tp.loeschen} art="sekundaer" className="" bestaetigen={tp.loeschenFrage} />
            </div>
            <details>
              <summary className="cursor-pointer text-sm font-medium text-slate-700">{tp.aendern}</summary>
              <div className="mt-3">{formular(p)}</div>
            </details>
          </div>
        </Karte>
      ))}

      <Karte titel={tp.neu} einklappbar={false}>
        <div data-postfach-neu>{formular(null)}</div>
      </Karte>

      <Karte titel={tp.soGehtEs}>
        <div className="grid gap-6 text-sm text-slate-700 lg:grid-cols-3">
          {[tp.schritteMicrosoft, tp.schritteGoogle, tp.schritteImap].map((s) => (
            <div key={s.titel}>
              <h3 className="font-medium">{s.titel}</h3>
              <ol className="mt-2 list-decimal space-y-1 pl-5">
                {s.schritte.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      </Karte>

      <Karte titel={tp.laeufe} einklappbar={false}>
        {laeufe.length === 0 ? (
          <Leer>{tp.keineLaeufe}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{tp.spalten.beginn}</th>
                <th>{tp.spalten.postfach}</th>
                <th>{tp.spalten.ausloeser}</th>
                <th>{tp.spalten.status}</th>
                <th className={rechts}>{tp.spalten.ordner}</th>
                <th className={rechts}>{tp.spalten.mails}</th>
                <th className={rechts}>{tp.spalten.neu}</th>
                <th className={rechts}>{tp.spalten.anhaenge}</th>
                <th className={rechts}>{tp.spalten.automatisch}</th>
                <th className={rechts}>{tp.spalten.dauer}</th>
                <th>{tp.spalten.fehler}</th>
              </tr>
            </thead>
            <tbody>
              {laeufe.map((l) => {
                const dauer = l.beendetAm ? Math.max(0, Math.round((l.beendetAm.getTime() - l.begonnenAm.getTime()) / 1000)) : null;
                return (
                  <tr key={l.id} data-lauf={l.status}>
                    <td className="whitespace-nowrap" data-sortwert={l.begonnenAm.toISOString()}>
                      {f.datumZeit(l.begonnenAm)}
                    </td>
                    <td>{l.teamPostfach.adresse}</td>
                    <td>{tp.ausloeser[l.ausloeser]}</td>
                    <td>
                      <Marke ton={l.status === "ERFOLG" ? "gut" : l.status === "LAEUFT" ? "neutral" : "schlecht"}>{tp.status[l.status]}</Marke>
                    </td>
                    <td className={rechts}>{l.ordner}</td>
                    <td className={rechts}>{l.mails}</td>
                    <td className={rechts}>{l.neu}</td>
                    <td className={rechts}>{l.anhaenge}</td>
                    <td className={rechts}>{l.automatisch}</td>
                    <td className={rechts} data-sortwert={dauer ?? ""}>
                      {dauer === null ? "–" : fuelle(tp.sekunden, { anzahl: dauer })}
                    </td>
                    <td>{fehlerText(l.fehler)}</td>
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
