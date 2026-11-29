import { Formular } from "@/components/formular";
import { Auswahl, Feld, Felder, Karte, Leer, Marke, Seitenkopf, Tabelle } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { heute, isoDatum } from "@/lib/datum";
import { formatierer } from "@/lib/format";
import { RESSOURCEN } from "@/lib/api/v1";
import { apiSchluesselAnlegen, apiSchluesselWiderrufen } from "./aktionen";

export default async function ApiSchluesselSeite() {
  const kontext = await pruefeZugriff("benutzerverwaltung");
  const t = texte(kontext.mandant.sprache);
  const ta = t.apiSchluessel;
  const f = formatierer(kontext.mandant);
  const schreiben = darf(kontext.rechte, "benutzerverwaltung", "schreiben");
  const [schluessel, mitglieder] = await Promise.all([
    kontext.db.apiSchluessel.findMany({ orderBy: { erstelltAm: "desc" }, include: { mitgliedschaft: { select: { rolle: true, benutzer: { select: { name: true, email: true } } } } } }),
    kontext.db.mitgliedschaft.findMany({ orderBy: { benutzer: { name: "asc" } }, select: { id: true, rolle: true, benutzer: { select: { name: true, email: true } } } }),
  ]);
  const stichtag = heute();

  return (
    <div className="max-w-5xl space-y-6">
      <Seitenkopf titel={ta.titel} beschreibung={ta.beschreibung} zurueck={{ href: "/rechte", text: t.rechte.titel }} />

      <Karte titel={ta.liste}>
        {schluessel.length === 0 ? (
          <Leer>{ta.keine}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{ta.name}</th>
                <th>{ta.benutzer}</th>
                <th>{ta.praefix}</th>
                <th>{ta.erstellt}</th>
                <th>{ta.letzteNutzung}</th>
                <th>{ta.status}</th>
                {schreiben && <th />}
              </tr>
            </thead>
            <tbody>
              {schluessel.map((s) => {
                const abgelaufen = s.ablaufAm !== null && isoDatum(s.ablaufAm) < stichtag;
                return (
                  <tr key={s.id} data-api-schluessel={s.name}>
                    <td className="font-medium">{s.name}</td>
                    <td>
                      {s.mitgliedschaft.benutzer.name}
                      <div className="text-xs text-slate-500">
                        {s.mitgliedschaft.benutzer.email} · {t.rollen[s.mitgliedschaft.rolle]}
                      </div>
                    </td>
                    <td className="font-mono text-xs">{s.praefix}…</td>
                    <td className="text-xs">{f.datum(s.erstelltAm)}</td>
                    <td className="text-xs">{s.letzteNutzungAm ? f.datum(s.letzteNutzungAm) : "–"}</td>
                    <td>
                      {s.widerrufenAm ? (
                        <Marke ton="schlecht">{fuelle(ta.widerrufen, { datum: f.datum(s.widerrufenAm) })}</Marke>
                      ) : abgelaufen ? (
                        <Marke ton="warnung">{ta.abgelaufen}</Marke>
                      ) : (
                        <Marke ton="gut">{s.ablaufAm ? fuelle(ta.aktivBis, { datum: f.datum(s.ablaufAm) }) : ta.aktiv}</Marke>
                      )}
                    </td>
                    {schreiben && (
                      <td>
                        {!s.widerrufenAm && <Formular aktion={apiSchluesselWiderrufen.bind(null, s.id)} absenden={ta.widerrufenKnopf} art="gefahr" bestaetigen={ta.widerrufenFrage} inline />}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </Tabelle>
        )}
      </Karte>

      {schreiben && (
        <Karte titel={ta.neu}>
          <p className="mb-3 text-sm text-slate-600">{ta.neuHinweis}</p>
          <Formular aktion={apiSchluesselAnlegen} absenden={ta.anlegen}>
            <Felder>
              <Feld name="name" label={ta.name} pflicht platzhalter={ta.namePlatzhalter} />
              <Auswahl
                name="mitgliedschaftId"
                label={ta.benutzer}
                pflicht
                optionen={mitglieder.map((m) => ({ wert: m.id, text: `${m.benutzer.name} · ${m.benutzer.email} (${t.rollen[m.rolle]})` }))}
              />
              <Feld name="ablaufAm" label={ta.ablauf} typ="date" />
            </Felder>
          </Formular>
        </Karte>
      )}

      <Karte titel={ta.dokuTitel}>
        <div className="space-y-3 text-sm text-slate-700">
          <p>{ta.doku}</p>
          <pre className="overflow-x-auto rounded-md bg-slate-50 p-3 text-xs">{`curl -H "Authorization: Bearer imk_…" ${ta.beispielUrl}/api/v1/haeuser?seite=1&anzahl=100`}</pre>
          <Tabelle>
            <thead>
              <tr>
                <th>{ta.pfad}</th>
                <th>{ta.inhalt}</th>
                <th>{ta.recht}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="font-mono text-xs">/api/v1</td>
                <td>{ta.uebersicht}</td>
                <td>–</td>
              </tr>
              {Object.entries(RESSOURCEN).map(([name, r]) => (
                <tr key={name}>
                  <td className="font-mono text-xs">/api/v1/{name}</td>
                  <td>{t.api.ressourcen[name as keyof typeof t.api.ressourcen]}</td>
                  <td className="text-xs">{t.rechte.bereiche[r.bereich]}</td>
                </tr>
              ))}
            </tbody>
          </Tabelle>
          <p className="text-xs text-slate-500">{ta.regeln}</p>
        </div>
      </Karte>
    </div>
  );
}
