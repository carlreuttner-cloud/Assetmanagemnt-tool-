import Link from "next/link";
import { Formular } from "@/components/formular";
import { MitHerleitung, Unbekannt } from "@/components/herleitung";
import { Auswahl, Feld, Felder, Karte, Leer, Marke, Seitenkopf, Tabelle, knopfKlasse, rechts } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { heute } from "@/lib/datum";
import { erlaubt } from "@/lib/daten/portfolio";
import { formatierer } from "@/lib/format";
import { dezimal, type Decimal } from "@/lib/geld";
import { abweichung, alsWerte, BUDGET_POSTEN, hausergebnis, summiereBudgets, type BudgetWerte } from "@/lib/hausbudget";
import { budgetAnlegen, budgetInPlan } from "./aktionen";

const EINGABE = "mt-1 block w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm shadow-sm";

export default async function BudgetSeite({ searchParams }: PageProps<"/budget">) {
  const kontext = await pruefeZugriff("gesellschaften");
  const t = texte(kontext.mandant.sprache);
  const tb = t.budget;
  const f = formatierer(kontext.mandant);
  const sp = await searchParams;
  const sicht = await sichtbarkeit(kontext);
  const schreiben = darf(kontext.rechte, "gesellschaften", "schreiben");
  const gesellschaften = await kontext.db.gesellschaft.findMany({ where: { id: erlaubt(sicht.gesellschaftIds) }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  if (gesellschaften.length === 0) {
    return (
      <div>
        <Seitenkopf titel={tb.titel} beschreibung={tb.beschreibung} />
        <Leer>{tb.keineGesellschaft}</Leer>
      </div>
    );
  }
  const g = gesellschaften.find((x) => x.id === sp.gesellschaft) ?? gesellschaften[0];
  const jahr = typeof sp.jahr === "string" && /^\d{4}$/.test(sp.jahr) ? Number(sp.jahr) : Number(heute().slice(0, 4));
  const haeuser = await kontext.db.haus.findMany({ where: { gesellschaftId: g.id, id: erlaubt(sicht.hausIds) }, orderBy: { bezeichnung: "asc" }, select: { id: true, bezeichnung: true } });
  const ids = haeuser.map((h) => h.id);
  const [budgets, investitionen, plan, alleHaeuser] = await Promise.all([
    kontext.db.hausbudget.findMany({ where: { jahr, hausId: { in: ids } } }),
    kontext.db.investition.groupBy({ by: ["hausId"], where: { hausId: { in: ids }, datum: { gte: new Date(`${jahr}-01-01`), lte: new Date(`${jahr}-12-31`) } }, _sum: { betrag: true } }),
    kontext.db.planjahr.findFirst({ where: { gesellschaftId: g.id, jahr } }),
    kontext.db.haus.count({ where: { gesellschaftId: g.id } }),
  ]);
  const budgetJe = new Map(budgets.map((b) => [b.hausId, b]));
  const invJe = new Map(investitionen.map((i) => [i.hausId, i._sum.betrag ? dezimal(i._sum.betrag) : dezimal(0)]));
  const summe = summiereBudgets(ids, budgets.map((b) => ({ hausId: b.hausId, ...alsWerte(b) })));
  const invIstSumme = ids.reduce((s, id) => s.plus(invJe.get(id) ?? 0), dezimal(0));
  const zeige = (w: Decimal | null) => (w === null ? <Unbekannt t={t} /> : f.betragGanz(w));
  const ertraege = (b: BudgetWerte) => (b.umsatzerloese && b.sonstigeErtraege ? b.umsatzerloese.plus(b.sonstigeErtraege) : null);
  const aufwand = (b: BudgetWerte) => {
    const teile = ["materialaufwand", "personalaufwand", "sonstigeAufwendungen", "abschreibungen", "zinsaufwendungen"] as const;
    return teile.some((p) => b[p] === null) ? null : teile.reduce((s, p) => s.plus(b[p]!), dezimal(0));
  };
  const jahre = [jahr - 1, jahr, jahr + 1];

  return (
    <div className="max-w-6xl space-y-6">
      <Seitenkopf titel={tb.titel} beschreibung={tb.beschreibung} />

      <form method="get" action="/budget" className="flex flex-wrap items-end gap-3">
        <label className="block text-sm">
          <span className="font-medium text-slate-700">{tb.gesellschaft}</span>
          <select name="gesellschaft" defaultValue={g.id} className={EINGABE}>
            {gesellschaften.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="font-medium text-slate-700">{tb.jahr}</span>
          <input name="jahr" defaultValue={jahr} inputMode="numeric" className={`${EINGABE} w-28`} />
        </label>
        <button type="submit" className={knopfKlasse("sekundaer")}>
          {tb.anzeigen}
        </button>
        <span className="flex gap-2 pb-1.5 text-sm">
          {jahre.map((j) => (
            <Link key={j} href={`/budget?gesellschaft=${g.id}&jahr=${j}`} className={j === jahr ? "font-semibold" : "text-teal-700 hover:underline"}>
              {j}
            </Link>
          ))}
        </span>
      </form>

      <Karte titel={fuelle(tb.haeuser, { jahr })}>
        {haeuser.length === 0 ? (
          <Leer>{tb.keineHaeuser}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{tb.spalten.haus}</th>
                <th>{tb.spalten.status}</th>
                <th className={rechts}>{tb.spalten.ertraege}</th>
                <th className={rechts}>{tb.spalten.aufwand}</th>
                <th className={rechts}>{tb.spalten.ergebnis}</th>
                <th className={rechts}>{tb.spalten.invPlan}</th>
                <th className={rechts}>{tb.spalten.invIst}</th>
                <th className={rechts}>{tb.spalten.abweichung}</th>
              </tr>
            </thead>
            <tbody>
              {haeuser.map((h) => {
                const b = budgetJe.get(h.id);
                const ist = invJe.get(h.id) ?? dezimal(0);
                if (!b) {
                  return (
                    <tr key={h.id} data-budget-haus={h.bezeichnung}>
                      <td>{h.bezeichnung}</td>
                      <td colSpan={5}>
                        {schreiben ? (
                          <Formular aktion={budgetAnlegen} absenden={tb.anlegen} className="flex flex-wrap items-center gap-2" inline>
                            <input type="hidden" name="hausId" value={h.id} />
                            <input type="hidden" name="jahr" value={jahr} />
                            <select name="vorlage" defaultValue="miete" className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm" aria-label={tb.vorlage}>
                              {(["leer", "vorjahr", "miete"] as const).map((v) => (
                                <option key={v} value={v}>
                                  {tb.vorlagen[v]}
                                </option>
                              ))}
                            </select>
                          </Formular>
                        ) : (
                          <span className="text-sm text-slate-500">{tb.keinBudget}</span>
                        )}
                      </td>
                      <td className={rechts}>{f.betragGanz(ist)}</td>
                      <td className={rechts}>–</td>
                    </tr>
                  );
                }
                const w = alsWerte(b);
                const ab = abweichung(w.investitionen, ist);
                return (
                  <tr key={h.id} data-budget-haus={h.bezeichnung}>
                    <td>
                      <Link href={`/budget/${b.id}`} className="font-medium hover:underline">
                        {h.bezeichnung}
                      </Link>
                      {b.quelle && <div className="text-xs text-slate-500">{b.quelle}</div>}
                    </td>
                    <td>
                      <Marke ton={b.status === "BESCHLOSSEN" ? "gut" : "neutral"}>{t.planIst.stati[b.status]}</Marke>
                    </td>
                    <td className={rechts}>{zeige(ertraege(w))}</td>
                    <td className={rechts}>{zeige(aufwand(w))}</td>
                    <td className={`${rechts} font-medium`}>{zeige(hausergebnis(w))}</td>
                    <td className={rechts}>{zeige(w.investitionen)}</td>
                    <td className={rechts}>{f.betragGanz(ist)}</td>
                    <td className={rechts}>
                      {ab ? (
                        <MitHerleitung ausrichtung="rechts" wert={`${f.betragGanz(ab.betrag)}${ab.prozent ? ` (${f.prozent(ab.prozent, 0)})` : ""}`} herleitung={{ berechnung: tb.abweichungFormel, quelle: tb.invIstFormel }} t={t} />
                      ) : (
                        <Unbekannt t={t} />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Tabelle>
        )}
      </Karte>

      {haeuser.length > 0 && (
        <Karte titel={fuelle(tb.summeTitel, { jahr })}>
          <p className="mb-3 text-xs text-slate-500">{tb.summeHinweis}</p>
          <Tabelle>
            <thead>
              <tr>
                <th>{tb.spalten.posten}</th>
                <th className={rechts}>{tb.spalten.summe}</th>
                <th className={rechts}>{tb.spalten.vollstaendig}</th>
                <th className={rechts}>
                  {plan ? (
                    <Link href={`/plan-ist/${plan.id}`} className="hover:underline">
                      {tb.spalten.plan} ({t.planIst.stati[plan.status]})
                    </Link>
                  ) : (
                    tb.spalten.plan
                  )}
                </th>
              </tr>
            </thead>
            <tbody>
              {[...BUDGET_POSTEN, "investitionen" as const].map((p) => {
                const s = summe[p];
                const planWert = p !== "investitionen" && plan?.[p] != null ? dezimal(plan[p]!) : null;
                return (
                  <tr key={p} data-budget-posten={p}>
                    <td>{p === "investitionen" ? tb.felder.investitionen : t.finanzen.posten[p]}</td>
                    <td className={rechts}>
                      {s.wert ? f.betragGanz(s.wert) : <Unbekannt t={t} />}
                      {s.fehlend > 0 && s.bekannt > 0 && <div className="text-xs text-amber-700">{t.allgemein.unvollstaendig}</div>}
                    </td>
                    <td className={`${rechts} ${s.fehlend > 0 ? "text-amber-700" : ""}`}>{fuelle(tb.unvollstaendig, { bekannt: s.bekannt, gesamt: ids.length })}</td>
                    <td className={rechts}>{p === "investitionen" ? `${tb.spalten.invIst}: ${f.betragGanz(invIstSumme)}` : plan ? zeige(planWert) : tb.keinPlan}</td>
                  </tr>
                );
              })}
            </tbody>
          </Tabelle>
          {haeuser.length < alleHaeuser && <p className="mt-3 text-sm text-amber-700">{tb.nichtAlleHaeuser}</p>}
          {schreiben && haeuser.length === alleHaeuser && plan?.status !== "BESCHLOSSEN" && (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Formular aktion={budgetInPlan.bind(null, g.id, jahr)} absenden={tb.inPlan} bestaetigen={tb.inPlanFrage} art="sekundaer" className="flex flex-wrap items-center gap-3" />
              {plan && (
                <Link href={`/plan-ist/${plan.id}`} className="text-sm text-teal-700 hover:underline">
                  {tb.zumPlan} →
                </Link>
              )}
            </div>
          )}
          {plan?.status === "BESCHLOSSEN" && <p className="mt-3 text-sm text-slate-600">{fuelle(tb.planBeschlossen, { jahr })}</p>}
        </Karte>
      )}

      {schreiben && haeuser.length > 0 && (
        <Karte titel={tb.anlegen}>
          <Formular aktion={budgetAnlegen} absenden={tb.anlegen}>
            <Felder>
              <Auswahl name="hausId" label={tb.spalten.haus} pflicht optionen={haeuser.map((h) => ({ wert: h.id, text: h.bezeichnung }))} />
              <Feld name="jahr" label={tb.jahr} pflicht wert={String(jahr + 1)} inputMode="numeric" />
              <Auswahl name="vorlage" label={tb.vorlage} pflicht wert="vorjahr" optionen={(["leer", "vorjahr", "miete"] as const).map((v) => ({ wert: v, text: tb.vorlagen[v] }))} />
            </Felder>
          </Formular>
        </Karte>
      )}
    </div>
  );
}
