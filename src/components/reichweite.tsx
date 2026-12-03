import Link from "next/link";
import { Unbekannt } from "@/components/herleitung";
import { Marke } from "@/components/ui";
import { fuelle, type Texte } from "@/i18n";
import type { Formatierer } from "@/lib/format";
import type { ReichweiteStatus } from "@/lib/gesellschaftskonto";
import { quartalImJahr, quartalJahr, type QuartalNr } from "@/lib/quartalszahlungen";

/** „Q4/2026“ */
export const quartalName = (t: Texte) => (q: QuartalNr) => fuelle(t.monatsende.quartalName, { q: quartalImJahr(q), jahr: quartalJahr(q) });

/** Satz „reicht bis …, danach Fehlbetrag ca. … je Quartal“. */
export function reichweiteSatz(s: ReichweiteStatus, t: Texte, f: Formatierer): string | null {
  const tm = t.monatsende;
  const name = quartalName(t);
  if (s.art === "unbekannt") return null;
  if (s.art === "reicht") return fuelle(tm.satzReicht, { bis: name(s.bis) });
  if (!s.fehlbetragJeQuartal) return fuelle(tm.satzEinmalig, { bis: s.bis === null ? name(s.ersteLuecke - 1) : name(s.bis) });
  const fehl = f.betragGanz(s.fehlbetragJeQuartal);
  return s.bis === null ? fuelle(tm.satzSofort, { quartal: name(s.ersteLuecke), fehlbetrag: fehl }) : fuelle(tm.satz, { bis: name(s.bis), fehlbetrag: fehl });
}

/** Marke „reicht bis …“ für Listen. */
export function ReichtBis({ s, t, href }: { s: ReichweiteStatus; t: Texte; href?: string }) {
  const tm = t.monatsende;
  const name = quartalName(t);
  const inhalt =
    s.art === "unbekannt" ? (
      <Unbekannt t={t} grund={s.grund === "kontostand" ? tm.unbekanntKonto : tm.unbekanntZufluss} />
    ) : s.art === "reicht" ? (
      <Marke ton="gut">{fuelle(tm.reichtUeber, { quartal: name(s.bis) })}</Marke>
    ) : s.bis === null ? (
      <Marke ton="schlecht">{fuelle(tm.reichtNicht, { quartal: name(s.ersteLuecke) })}</Marke>
    ) : (
      <Marke ton={s.quartaleBisLuecke < 4 ? "warnung" : "neutral"}>{name(s.bis)}</Marke>
    );
  return href && s.art !== "unbekannt" ? (
    <Link href={href} className="hover:underline">
      {inhalt}
    </Link>
  ) : (
    inhalt
  );
}
