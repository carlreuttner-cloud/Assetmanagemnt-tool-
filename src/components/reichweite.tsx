import Link from "next/link";
import { Unbekannt } from "@/components/herleitung";
import { Marke } from "@/components/ui";
import { fuelle, type Texte } from "@/i18n";
import type { Formatierer } from "@/lib/format";
import type { QuartalNr } from "@/lib/quartalszahlungen";
import type { Reichweite } from "@/lib/reichweite";

/** Satz „reicht bis …, danach Fehlbetrag ca. … je Quartal“. */
export function reichweiteSatz(r: Reichweite, t: Texte, f: Formatierer, name: (q: QuartalNr) => string): string | null {
  const tr = t.reichweite;
  const s = r.status;
  if (s.art === "unbekannt") return null;
  if (s.art === "reicht") return fuelle(tr.satzReicht, { bis: name(s.bis) });
  if (!s.fehlbetragJeQuartal) return fuelle(tr.satzEinmalig, { bis: s.bis === null ? name(s.ersteLuecke - 1) : name(s.bis) });
  const fehl = f.betragGanz(s.fehlbetragJeQuartal);
  return s.bis === null ? fuelle(tr.satzSofort, { quartal: name(s.ersteLuecke), fehlbetrag: fehl }) : fuelle(tr.satz, { bis: name(s.bis), fehlbetrag: fehl });
}

/** Marke „reicht bis …“ für Listen. */
export function ReichtBis({ r, t, name, href }: { r: Reichweite; t: Texte; name: (q: QuartalNr) => string; href?: string }) {
  const tr = t.reichweite;
  const s = r.status;
  const inhalt =
    s.art === "unbekannt" ? (
      <Unbekannt t={t} grund={s.grund === "kontostand" ? tr.unbekanntKonto : tr.unbekanntZufluss} />
    ) : s.art === "reicht" ? (
      <Marke ton="gut">{fuelle(tr.reichtUeber, { quartal: name(s.bis) })}</Marke>
    ) : s.bis === null ? (
      <Marke ton="schlecht">{fuelle(tr.reichtNicht, { quartal: name(s.ersteLuecke) })}</Marke>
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
