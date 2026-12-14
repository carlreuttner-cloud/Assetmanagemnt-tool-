import Link from "next/link";
import { ExportDaten } from "@/components/export-daten";
import { exportKopf } from "@/lib/export/seiten/kopf";
import { exportInvestoren } from "@/lib/export/seiten/investoren";
import { Formular } from "@/components/formular";
import { Begriff } from "@/components/herleitung";
import { Bearbeitbar } from "@/components/bearbeitbar";
import { bearbeitenFuer } from "@/lib/daten/bearbeiten";
import { Auswahl, Feld, Felder, Kachel, Kacheln, Karte, Leer, Marke, Seitenkopf, Tabelle, Textfeld, rechts } from "@/components/ui";
import { texte } from "@/i18n";
import { ansichtStichtag, pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { isoDatum } from "@/lib/datum";
import { investorFilter } from "@/lib/daten/investoren";
import { erlaubt } from "@/lib/daten/portfolio";
import { formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import { kontosummen } from "@/lib/kapitalkonto";
import { Seitennavigation } from "@/components/seitennavigation";
import { seitenweise, zahlWert } from "@/lib/seiten";
import { investorAnlegen } from "./aktionen";

export default async function InvestorenSeite({ searchParams }: PageProps<"/investoren">) {
  const kontext = await pruefeZugriff("investoren");
  const t = texte(kontext.mandant.sprache);
  const ti = t.investoren;
  const f = formatierer(kontext.mandant);
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const sicht = await sichtbarkeit(kontext);
  const schreiben = darf(kontext.rechte, "investoren", "schreiben");
  const stichtag = ansichtStichtag(kontext);
  const [investoren, ohneInvestor] = await Promise.all([
    kontext.db.investor.findMany({
      where: { ...investorFilter(sicht.gesellschaftIds), ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { ansprechpartner: { some: { name: { contains: q, mode: "insensitive" } } } }] } : {}) },
      orderBy: { name: "asc" },
      include: {
        beteiligungen: { where: { gesellschaftId: erlaubt(sicht.gesellschaftIds) }, include: { gesellschaft: { select: { name: true } }, bewegungen: { select: { art: true, datum: true, betrag: true } } } },
        ansprechpartner: { orderBy: { name: "asc" } },
        kontakte: { orderBy: { datum: "desc" } },
      },
    }),
    kontext.db.gesellschafter.count({ where: { investorId: null, gesellschaftId: erlaubt(sicht.gesellschaftIds) } }),
  ]);
  const empfaenger = investoren.flatMap((i) => i.ansprechpartner.filter((a) => a.berichtsempfaenger).map((a) => ({ i, a })));
  const offeneWv = investoren.flatMap((i) => i.kontakte.filter((k) => k.wiedervorlageAm && !k.erledigtAm).map((k) => ({ i, k })));
  const faellig = offeneWv.filter((x) => isoDatum(x.k.wiedervorlageAm!) <= stichtag);
  const zeilen = investoren.map((i) => ({
    i,
    netto: i.beteiligungen.reduce(
      (s, b) => s.plus(kontosummen(b.bewegungen.map((x) => ({ art: x.art, datum: x.datum ? isoDatum(x.datum) : null, betrag: dezimal(x.betrag) })), stichtag).nettoEinlagen),
      dezimal(0),
    ),
    haupt: i.ansprechpartner.find((a) => a.hauptkontakt),
    letzter: i.kontakte[0],
    wv: i.kontakte.filter((k) => k.wiedervorlageAm && !k.erledigtAm).sort((a, b) => a.wiedervorlageAm!.getTime() - b.wiedervorlageAm!.getTime())[0],
  }));
  // Seitenweise Ausgabe (100 je Seite), Sortierung per Spaltenklick auf dem Server über alle Seiten
  const seite = seitenweise(zeilen, sp, [
    (z) => z.i.name,
    (z) => z.i.beteiligungen.map((b) => b.gesellschaft.name).join(", ") || null,
    (z) => (z.i.beteiligungen.length ? zahlWert(z.netto) : null),
    (z) => z.haupt?.name ?? null,
    (z) => (z.letzter ? isoDatum(z.letzter.datum) : null),
    (z) => (z.wv ? isoDatum(z.wv.wiedervorlageAm!) : null),
  ]);
  const bi = await bearbeitenFuer(kontext, "Investor", seite.zeilen.map((z) => z.i.id));

  return (
    <div className="max-w-6xl space-y-6">
      {investoren.length > 0 && (
        <ExportDaten
          modell={() =>
          exportInvestoren(
            {
              zeilen: zeilen.map(({ i, netto, haupt, letzter, wv }) => ({
                name: i.name,
                art: ti.arten[i.art],
                beteiligungen: i.beteiligungen.map((b) => b.gesellschaft.name),
                netto: i.beteiligungen.length ? netto : null,
                hauptkontakt: haupt ? `${haupt.name}${haupt.funktion ? ` (${haupt.funktion})` : ""}` : null,
                letzterKontakt: letzter ? { datum: isoDatum(letzter.datum)!, betreff: letzter.betreff } : null,
                wiedervorlage: wv ? isoDatum(wv.wiedervorlageAm!) : null,
              })),
              empfaenger: empfaenger.length,
              wiedervorlagen: faellig.length,
              ohneInvestor,
              filter: [q ? `„${q}“` : ""],
            },
            exportKopf(kontext),
            t,
            f,
          )}
        />
      )}
      <Seitenkopf titel={ti.titel} beschreibung={ti.beschreibung} />

      <Kacheln>
        <Kachel titel={ti.kacheln.investoren} wert={String(investoren.length)} />
        <Kachel titel={ti.kacheln.beteiligungen} wert={String(investoren.reduce((n, i) => n + i.beteiligungen.length, 0))} />
        <Kachel titel={ti.kacheln.empfaenger} wert={String(empfaenger.length)} />
        <Kachel titel={ti.kacheln.wiedervorlagen} wert={String(faellig.length)} ton={faellig.length ? "warnung" : undefined} />
        <Kachel titel={ti.kacheln.ohneInvestor} wert={String(ohneInvestor)} ton={ohneInvestor ? "warnung" : undefined} />
      </Kacheln>

      <Karte titel={ti.liste}>
        <form method="get" action="/investoren" className="mb-3 flex gap-2">
          <input name="q" defaultValue={q} placeholder={ti.suche} className="w-64 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm" />
        </form>
        {investoren.length === 0 ? (
          <Leer>{ti.keine}</Leer>
        ) : (
          <>
          <Tabelle seite={seite}>
            <thead>
              <tr>
                <th>{ti.spalten.name}</th>
                <th>{ti.spalten.beteiligungen}</th>
                <th className={rechts}>
                  <Begriff k="NettoEinlagen" t={t}>{ti.spalten.nettoEinlagen}</Begriff>
                </th>
                <th>{ti.spalten.hauptkontakt}</th>
                <th>{ti.spalten.letzterKontakt}</th>
                <th>{ti.spalten.wiedervorlage}</th>
              </tr>
            </thead>
            <tbody>
              {seite.zeilen.map(({ i, netto, haupt, letzter, wv }) => {
                return (
                  <tr key={i.id} data-investor={i.name}>
                    <td>
                      <Bearbeitbar tabelle="Investor" id={i.id} feld="name" wert={i.name} darf={bi.darf} quellen={bi.quellen} t={t} f={f} href={`/investoren/${i.id}`} linkKlasse="font-medium hover:underline" />
                      <div className="text-xs text-slate-500">{ti.arten[i.art]}</div>
                    </td>
                    <td className="text-sm">{i.beteiligungen.map((b) => b.gesellschaft.name).join(", ") || "–"}</td>
                    <td className={rechts}>{i.beteiligungen.length ? f.betragGanz(netto) : "–"}</td>
                    <td className="text-sm">{haupt ? `${haupt.name}${haupt.funktion ? ` (${haupt.funktion})` : ""}` : "–"}</td>
                    <td className="text-sm">{letzter ? `${f.datum(isoDatum(letzter.datum))} · ${letzter.betreff}` : "–"}</td>
                    <td>{wv ? <Marke ton={isoDatum(wv.wiedervorlageAm!) <= stichtag ? "warnung" : "neutral"}>{f.datum(isoDatum(wv.wiedervorlageAm!))}</Marke> : "–"}</td>
                  </tr>
                );
              })}
            </tbody>
          </Tabelle>
          <Seitennavigation seite={seite} pfad="/investoren" sp={sp} t={t} f={f} />
          </>
        )}
      </Karte>

      <Karte titel={ti.empfaengerListe}>
        <p className="mb-3 text-xs text-slate-500">{ti.empfaengerListeHinweis}</p>
        {empfaenger.length === 0 ? (
          <Leer>{ti.keineEmpfaenger}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{ti.eSpalten.investor}</th>
                <th>{ti.eSpalten.name}</th>
                <th>{ti.eSpalten.email}</th>
                <th>{ti.eSpalten.gesellschaften}</th>
              </tr>
            </thead>
            <tbody>
              {empfaenger.map(({ i, a }) => (
                <tr key={a.id}>
                  <td>
                    <Link href={`/investoren/${i.id}`} className="hover:underline">
                      {i.name}
                    </Link>
                  </td>
                  <td>
                    {a.name}
                    {a.funktion && <span className="ml-1 text-xs text-slate-500">{a.funktion}</span>}
                  </td>
                  <td className="text-sm">{a.email ?? "–"}</td>
                  <td className="text-sm">{i.beteiligungen.map((b) => b.gesellschaft.name).join(", ") || "–"}</td>
                </tr>
              ))}
            </tbody>
          </Tabelle>
        )}
      </Karte>

      {schreiben && (
        <Karte titel={ti.neu}>
          <Formular aktion={investorAnlegen} absenden={ti.neu}>
            <Felder>
              <Feld name="name" label={ti.name} pflicht />
              <Auswahl name="art" label={ti.art} pflicht optionen={(["PERSON", "STIFTUNG", "UNTERNEHMEN"] as const).map((a) => ({ wert: a, text: ti.arten[a] }))} />
              <Feld name="email" label={ti.email} typ="email" />
              <Feld name="telefon" label={ti.telefon} />
              <Feld name="strasse" label={ti.strasse} />
              <Feld name="plz" label={ti.plz} />
              <Feld name="ort" label={ti.ort} />
              <Feld name="land" label={ti.land} />
              <Textfeld name="notiz" label={ti.notiz} />
            </Felder>
          </Formular>
        </Karte>
      )}
    </div>
  );
}
