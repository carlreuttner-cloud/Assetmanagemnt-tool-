"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { alsDbDatum, heute } from "@/lib/datum";
import { erlaubt, ladeRechengrundlage } from "@/lib/daten/portfolio";
import { formatierer } from "@/lib/format";
import { dezimal, zuText } from "@/lib/geld";
import { EingabeFehler, formularLeser, fuehreAus, type AktionsErgebnis } from "@/lib/formular";
import { alsWerte, BUDGET_FELDER, BUDGET_POSTEN, planAusSumme, summiereBudgets } from "@/lib/hausbudget";
import { hausSummen } from "@/lib/kennzahlen";
import { jahresNettokaltmiete } from "@/lib/miete";

const VORLAGEN = ["leer", "vorjahr", "miete"] as const;
const STATUS = ["ENTWURF", "BESCHLOSSEN"] as const;

async function schreibKontext() {
  const kontext = await pruefeZugriff("gesellschaften", "schreiben");
  const sicht = await sichtbarkeit(kontext);
  return { kontext, sicht, db: kontext.db, t: texte(kontext.mandant.sprache) };
}

async function sichtbaresBudget(id: string) {
  const k = await schreibKontext();
  const b = await k.db.hausbudget.findFirst({ where: { id, hausId: erlaubt(k.sicht.hausIds), haus: { gesellschaftId: erlaubt(k.sicht.gesellschaftIds) } }, select: { id: true, hausId: true, jahr: true } });
  if (!b) throw new EingabeFehler(k.t.budget.budgetFehlt);
  return { ...k, budget: b };
}

export async function budgetAnlegen(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  let ziel = "";
  const ergebnis = await fuehreAus(async () => {
    const { kontext, sicht, db, t } = await schreibKontext();
    const tb = t.budget;
    const f = formularLeser(fd, kontext.mandant.sprache);
    const hausId = f.pflicht("hausId", tb.spalten.haus);
    const haus = await db.haus.findFirst({ where: { id: erlaubt(sicht.hausIds, hausId), gesellschaftId: erlaubt(sicht.gesellschaftIds) }, select: { id: true } });
    if (!haus) throw new EingabeFehler(tb.hausFehlt);
    const jahrText = f.pflicht("jahr", tb.jahr);
    if (!/^\d{4}$/.test(jahrText)) throw new EingabeFehler(fuelle(t.fehler.zahl, { feld: tb.jahr }));
    const jahr = Number(jahrText);
    if (await db.hausbudget.findFirst({ where: { hausId, jahr }, select: { id: true } })) throw new EingabeFehler(tb.vorhanden);
    const vorlage = f.auswahl("vorlage", tb.vorlage, VORLAGEN);
    const werte: Record<string, unknown> = {};
    let notiz: string | null = null;
    if (vorlage === "vorjahr") {
      const vj = await db.hausbudget.findFirst({ where: { hausId, jahr: jahr - 1 } });
      if (!vj) throw new EingabeFehler(tb.vorlageFehlt);
      for (const feld of BUDGET_FELDER) werte[feld] = vj[feld];
      notiz = fuelle(tb.vorlageNotiz.vorjahr, { jahr: jahr - 1 });
    } else if (vorlage === "miete") {
      const { haeuser } = await ladeRechengrundlage(kontext, { hausId });
      const daten = haeuser.find((h) => h.id === hausId);
      const stichtag = heute();
      const jnkm = daten ? jahresNettokaltmiete(hausSummen(daten, stichtag).sollMonat) : dezimal(0);
      werte.umsatzerloese = jnkm.toFixed(2);
      notiz = fuelle(tb.vorlageNotiz.miete, { datum: formatierer(kontext.mandant).datum(stichtag), betrag: formatierer(kontext.mandant).betrag(jnkm) });
    }
    const b = await db.hausbudget.create({ data: { hausId, jahr, status: "ENTWURF", erstelltVon: kontext.benutzer.name, notiz, ...werte } as never, select: { id: true } });
    ziel = `/budget/${b.id}`;
  });
  if (ergebnis.fehler) return ergebnis;
  redirect(ziel);
}

