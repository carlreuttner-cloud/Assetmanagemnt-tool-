import Link from "next/link";
import { Karte, Leer, Marke, Seitenkopf, Tabelle, type Ton } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { sichtbareMietverhaeltnisse } from "@/lib/daten/mailversand";
import { mailSichtbar } from "@/lib/mailversand";
import { formatierer } from "@/lib/format";
import { isoDatum } from "@/lib/datum";
import { mailVersandEingerichtet } from "@/lib/mail-senden";

const TON: Record<string, Ton> = { ENTWURF: "warnung", GESENDET: "gut", FEHLER: "schlecht" };

/** Verlauf aller Anfragen an Hausverwaltungen (Entwürfe, gesendet, Fehler). Nur mit Schreibrecht und Hausverwaltungsdetails. */
export default async function MailversandSeite() {
  const kontext = await pruefeZugriff("mieter", "schreiben");
  const t = texte(kontext.mandant.sprache);
  const tm = t.mailversand;
  const f = formatierer(kontext.mandant);
  const sichtbar = await sichtbareMietverhaeltnisse(kontext);
  const alleMails = await kontext.db.mailversand.findMany({ orderBy: { erstelltAm: "desc" }, take: 200, include: { hausverwaltung: { select: { name: true } }, aufgabe: { select: { id: true, titel: true } } } });
  const mails = alleMails.filter((m) => mailSichtbar(m, sichtbar));
  return (
    <div className="space-y-6">
      <Seitenkopf titel={tm.titel} beschreibung={t.seiten.mailversand} />
      <p className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-2 text-sm text-sky-900">
        {tm.regel} {mailVersandEingerichtet() ? tm.testpostfach : tm.nichtEingerichtet}
      </p>
      <div className="flex flex-wrap gap-3 text-sm">
        <Link href="/mailversand/neu?anlass=MIETERHOEHUNG" className="font-medium text-teal-700 hover:underline">
          ✉ {tm.anlaesse.MIETERHOEHUNG}
        </Link>
        <Link href="/mailversand/neu?anlass=RUECKSTAND" className="font-medium text-teal-700 hover:underline">
          ✉ {tm.anlaesse.RUECKSTAND}
        </Link>
      </div>
      <Karte titel={tm.liste}>
        {mails.length === 0 ? (
          <Leer>{tm.keine}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{tm.erstellt}</th>
                <th>{tm.anlass}</th>
                <th>{tm.hausverwaltung}</th>
                <th>{tm.betreff}</th>
                <th>{tm.an}</th>
                <th>{tm.status}</th>
                <th>{tm.aufgabe}</th>
              </tr>
            </thead>
            <tbody>
              {mails.map((m) => (
                <tr key={m.id} data-mail={m.status}>
                  <td data-sortwert={m.erstelltAm.toISOString()}>{f.datum(isoDatum(m.erstelltAm)!)}</td>
                  <td>{tm.anlaesse[m.anlass as keyof typeof tm.anlaesse] ?? m.anlass}</td>
                  <td>{m.hausverwaltung?.name ?? tm.ohneHv}</td>
                  <td>
                    <Link href={`/mailversand/${m.id}`} className="font-medium hover:underline">
                      {m.betreff}
                    </Link>
                  </td>
                  <td className="text-xs">{m.an || "–"}</td>
                  <td>
                    <Marke ton={TON[m.status]}>{tm.stati[m.status]}</Marke>
                    {m.gesendetAm && <div className="text-xs text-slate-500">{fuelle(tm.durch, { datum: f.datum(isoDatum(m.gesendetAm)!), name: m.gesendetVon ?? "" })}</div>}
                  </td>
                  <td className="text-xs">{m.aufgabe ? <Link href="/aufgaben" className="hover:underline">{m.aufgabe.titel}</Link> : "–"}</td>
                </tr>
              ))}
            </tbody>
          </Tabelle>
        )}
      </Karte>
    </div>
  );
}
