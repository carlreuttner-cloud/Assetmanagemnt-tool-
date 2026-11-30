import Link from "next/link";
import { Formular } from "@/components/formular";
import { Ankreuzfeld, Auswahl, Feld, Felder, Kachel, Kacheln, Karte, Leer, Marke, Seitenkopf, Tabelle, rechts, type Ton } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { idFilter, sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { isoDatum } from "@/lib/datum";
import { raumFilter } from "@/lib/daten/transaktionsraum";
import { formatierer } from "@/lib/format";
import { raumStatus, type RaumStatus } from "@/lib/transaktionsraum";
import { raumAnlegen } from "./aktionen";

const STATUS_TON: Record<RaumStatus, Ton> = { aktiv: "gut", abgelaufen: "neutral", widerrufen: "schlecht" };

export default async function TransaktionenSeite() {
  const kontext = await pruefeZugriff("dokumente", "schreiben");
  const t = texte(kontext.mandant.sprache);
  const tt = t.transaktionen;
  const f = formatierer(kontext.mandant);
  const sicht = await sichtbarkeit(kontext);
  const [raeume, gesellschaften, haeuser] = await Promise.all([
    kontext.db.transaktionsraum.findMany({
      where: raumFilter(sicht),
      orderBy: { erstelltAm: "desc" },
      include: {
        gesellschaft: { select: { name: true } },
        haus: { select: { bezeichnung: true } },
        _count: { select: { dokumente: true } },
        fragen: { where: { status: { in: ["OFFEN", "ENTWURF"] } }, select: { status: true } },
      },
    }),
    kontext.db.gesellschaft.findMany({ where: { id: idFilter(sicht.gesellschaftIds) }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    kontext.db.haus.findMany({ where: { id: idFilter(sicht.hausIds) }, orderBy: { bezeichnung: "asc" }, select: { id: true, bezeichnung: true } }),
  ]);
  const mitStatus = raeume.map((r) => ({ ...r, status: raumStatus(r) }));
  const aktiv = mitStatus.filter((r) => r.status === "aktiv");
  const offen = mitStatus.reduce((n, r) => n + r.fragen.filter((x) => x.status === "OFFEN").length, 0);
  const entwurf = mitStatus.reduce((n, r) => n + r.fragen.filter((x) => x.status === "ENTWURF").length, 0);

  return (
    <div className="max-w-6xl space-y-6">
      <Seitenkopf titel={tt.titel} beschreibung={tt.beschreibung} />

      <Kacheln>
        <Kachel titel={tt.kacheln.raeume} wert={aktiv.length} />
        <Kachel titel={tt.kacheln.dokumente} wert={aktiv.reduce((n, r) => n + r._count.dokumente, 0)} />
        <Kachel titel={tt.kacheln.offen} wert={offen} ton={offen ? "warnung" : undefined} />
        <Kachel titel={tt.kacheln.entwurf} wert={entwurf} ton={entwurf ? "warnung" : undefined} />
      </Kacheln>

      <Karte titel={tt.liste}>
        {mitStatus.length === 0 ? (
          <Leer>{tt.keine}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{tt.spalten.name}</th>
                <th>{tt.spalten.gegenpartei}</th>
                <th>{tt.spalten.bezug}</th>
                <th>{tt.spalten.status}</th>
                <th className={rechts}>{tt.spalten.dokumente}</th>
                <th className={rechts}>{tt.spalten.fragen}</th>
                <th>{tt.spalten.zuletzt}</th>
              </tr>
            </thead>
            <tbody>
              {mitStatus.map((r) => (
                <tr key={r.id} data-raum={r.name}>
                  <td>
                    <Link href={`/transaktionen/${r.id}`} className="font-medium hover:underline">
                      {r.name}
                    </Link>
                    <div className="text-xs text-slate-500">{tt.arten[r.art]}</div>
                  </td>
                  <td className="text-sm">{r.gegenpartei}</td>
                  <td className="text-sm">{r.gesellschaft ? fuelle(tt.bezugGesellschaft, { name: r.gesellschaft.name }) : r.haus ? fuelle(tt.bezugHaus, { name: r.haus.bezeichnung }) : "–"}</td>
                  <td>
                    <Marke ton={STATUS_TON[r.status]}>{r.status === "aktiv" ? fuelle(tt.statusBis, { datum: f.datum(isoDatum(r.gueltigBis)) }) : tt.status[r.status]}</Marke>
                  </td>
                  <td className={rechts}>{r._count.dokumente}</td>
                  <td className={rechts}>{r.fragen.length}</td>
                  <td className="text-sm">{r.zuletztGenutzt ? f.datum(isoDatum(r.zuletztGenutzt)) : "–"}</td>
                </tr>
              ))}
            </tbody>
          </Tabelle>
        )}
      </Karte>

      <Karte titel={tt.neu}>
        <p className="mb-3 text-xs text-slate-500">{tt.neuHinweis}</p>
        <Formular aktion={raumAnlegen} absenden={tt.neu}>
          <Felder>
            <Feld name="name" label={tt.name} platzhalter={tt.namePlatzhalter} pflicht />
            <Auswahl name="art" label={tt.art} pflicht optionen={(["VERKAUF", "FINANZIERUNG", "SONSTIGES"] as const).map((a) => ({ wert: a, text: tt.arten[a] }))} />
            <Feld name="gegenpartei" label={tt.gegenpartei} platzhalter={tt.gegenparteiPlatzhalter} pflicht />
            <Auswahl
              name="bezug"
              label={tt.bezug}
              pflicht
              leerText=""
              optionen={[
                ...gesellschaften.map((g) => ({ wert: `g:${g.id}`, text: fuelle(tt.bezugGesellschaft, { name: g.name }) })),
                ...haeuser.map((h) => ({ wert: `h:${h.id}`, text: fuelle(tt.bezugHaus, { name: h.bezeichnung }) })),
              ]}
            />
            <Feld name="tage" label={tt.tage} typ="number" wert="90" inputMode="numeric" />
          </Felder>
          <Ankreuzfeld name="fragenErlaubt" label={tt.fragenErlaubt} wert />
        </Formular>
      </Karte>
    </div>
  );
}
