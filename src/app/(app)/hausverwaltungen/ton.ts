import type { Decimal } from "@/lib/geld";
import type { Texte } from "@/i18n";
import type { LinienSymbol } from "@/lib/farben";

/** Optionen für den Filter „Hausverwaltung“ in allen Listen. */
export function hvOptionen(verwaltungen: Array<{ id: string; name: string }>, aktiv: string | undefined, href: (wert: string | undefined) => string, t: Texte) {
  const th = t.hausverwaltungen;
  return [
    { href: href(undefined), text: th.alle, aktiv: !aktiv },
    ...verwaltungen.map((v) => ({ href: href(v.id), text: v.name, aktiv: aktiv === v.id })),
    { href: href("ohne"), text: th.ohne, aktiv: aktiv === "ohne" },
  ];
}

/**
 * Teilt eine Reihe in Abschnitte aus vollständigen Ständen (durchgezogen) und aus Ständen mit nur
 * Leerstandsdaten (gestrichelt, Mindestwerte). Der Übergangspunkt gehört zu beiden Abschnitten.
 */
export function geteilteReihen<P extends { x: string; y: Decimal | null; nurLeerstand: boolean }>(name: string, farbe: string, punkte: P[], zusatz: string, extra: { gruppe?: string; symbol?: LinienSymbol } = {}) {
  const nurNah = (i: number) => punkte[i].nurLeerstand || !!punkte[i - 1]?.nurLeerstand || !!punkte[i + 1]?.nurLeerstand;
  // beide Abschnitte bilden einen Legenden-Eintrag (Gruppe), damit sie zusammen aus- und eingeblendet werden
  const gruppe = extra.gruppe ?? name;
  return [
    { name, farbe, symbol: extra.symbol, gruppe, punkte: punkte.map((p) => ({ x: p.x, y: p.nurLeerstand ? null : p.y })) },
    ...(punkte.some((p) => p.nurLeerstand) ? [{ name: `${name} (${zusatz})`, legende: name, farbe, gruppe, gestrichelt: true, punkte: punkte.map((p, i) => ({ x: p.x, y: nurNah(i) ? p.y : null })) }] : []),
  ];
}
