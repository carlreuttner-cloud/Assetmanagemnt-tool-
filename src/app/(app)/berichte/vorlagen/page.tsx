import Link from "next/link";
import { Formular } from "@/components/formular";
import { Auswahl, Feld, Felder, Karte, Leer, Marke, Seitenkopf, Tabelle, type Ton } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { erlaubt } from "@/lib/daten/portfolio";
import { VORLAGEN_ARTEN, vorlagenFilter } from "@/lib/daten/vorlagen";
import { formatierer } from "@/lib/format";
import { MAX_VORLAGE_MB } from "@/lib/vorlagen";
import { vorlageHochladen } from "./aktionen";

const STATUS_TON: Record<"NEU" | "ZUORDNUNG_OFFEN" | "AKTIV" | "ARCHIVIERT", Ton> = { NEU: "neutral", ZUORDNUNG_OFFEN: "warnung", AKTIV: "gut", ARCHIVIERT: "neutral" };

/** Eigene Berichtsvorlagen je Mandant (optional je Gesellschaft und Berichtsart) mit Versionen. */
export default async function VorlagenSeite() {
  const kontext = await pruefeZugriff("berichte", "schreiben");
  const sicht = await sichtbarkeit(kontext);
  const t = texte(kontext.mandant.sprache);
  const tv = t.vorlagen;
  const f = formatierer(kontext.mandant);
  const [vorlagen, gesellschaften] = await Promise.all([
    kontext.db.berichtsvorlage.findMany({
      where: vorlagenFilter(sicht),
      orderBy: [{ name: "asc" }, { version: "desc" }],
      take: 300,
      select: { id: true, name: true, berichtArt: true, format: true, version: true, status: true, erstelltVonName: true, erstelltAm: true, gesellschaft: { select: { name: true } } },
    }),
    kontext.db.gesellschaft.findMany({ where: { id: erlaubt(sicht.gesellschaftIds) }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);

  return (
    <div className="max-w-6xl space-y-6">
      <Seitenkopf titel={tv.titel} beschreibung={tv.beschreibung} aktionen={<Link href="/berichte" className="text-sm text-teal-700 hover:underline">{t.berichtswesen.zumArchiv}</Link>} />

      <Karte titel={tv.hochladen}>
        <p className="mb-3 text-sm text-slate-600">{tv.beispiele}</p>
        <Formular aktion={vorlageHochladen} absenden={tv.absenden} laeuftText={tv.laeuft}>
          <Felder>
            <Feld name="name" label={tv.name} pflicht />
            <Auswahl name="berichtArt" label={tv.berichtArt} wert="BANKBERICHT" pflicht optionen={VORLAGEN_ARTEN.map((a) => ({ wert: a, text: t.berichtswesen.arten[a] }))} />
            <Auswahl name="gesellschaftId" label={tv.gesellschaft} leerText={tv.alleGesellschaften} optionen={gesellschaften.map((g) => ({ wert: g.id, text: g.name }))} />
            <Feld name="datei" label={tv.datei} typ="file" accept=".pdf,.docx,.xlsx" hinweis={fuelle(tv.dateiHinweis, { mb: MAX_VORLAGE_MB })} pflicht />
          </Felder>
        </Formular>
      </Karte>

      <Karte titel={tv.liste}>
        {vorlagen.length === 0 ? (
          <Leer>{tv.keine}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{tv.listSpalten.name}</th>
                <th>{tv.listSpalten.art}</th>
                <th>{tv.listSpalten.gesellschaft}</th>
                <th>{tv.listSpalten.format}</th>
                <th>{tv.listSpalten.version}</th>
                <th>{tv.listSpalten.status}</th>
                <th>{tv.listSpalten.erstellt}</th>
              </tr>
            </thead>
            <tbody>
              {vorlagen.map((v) => (
                <tr key={v.id} data-vorlage={v.status}>
                  <td>
                    <Link href={`/berichte/vorlagen/${v.id}`} className="font-medium hover:underline">
                      {v.name}
                    </Link>
                  </td>
                  <td>{t.berichtswesen.arten[v.berichtArt]}</td>
                  <td>{v.gesellschaft?.name ?? tv.alleGesellschaften}</td>
                  <td>{v.format}</td>
                  <td data-sortwert={v.version}>{v.version}</td>
                  <td>
                    <Marke ton={STATUS_TON[v.status]}>{tv.stati[v.status]}</Marke>
                  </td>
                  <td className="text-sm" data-sortwert={v.erstelltAm.toISOString()}>
                    {fuelle(t.berichtswesen.erstelltVon, { name: v.erstelltVonName, datum: f.datumZeit(v.erstelltAm) })}
                  </td>
                </tr>
              ))}
            </tbody>
          </Tabelle>
        )}
      </Karte>
    </div>
  );
}
