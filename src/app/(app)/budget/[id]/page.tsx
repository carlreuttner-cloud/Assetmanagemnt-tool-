import { notFound } from "next/navigation";
import { Formular } from "@/components/formular";
import { Begriff, MitHerleitung, Unbekannt } from "@/components/herleitung";
import { Auswahl, Feld, Felder, Kachel, Kacheln, Karte, Seitenkopf, Tabelle, Textfeld, rechts } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { ansichtStichtag, pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { isoDatum } from "@/lib/datum";
import { erlaubt, ladeRechengrundlage } from "@/lib/daten/portfolio";
import { formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import { abweichung, alsWerte, BUDGET_POSTEN, hausergebnis } from "@/lib/hausbudget";
import { hausSummen } from "@/lib/kennzahlen";
import { jahresNettokaltmiete } from "@/lib/miete";
import { budgetLoeschen, budgetSpeichern } from "../aktionen";

export default async function BudgetDetail({ params }: PageProps<"/budget/[id]">) {
  const { id } = await params;
  const kontext = await pruefeZugriff("gesellschaften");
  const t = texte(kontext.mandant.sprache);
  const tb = t.budget;
  const f = formatierer(kontext.mandant);
  const sicht = await sichtbarkeit(kontext);
  const b = await kontext.db.hausbudget.findFirst({
    where: { id, hausId: erlaubt(sicht.hausIds), haus: { gesellschaftId: erlaubt(sicht.gesellschaftIds) } },
    include: { haus: { select: { id: true, bezeichnung: true, gesellschaftId: true, gesellschaft: { select: { name: true } } } } },
  });
  if (!b) notFound();
  const stichtag = ansichtStichtag(kontext);
  const [{ haeuser }, investitionen] = await Promise.all([
    ladeRechengrundlage(kontext, { hausId: b.hausId }),
    kontext.db.investition.findMany({
      where: { hausId: b.hausId, datum: { gte: new Date(`${b.jahr}-01-01`), lte: new Date(`${b.jahr}-12-31`) } },
      orderBy: { datum: "asc" },
      select: { id: true, datum: true, betrag: true, beschreibung: true, kategorie: true },
    }),
  ]);
  const daten = haeuser[0];
  const soll = daten ? hausSummen(daten, stichtag).sollMonat : null;
  const w = alsWerte(b);
  const invIst = investitionen.reduce((s, i) => s.plus(i.betrag), dezimal(0));
  const ab = abweichung(w.investitionen, invIst);
  const ergebnis = hausergebnis(w);
  const schreiben = darf(kontext.rechte, "gesellschaften", "schreiben");
  const eingabe = (x: { toFixed(): string } | null) => (x === null ? null : f.eingabe(dezimal(x), 2));

  return (
    <div className="max-w-5xl space-y-6">
      <Seitenkopf
        titel={`${b.haus.bezeichnung} · ${tb.jahr} ${b.jahr}`}
        beschreibung={`${b.haus.gesellschaft.name} · ${t.planIst.stati[b.status]}${b.quelle ? ` · ${b.quelle}` : ""}`}
        zurueck={{ href: `/budget?gesellschaft=${b.haus.gesellschaftId}&jahr=${b.jahr}`, text: tb.zurueck }}
      />

      <Karte titel={tb.vergleich}>
        <Kacheln>
          <Kachel titel={tb.spalten.ergebnis} wert={ergebnis ? f.betragGanz(ergebnis) : <Unbekannt t={t} />} />
          <Kachel
            titel={<Begriff k="JNKM" t={t}>{tb.sollJnkm}</Begriff>}
            wert={soll ? <MitHerleitung wert={f.betragGanz(jahresNettokaltmiete(soll))} herleitung={{ berechnung: tb.sollJnkmFormel, stichtag: f.datum(stichtag), hinweis: tb.sollJnkmHinweis }} t={t} /> : <Unbekannt t={t} />}
            unter={tb.sollJnkmHinweis}
          />
          <Kachel titel={tb.spalten.invPlan} wert={w.investitionen ? f.betragGanz(w.investitionen) : <Unbekannt t={t} />} />
          <Kachel
            titel={tb.spalten.invIst}
            wert={<MitHerleitung wert={f.betragGanz(invIst)} herleitung={{ berechnung: tb.invIstFormel, stichtag: `${b.jahr}` }} t={t} />}
            unter={ab ? `${tb.spalten.abweichung}: ${f.betragGanz(ab.betrag)}${ab.prozent ? ` (${f.prozent(ab.prozent, 0)})` : ""}` : undefined}
          />
        </Kacheln>
      </Karte>

      <Karte titel={fuelle(tb.invIstTitel, { jahr: b.jahr })}>
        {investitionen.length === 0 ? (
          <p className="text-sm text-slate-500">{fuelle(tb.keineInvestitionen, { jahr: b.jahr })}</p>
        ) : (
          <Tabelle>
            <tbody>
              {investitionen.map((i) => (
                <tr key={i.id}>
                  <td className="whitespace-nowrap">{f.datum(isoDatum(i.datum))}</td>
                  <td>
                    {i.beschreibung}
                    {i.kategorie && <span className="ml-2 text-xs text-slate-500">{i.kategorie}</span>}
                  </td>
                  <td className={rechts}>{f.betrag(i.betrag)}</td>
                </tr>
              ))}
            </tbody>
          </Tabelle>
        )}
      </Karte>

      <Karte titel={tb.bearbeiten}>
        {schreiben ? (
          <Formular aktion={budgetSpeichern.bind(null, b.id)} absenden={t.allgemein.speichern}>
            <p className="text-xs text-slate-500">{tb.bearbeitenHinweis}</p>
            <Felder>
              {BUDGET_POSTEN.map((p) => (
                <Feld key={p} name={p} label={t.finanzen.posten[p]} wert={eingabe(b[p])} inputMode="decimal" />
              ))}
              <Feld name="investitionen" label={tb.felder.investitionen} wert={eingabe(b.investitionen)} inputMode="decimal" />
              <Auswahl name="status" label={t.planIst.status} pflicht wert={b.status} optionen={(["ENTWURF", "BESCHLOSSEN"] as const).map((s) => ({ wert: s, text: t.planIst.stati[s] }))} />
              <Feld name="beschlossenAm" label={t.planIst.beschlossenAm} typ="date" wert={b.beschlossenAm ? isoDatum(b.beschlossenAm) : null} />
              <Feld name="quelle" label={tb.quelle} wert={b.quelle} platzhalter={tb.quellePlatzhalter} breit />
              <Textfeld name="notiz" label={t.allgemein.notiz} wert={b.notiz} />
            </Felder>
          </Formular>
        ) : (
          <Tabelle>
            <tbody>
              {BUDGET_POSTEN.map((p) => (
                <tr key={p}>
                  <td>{t.finanzen.posten[p]}</td>
                  <td className={rechts}>{w[p] ? f.betrag(w[p]) : <Unbekannt t={t} />}</td>
                </tr>
              ))}
            </tbody>
          </Tabelle>
        )}
      </Karte>

      {schreiben && <Formular aktion={budgetLoeschen.bind(null, b.id)} absenden={tb.loeschen} bestaetigen={tb.loeschenFrage} art="gefahr" inline />}
    </div>
  );
}
