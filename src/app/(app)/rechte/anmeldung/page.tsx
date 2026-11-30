import { headers } from "next/headers";
import { Karte, Marke, Seitenkopf, Tabelle } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { SSO_ANBIETER, erlaubteDomains, konfigurierteAnbieter, rueckrufPfad } from "@/lib/auth/sso";

/** Stand der Anmeldung über Firmenkonten (SSO): welche Anbieter eingerichtet sind und was beim Anbieter einzutragen ist. */
export default async function AnmeldungSeite() {
  const kontext = await pruefeZugriff("benutzerverwaltung");
  const t = texte(kontext.mandant.sprache);
  const ta = t.anmeldung;
  const aktiv = new Set(konfigurierteAnbieter().map((a) => a.id));
  const domains = erlaubteDomains();
  let basis = process.env.APP_URL?.replace(/\/+$/, "");
  if (!basis) {
    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
    basis = `${h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")}://${host}`;
  }

  return (
    <div className="max-w-5xl space-y-6">
      <Seitenkopf titel={ta.titel} beschreibung={ta.beschreibung} zurueck={{ href: "/rechte", text: t.rechte.titel }} />
      <Karte titel={ta.anbieter}>
        <Tabelle>
          <thead>
            <tr>
              <th>{ta.spalten.anbieter}</th>
              <th>{ta.spalten.status}</th>
              <th>{ta.spalten.variablen}</th>
              <th>{ta.spalten.rueckruf}</th>
            </tr>
          </thead>
          <tbody>
            {SSO_ANBIETER.map((a) => (
              <tr key={a.id} data-anbieter={a.id}>
                <td className="font-medium">{a.name}</td>
                <td>{aktiv.has(a.id) ? <Marke ton="gut">{ta.aktiv}</Marke> : <Marke>{ta.nichtEingerichtet}</Marke>}</td>
                <td className="font-mono text-xs">{a.variablen.join(", ")}</td>
                <td className="font-mono text-xs break-all">{`${basis}${rueckrufPfad(a.id)}`}</td>
              </tr>
            ))}
          </tbody>
        </Tabelle>
        <p className="mt-3 text-sm">{domains.length ? fuelle(ta.domains, { domains: domains.join(", ") }) : ta.alleDomains}</p>
      </Karte>
      <Karte titel={ta.regelnTitel}>
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
          {ta.regeln.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </Karte>
    </div>
  );
}