export async function budgetSpeichern(id: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db, t } = await sichtbaresBudget(id);
    const tb = t.budget;
    const f = formularLeser(fd, kontext.mandant.sprache);
    const status = f.auswahl("status", t.planIst.status, STATUS);
    const beschlossenAm = f.datumOptional("beschlossenAm", t.planIst.beschlossenAm);
    if (status === "BESCHLOSSEN" && !beschlossenAm) throw new EingabeFehler(t.planIst.beschlossenOhneDatum);
    const daten: Record<string, unknown> = { status, beschlossenAm: beschlossenAm ? alsDbDatum(beschlossenAm) : null, quelle: f.text("quelle"), notiz: f.text("notiz") };
    for (const p of BUDGET_POSTEN) daten[p] = zuText(f.betragOptional(p, t.finanzen.posten[p]));
    daten.investitionen = zuText(f.betragOptional("investitionen", tb.felder.investitionen));
    await db.hausbudget.update({ where: { id }, data: daten as never });
    refresh();
    return { ok: t.allgemein.gespeichert };
  });
}

export async function budgetLoeschen(id: string): Promise<AktionsErgebnis> {
  let ziel = "";
  const ergebnis = await fuehreAus(async () => {
    const { db, budget } = await sichtbaresBudget(id);
    const h = await db.haus.findFirst({ where: { id: budget.hausId }, select: { gesellschaftId: true } });
    await db.hausbudget.delete({ where: { id } });
    ziel = `/budget?gesellschaft=${h?.gesellschaftId ?? ""}&jahr=${budget.jahr}`;
  });
  if (ergebnis.fehler) return ergebnis;
  redirect(ziel);
}

/** Übernimmt die vollständigen Posten der Summe in den Plan der Gesellschaft (nur Entwurf). */
export async function budgetInPlan(gesellschaftId: string, jahr: number): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, sicht, db, t } = await schreibKontext();
    const tb = t.budget;
    const g = await db.gesellschaft.findFirst({ where: { id: erlaubt(sicht.gesellschaftIds, gesellschaftId) }, select: { id: true } });
    if (!g) throw new EingabeFehler(t.planIst.gesellschaftFehlt);
    // Nur wer alle Häuser der Gesellschaft sieht, darf die Summe in den Plan übernehmen (sonst wäre sie zu niedrig).
    const haeuser = await db.haus.findMany({ where: { gesellschaftId: g.id, id: erlaubt(sicht.hausIds) }, select: { id: true } });
    if ((await db.haus.count({ where: { gesellschaftId: g.id } })) !== haeuser.length) throw new EingabeFehler(tb.nichtAlleHaeuser);
    const budgets = await db.hausbudget.findMany({ where: { jahr, hausId: { in: haeuser.map((h) => h.id) } } });
    const summe = summiereBudgets(
      haeuser.map((h) => h.id),
      budgets.map((b) => ({ hausId: b.hausId, ...alsWerte(b) })),
    );
    const { werte } = planAusSumme(summe);
    const vollstaendig = Object.entries(werte).filter(([, w]) => w !== null);
    if (vollstaendig.length === 0) throw new EingabeFehler(tb.keineVollstaendig);
    const daten = Object.fromEntries(vollstaendig.map(([p, w]) => [p, w!.toFixed(2)]));
    const notiz = fuelle(tb.planNotiz, { datum: formatierer(kontext.mandant).datum(heute()) });
    const plan = await db.planjahr.findFirst({ where: { gesellschaftId: g.id, jahr }, select: { id: true, status: true } });
    if (plan?.status === "BESCHLOSSEN") throw new EingabeFehler(fuelle(tb.planBeschlossen, { jahr }));
    if (plan) await db.planjahr.update({ where: { id: plan.id }, data: { ...daten, notiz } as never });
    else await db.planjahr.create({ data: { gesellschaftId: g.id, jahr, status: "ENTWURF", erstelltVon: kontext.benutzer.name, quelle: null, notiz, ...daten } as never });
    refresh();
    return { ok: fuelle(plan ? tb.planAktualisiert : tb.planAngelegt, { jahr, anzahl: vollstaendig.length }) };
  });
}
