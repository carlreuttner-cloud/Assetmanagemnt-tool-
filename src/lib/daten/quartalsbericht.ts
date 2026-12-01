import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { darf } from "@/lib/auth/rechte";
import { idFilter, sichtbarkeitFuer } from "@/lib/auth/sichtbarkeit";
import { istVoll } from "@/lib/auth/umfang";
import type { Kontext } from "@/lib/auth/kontext";
import { isoDatum } from "@/lib/datum";
import { dezimal } from "@/lib/geld";
import { erstelleQuartalsbericht, type Quartal, type QuartalsberichtInhalt } from "@/lib/quartalsbericht";
import { ladeRechengrundlage } from "./portfolio";

/** Rechnet den Bericht für das Portfolio (gesellschaftId null) oder eine sichtbare Gesellschaft. */
export async function baueQuartalsbericht(kontext: Kontext, gesellschaftId: string | null, jahr: number, quartal: Quartal, texte: { portfolio: string }): Promise<QuartalsberichtInhalt | null> {
  const grundlage = await ladeRechengrundlage(kontext, gesellschaftId ? { gesellschaftId } : {});
  const gesellschaftIds = [...new Set([...grundlage.haeuser.map((h) => h.gesellschaftId), ...grundlage.kredite.map((k) => k.gesellschaftId)])];
  if (gesellschaftId && !gesellschaftIds.includes(gesellschaftId)) {
    const sichtbar = grundlage.sicht.gesellschaftIds === "alle" || grundlage.sicht.gesellschaftIds.includes(gesellschaftId);
    if (!sichtbar) return null;
    gesellschaftIds.push(gesellschaftId);
  }
  const [gesellschaften, haeuser, kredite, covenants, kontostaende] = await Promise.all([
    kontext.db.gesellschaft.findMany({ where: { id: { in: gesellschaftIds } }, select: { id: true, name: true } }),
    kontext.db.haus.findMany({ where: { id: { in: grundlage.haeuser.map((h) => h.id) } }, select: { id: true, bezeichnung: true } }),
    kontext.db.kredit.findMany({ where: { id: { in: grundlage.kredite.map((k) => k.id) } }, select: { id: true, bezeichnung: true, bank: true } }),
    kontext.db.covenant.findMany({ where: { kreditId: { in: grundlage.kredite.map((k) => k.id) } }, orderBy: [{ folge: "asc" }, { kennzahl: "asc" }], select: { kreditId: true, kennzahl: true, folge: true, vergleich: true, schwellenwert: true } }),
    kontext.db.bankkontostand.findMany({ where: { gesellschaftId: { in: gesellschaftIds } }, select: { id: true, gesellschaftId: true, konto: true, stichtag: true, betrag: true, quelle: true } }),
  ]);
  const name = gesellschaftId ? gesellschaften.find((g) => g.id === gesellschaftId)?.name : texte.portfolio;
  if (!name) return null;
  return erstelleQuartalsbericht({
    umfang: { art: gesellschaftId ? "gesellschaft" : "portfolio", name },
    mandant: kontext.mandant.name,
    jahr,
    quartal,
    erstelltAm: new Date(),
    erstelltVon: kontext.benutzer.name,
    haeuser: grundlage.haeuser,
    kredite: grundlage.kredite,
    referenzwerte: grundlage.referenzwerte,
    namen: {
      haus: new Map(haeuser.map((h) => [h.id, h.bezeichnung])),
      kredit: new Map(kredite.map((k) => [k.id, { name: k.bezeichnung, bank: k.bank }])),
      gesellschaft: new Map(gesellschaften.map((g) => [g.id, g.name])),
    },
    covenants: covenants.map((c) => ({ ...c, schwellenwert: c.schwellenwert === null ? null : dezimal(c.schwellenwert) })),
    kontostaende: kontostaende.map((k) => ({ id: k.id, gesellschaftId: k.gesellschaftId, konto: k.konto, stichtag: isoDatum(k.stichtag), betrag: dezimal(k.betrag), quelle: k.quelle })),
    gesellschaftIds: gesellschaften.map((g) => g.id),
  });
}

/**
 * Welche Berichte eine Person sehen darf: Eingeschränkte Rollen (Investor) nur freigegebene Berichte
 * ihrer Gesellschaften, nie Portfolio-Berichte (sie enthalten fremde Gesellschaften).
 */
export function berichtFilter(rolle: Kontext["rolle"], gesellschaftIds: string[] | "alle", portfolio = true) {
  const intern = rolle === "ADMIN" || rolle === "MITARBEITER";
  if (intern && portfolio && gesellschaftIds === "alle") return {};
  return { gesellschaftId: { ...idFilter(gesellschaftIds), not: null }, ...(intern ? {} : { status: "FREIGEGEBEN" as const }) };
}

function berichtsrechte(kontext: Kontext) {
  const sicht = sichtbarkeitFuer(kontext, kontext.bereich ?? "berichte");
  const bewertungen = darf(kontext.rechte, "bewertung") ? sichtbarkeitFuer(kontext, "bewertung").hausIds : [];
  const portfolio = (kontext.rolle === "ADMIN" || kontext.rolle === "MITARBEITER") && kontext.bereich !== "investorenportal" && istVoll(sicht) && bewertungen === "alle";
  return { sicht, bewertungen, portfolio };
}

/** Nur Gesellschaften, für die die Rechengrundlage vollständig geladen werden darf. */
export function erstellUmfang(kontext: Kontext) {
  const { sicht, bewertungen, portfolio } = berichtsrechte(kontext);
  const ausgeschlossen: Prisma.HausWhereInput[] = [];
  for (const ids of [sicht.hausIds, bewertungen]) {
    if (ids !== "alle") ausgeschlossen.push({ id: { notIn: ids } });
  }
  const gesellschaften: Prisma.GesellschaftWhereInput = { id: idFilter(sicht.gesellschaftIds) };
  if (ausgeschlossen.length) gesellschaften.haeuser = { none: { OR: ausgeschlossen } };
  return { portfolio, gesellschaften };
}

/** Der gesamte eingefrorene Bericht einschließlich seiner Summen muss sichtbar sein. */
export async function quartalsberichtFilter(kontext: Kontext, id?: string): Promise<Prisma.QuartalsberichtWhereInput> {
  const { sicht, bewertungen, portfolio } = berichtsrechte(kontext);
  const rolle = kontext.bereich === "investorenportal" ? "INVESTOR" : kontext.rolle;
  const filter = { ...berichtFilter(rolle, sicht.gesellschaftIds, portfolio), id };
  if (sicht.hausIds === "alle" && bewertungen === "alle") return filter;

  // JSONB-Teilmengenprüfung: [] ist beweisbar leer, fehlende oder ungültige Felder bleiben gesperrt.
  const bedingungen = [Prisma.sql`"mandantId" = ${kontext.mandant.id}`];
  if (id !== undefined) bedingungen.push(Prisma.sql`id = ${id}`);
  for (const [feld, ids] of [["hausIds", sicht.hausIds], ["bewerteteHausIds", bewertungen]] as const) {
    if (ids !== "alle") bedingungen.push(Prisma.sql`jsonb_typeof(inhalt -> ${feld}::text) = 'array' AND (inhalt -> ${feld}::text) <@ ${JSON.stringify(ids)}::jsonb`);
  }
  const erlaubt = await kontext.db.$queryRaw<{ id: string }[]>`SELECT id FROM "Quartalsbericht" WHERE ${Prisma.join(bedingungen, " AND ")}`;
  return { ...filter, id: { in: erlaubt.map((b) => b.id) } };
}
