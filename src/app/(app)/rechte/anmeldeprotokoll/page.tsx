import Link from "next/link";
import { Karte, Leer, Marke, Seitenkopf, Tabelle } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { basisDb } from "@/lib/db/client";
import { formatierer } from "@/lib/format";
import { SPERRE, sperrzustand } from "@/lib/sicherheit/login-sperre";

const MAX = 300;

/**
 * Anmeldeprotokoll für Administratoren: nur Versuche mit E-Mail-Adressen von Benutzern dieses
 * Mandanten. Das Protokoll ist kein fachlicher Datensatz und nicht mandantenbezogen gespeichert,
 * deshalb der Zugriff über basisDb mit ausdrücklichem Filter auf die eigenen Benutzer.
 */
export default async function AnmeldeprotokollSeite() {
  const kontext = await pruefeZugriff("benutzerverwaltung");
  const t = texte(kontext.mandant.sprache);
  const ta = t.anmeldeprotokoll;
  const f = formatierer(kontext.mandant);
  const mitglieder = await kontext.db.mitgliedschaft.findMany({ select: { benutzer: { select: { email: true } } } });
  const emails = [...new Set(mitglieder.map((m) => m.benutzer.email.toLowerCase()))];
  const jetzt = new Date();
  const [versuche, juengste] = await Promise.all([
    basisDb.anmeldeversuch.findMany({ where: { email: { in: emails } }, orderBy: { zeit: "desc" }, take: MAX }),
    basisDb.anmeldeversuch.findMany({ where: { email: { in: emails }, erfolg: false, grund: { in: ["FALSCH", "INAKTIV"] }, zeit: { gte: new Date(jetzt.getTime() - SPERRE.fensterMinuten * 60_000) } }, select: { email: true, zeit: true } }),
  ]);
  const gesperrt = emails.flatMap((email) => {
    const z = sperrzustand(juengste.filter((v) => v.email === email).map((v) => v.zeit), [], jetzt);
    return z.bis ? [{ email, bis: z.bis }] : [];
  });

  return (
    <div className="max-w-5xl space-y-6">
      <Link href="/rechte" className="text-sm text-slate-600 hover:underline">
        ← {ta.zurueck}
      </Link>
      <Seitenkopf titel={ta.titel} beschreibung={fuelle(ta.beschreibung, { konto: SPERRE.maxJeKonto, minuten: SPERRE.fensterMinuten, ip: SPERRE.maxJeIp })} />
      <Karte titel={ta.gesperrtTitel}>
        {gesperrt.length === 0 ? (
          <p className="text-sm text-slate-600">{ta.keineSperre}</p>
        ) : (
          <ul className="space-y-1 text-sm" data-gesperrt>
            {gesperrt.map((g) => (
              <li key={g.email}>
                <Marke ton="warnung">{fuelle(ta.gesperrtText, { email: g.email, zeit: f.datumZeit(g.bis) })}</Marke>
              </li>
            ))}
          </ul>
        )}
      </Karte>
      <Karte>
        {versuche.length === 0 ? (
          <Leer>{ta.leer}</Leer>
        ) : (
          <>
            <Tabelle>
              <thead>
                <tr>
                  <th>{ta.spalten.zeit}</th>
                  <th>{ta.spalten.email}</th>
                  <th>{ta.spalten.ip}</th>
                  <th>{ta.spalten.ergebnis}</th>
                </tr>
              </thead>
              <tbody>
                {versuche.map((v) => {
                  const schluessel = (v.erfolg ? "OK" : (v.grund ?? "FALSCH")) as keyof typeof ta.ergebnis;
                  return (
                    <tr key={v.id} data-anmeldung={schluessel}>
                      <td data-sortwert={v.zeit.toISOString()}>{f.datumZeit(v.zeit)}</td>
                      <td>{v.email}</td>
                      <td>{v.ip ?? <span className="text-slate-500">{ta.ipUnbekannt}</span>}</td>
                      <td>
                        <Marke ton={v.erfolg ? "gut" : schluessel === "FALSCH" || schluessel === "INAKTIV" ? "warnung" : "schlecht"}>{ta.ergebnis[schluessel] ?? schluessel}</Marke>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Tabelle>
            {versuche.length === MAX && <p className="mt-3 text-xs text-slate-500">{fuelle(ta.begrenzt, { anzahl: MAX })}</p>}
          </>
        )}
      </Karte>
    </div>
  );
}
