import Link from "next/link";
import { Tabelle } from "@/components/ui";
import type { Texte } from "@/i18n";
import { AUSSCHNITT_BEREICHE, type Bereich } from "@/lib/auth/rechte";
import { anzahlZiele, type Rechteverwaltung, type Ziele } from "@/lib/daten/rechte";

type Namen = Pick<Rechteverwaltung, "portfolios" | "gesellschaften" | "haeuser" | "hausverwaltungen">;

/** Lesbare Liste der Ziele, z. B. „Hausverwaltung Nord, Portfolio 1“. */
export function zieleText(z: Ziele, v: Namen, t: Texte): string {
  const ta = t.rechte.ausschnitt;
  const name = <T extends { id: string }>(liste: T[], id: string, feld: (x: T) => string) => {
    const x = liste.find((e) => e.id === id);
    return x ? feld(x) : "?";
  };
  return [
    ...z.hausverwaltungIds.map((id) => `${ta.hausverwaltung} ${name(v.hausverwaltungen, id, (x) => x.name)}`),
    ...z.portfolioIds.map((id) => name(v.portfolios, id, (x) => x.name)),
    ...z.gesellschaftIds.map((id) => name(v.gesellschaften, id, (x) => x.name)),
    ...z.hausIds.map((id) => name(v.haeuser, id, (x) => x.bezeichnung)),
  ].join(", ");
}

/** Kleine Marke unter dem Schalter der Rechte-Tabelle: führt zur Ausschnitt-Auswahl des Bereichs. */
/** `ausGruppe`: Der Bereich ist für den Benutzer schon über eine Gruppe eingeschränkt. */
export function AusschnittMarke({ href, ziele, v, t, ausGruppe = false }: { href: string; ziele: Ziele | undefined; v: Namen; t: Texte; ausGruppe?: boolean }) {
  const ta = t.rechte.ausschnitt;
  const eigen = !!ziele && anzahlZiele(ziele) > 0;
  const an = eigen || ausGruppe;
  return (
    <Link
      href={href}
      title={eigen ? `${ta.kurzTitel}: ${zieleText(ziele, v, t)}` : an ? ta.kurzGruppeTitel : ta.kurzAlleTitel}
      data-ausschnitt={an ? "ja" : "nein"}
      className={`mt-0.5 block text-[10px] leading-tight hover:underline ${an ? "font-semibold text-amber-700" : "text-slate-500"}`}
    >
      {an ? ta.kurz : ta.kurzAlle}
    </Link>
  );
}

/** Übersicht „Ausschnitt je Bereich“ auf der Gruppen- und Benutzerseite. */
export function AusschnittTabelle({ ausschnitte, v, t, link }: { ausschnitte: Partial<Record<Bereich, Ziele>>; v: Namen; t: Texte; link: (bereich: Bereich) => string }) {
  const tr = t.rechte;
  const ta = tr.ausschnitt;
  return (
    <Tabelle>
      <thead>
        <tr>
          <th>{ta.bereich}</th>
          <th>{ta.spalte}</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {AUSSCHNITT_BEREICHE.map((b) => {
          const z = ausschnitte[b];
          return (
            <tr key={b} data-ausschnitt-bereich={b}>
              <td>{tr.bereiche[b]}</td>
              <td data-sortwert={z ? 1 : 0}>{z ? `${ta.nur} ${zieleText(z, v, t)}` : <span className="text-slate-500">{ta.wieGrund}</span>}</td>
              <td className="text-right">
                <Link href={link(b)} className="text-sm text-teal-700 hover:underline">
                  {ta.aendern}
                </Link>
              </td>
            </tr>
          );
        })}
      </tbody>
    </Tabelle>
  );
}
