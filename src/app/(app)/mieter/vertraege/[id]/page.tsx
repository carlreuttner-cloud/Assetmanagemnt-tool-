import Link from "next/link";
import { Bearbeitbar } from "@/components/bearbeitbar";
import { bearbeitenRechte, ladeWertquellen } from "@/lib/daten/bearbeiten";
import { notFound } from "next/navigation";
import { Formular } from "@/components/formular";
import { Angaben, Feld, Felder, Kachel, Kacheln, Karte, KnopfLink, Leer, Marke, Seitenkopf } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { ansichtStichtag, pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { isoDatum } from "@/lib/datum";
import { erlaubt } from "@/lib/daten/portfolio";
import { dezimal } from "@/lib/geld";
import { formatierer } from "@/lib/format";
import { mietStatus, monateSeitErhoehung } from "@/lib/mietverhaeltnis";
import { IndexRegelFormular, IndexStatus, NeueMiete } from "@/components/indexmiete";
import { indexRegelAus, ladeIndexwerte } from "@/lib/daten/indexmieten";
import { indexAnpassung } from "@/lib/indexmiete";
import { VertragsangabenKarte } from "@/components/vertragsangaben";
import { darfAuslesen, ladeVertragsangaben } from "@/lib/daten/vertragsauslese";
import { mieterhoehungErfassen, mietverhaeltnisBeenden } from "../../aktionen";
import { datumFormat } from "@/lib/intl";
import { EntwicklungMarke, RueckstandVerlauf, entwicklungTooltip } from "@/components/rueckstand";
import { entwicklungText, ladeEntwicklungen, vergleichGrundText } from "@/lib/daten/rueckstaende";
import { LetzteMietaenderung, MietaenderungenTabelle, MinderungMarke } from "@/components/mietaenderungen";
import { ladeMietaenderungen, punkteFuer } from "@/lib/daten/mietaenderungen";
import { ladeMiethistorie } from "@/lib/daten/miethistorie";
import { laufendeMinderung, ungeklaerteRueckgaenge, wirksameLetzteErhoehung } from "@/lib/mietaenderung";

/** Felder, die im Änderungsverlauf angezeigt werden, und wie. */
const VERLAUF_FELDER = ["sollMiete", "istMiete", "beginn", "ende", "letzteMieterhoehung", "rueckstand", "rueckstandStichtag", "kaution"] as const;

export default async function MietverhaeltnisSeite({ params }: PageProps<"/mieter/vertraege/[id]">) {
  const { id } = await params;
  const kontext = await pruefeZugriff("mieter");
  const t = texte(kontext.mandant.sprache);
  const f = formatierer(kontext.mandant);
  const tm = t.mieter;
  const stichtag = ansichtStichtag(kontext);
  const sicht = await sichtbarkeit(kontext);

  const mv = await kontext.db.mietverhaeltnis.findFirst({
    where: { id, einheit: { hausId: erlaubt(sicht.hausIds) } },
    include: {
      mieter: true,
      einheit: { include: { haus: { select: { id: true, bezeichnung: true } } } },
    },
  });
  if (!mv) notFound();
  const verlauf = await kontext.db.aenderungsprotokoll.findMany({
    where: { tabelle: "Mietverhaeltnis", datensatzId: id },
    orderBy: { zeitpunkt: "desc" },
    include: { benutzer: { select: { name: true } } },
    take: 50,
  });
  const indexRegel = indexRegelAus(mv, mv.einheit.art);
  const indexErgebnis = mv.indexmiete ? indexAnpassung(indexRegel, await ladeIndexwerte(kontext), stichtag) : null;
  const vertragsangaben = await ladeVertragsangaben(kontext, { art: "MIETVERTRAG", id });
  const mailDetails = kontext.rechte.hausverwaltungsdetails && darf(kontext.rechte, "mieter", "schreiben");
  const mails = mailDetails
    ? await kontext.db.mailversand.findMany({ where: { mietverhaeltnisIds: { has: id } }, orderBy: { erstelltAm: "desc" }, take: 20, select: { id: true, betreff: true, status: true, erstelltAm: true, gesendetAm: true, hausverwaltung: { select: { name: true } } } })
    : [];

  const beginn = isoDatum(mv.beginn);
  const ende = isoDatum(mv.ende);
  const status = mietStatus({ beginn, ende }, stichtag);
  const soll = dezimal(mv.sollMiete);
  const ist = dezimal(mv.istMiete);
  const rueckstand = dezimal(mv.rueckstand);
  const schreiben = darf(kontext.rechte, "mieter", "schreiben");
  const darfHaeuser = darf(kontext.rechte, "haeuser");
  const tk = t.kennzahlen;
  // Bearbeiten-Modus (Grundregel 3)
  const rb = bearbeitenRechte(kontext);
  const qMv = await ladeWertquellen(kontext, "Mietverhaeltnis", [id]);
  // Entwicklung des Rückstands zum Vormonat laut Mieterlisten (nur heute, wie der angezeigte Rückstand)
  const entw = kontext.standZum
    ? null
    : ((await ladeEntwicklungen(kontext, [{ id, einheitId: mv.einheitId, beginn: beginn!, istMiete: ist, sollMiete: soll, rueckstand, rueckstandStichtag: isoDatum(mv.rueckstandStichtag) }])).get(id) ?? null);
  const entwGrund = entw && entw.vergleich.betrag === null ? vergleichGrundText(entw, beginn!, t, f) : "";
  const mb = { tabelle: "Mietverhaeltnis" as const, id, darf: rb.mieter, quellen: qMv, t, f };
  // Mietänderungen laut Mieterlisten (Art, befristete Minderungen) und Frist ohne Minderungen
  const tma = t.mietaenderungen;
  const historie = await ladeMiethistorie(kontext, [mv.einheitId]);
  const mvBasis = { id, einheitId: mv.einheitId, beginn: beginn!, ende, indexmiete: mv.indexmiete };
  const aenderungen = (await ladeMietaenderungen(kontext, [mvBasis], historie)).get(id) ?? [];
  const hatListen = punkteFuer(historie.get(mv.einheitId), mvBasis).punkte.length > 0;
  const minderung = laufendeMinderung(aenderungen, stichtag);
  const pruefen = ungeklaerteRueckgaenge(aenderungen);
  const wirksam = wirksameLetzteErhoehung(isoDatum(mv.letzteMieterhoehung), beginn!, aenderungen);

  const feldName: Record<(typeof VERLAUF_FELDER)[number], string> = {
    sollMiete: tm.sollMiete,
    istMiete: tm.istMiete,
    beginn: tm.beginn,
    ende: tm.ende,
    letzteMieterhoehung: tm.letzteMieterhoehung,
    rueckstand: tm.rueckstand,
    rueckstandStichtag: tm.rueckstandStichtag,
    kaution: tm.kaution,
  };
  const wertText = (feld: string, wert: unknown) => {
    if (wert === null || wert === undefined) return "–";
    if (typeof wert === "string" && /^\d{4}-\d{2}-\d{2}T/.test(wert)) return f.datum(wert.slice(0, 10));
    if (["sollMiete", "istMiete", "rueckstand", "kaution"].includes(feld)) return f.betrag(String(wert));
    return String(wert);
  };

  return (
    <div className="space-y-6">
      <Seitenkopf
        titel={
          <>
            {mv.mieter.name} <Marke ton={status === "aktiv" ? "gut" : "neutral"}>{tm.statusArten[status]}</Marke>
          </>
        }
        beschreibung={
          <>
            {darfHaeuser ? (
              <Link href={`/haeuser/${mv.einheit.haus.id}`} className="hover:underline">
                {mv.einheit.haus.bezeichnung}
              </Link>
            ) : (
              mv.einheit.haus.bezeichnung
            )}
            {` · ${mv.einheit.bezeichnung} (${t.einheitArten[mv.einheit.art]}, ${f.flaeche(mv.einheit.flaeche)})`}
          </>
        }
        zurueck={{ href: "/mieter", text: tm.titel }}
        aktionen={
          <>
            <KnopfLink href={`/mieter/personen/${mv.mieter.id}`}>{tm.mieter}</KnopfLink>
            {schreiben && <KnopfLink href={`/mieter/vertraege/${id}/bearbeiten`}>{t.allgemein.bearbeiten}</KnopfLink>}
          </>
        }
      />

      <Kacheln>
        <Kachel
          titel={tk.sollMieteMonat}
          wert={<Bearbeitbar {...mb} feld="sollMiete" wert={soll} />}
          unter={
            <>
              {`${tk.sollMieteJahr}: ${f.jahresmiete(soll)}`}
              {minderung && (
                <div className="mt-1">
                  <MinderungMarke m={minderung} t={t} f={f} mitMiete />
                </div>
              )}
            </>
          }
          ton={minderung ? "warnung" : undefined}
        />
        <Kachel
          titel={tk.istMieteMonat}
          wert={<Bearbeitbar {...mb} feld="istMiete" wert={ist} />}
          unter={`${tk.istMieteJahr}: ${f.jahresmiete(ist)} · ${tm.differenz}: ${f.betrag(ist.minus(soll))}`}
          ton={ist.lessThan(soll) ? "warnung" : undefined}
        />
        <Kachel
          titel={tm.rueckstand}
          wert={f.betrag(rueckstand)}
          unter={
            <>
              {mv.rueckstandStichtag ? `${tm.rueckstandStichtag} ${f.datum(mv.rueckstandStichtag)}` : null}
              {entw && entw.entwicklung !== "keiner" && (
                <div className="mt-1 space-y-1" data-rueckstand-entwicklung>
                  <div className="flex items-center gap-2">
                    <EntwicklungMarke entwicklung={entw.entwicklung} titel={entwicklungTooltip(entw, entwGrund, t, f)} t={t} />
                    <RueckstandVerlauf verlauf={entw.verlauf} entwicklung={entw.entwicklung} t={t} f={f} />
                  </div>
                  <div>{entwicklungText(entw, beginn!, t, f)}</div>
                  <Link href={`/rueckstaende?q=${encodeURIComponent(mv.mieter.name)}`} className="text-teal-700 hover:underline">
                    {tm.zurRueckstandsliste}
                  </Link>
                </div>
              )}
            </>
          }
          ton={rueckstand.greaterThan(0) ? "schlecht" : undefined}
        />
        <Kachel
          titel={tm.monateSeitErhoehung}
          wert={monateSeitErhoehung({ beginn, letzteMieterhoehung: wirksam.datum }, stichtag)}
          unter={
            <>
              {`${tm.letzteMieterhoehung}: ${f.datum(wirksam.datum)}`}
              {wirksam.ignoriert && <div className="mt-1 text-amber-800">{fuelle(tma.fristIgnoriert, { datum: f.datum(wirksam.ignoriert) })}</div>}
              {wirksam.herkunft === "mieterliste" && <div className="mt-1">{fuelle(tma.fristMieterliste, { datum: f.datum(wirksam.datum) })}</div>}
            </>
          }
        />
      </Kacheln>

      <div className="rounded-xl border border-slate-200 bg-white px-5 py-3" data-letzte-mietaenderung-box>
        <LetzteMietaenderung liste={aenderungen} stichtag={stichtag} beginn={beginn!} hatListen={hatListen} t={t} f={f} />
        {pruefen.length > 0 && (
          <p className="mt-1 text-sm">
            <a href="#mietaenderungen" className="hover:underline">
              <Marke ton="schlecht">{tma.pruefen}</Marke>
            </a>{" "}
            <span className="text-xs text-slate-600">{tma.pruefenHinweis}</span>
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Karte titel={tm.vertragsdaten}>
          <Angaben
            eintraege={[
              [tm.beginn, <Bearbeitbar key="b" {...mb} feld="beginn" wert={mv.beginn} />],
              [tm.ende, <Bearbeitbar key="e" {...mb} feld="ende" wert={mv.ende} />],
              [tm.optionEnde, <Bearbeitbar key="oe" {...mb} feld="optionEnde" wert={mv.optionEnde} />],
              [tm.sollMiete, <Bearbeitbar key="s" {...mb} feld="sollMiete" wert={soll} anzeige={`${f.betrag(soll)} (${t.allgemein.jahr} ${f.jahresmiete(soll)})`} />],
              [tm.istMiete, <Bearbeitbar key="i" {...mb} feld="istMiete" wert={ist} anzeige={`${f.betrag(ist)} (${t.allgemein.jahr} ${f.jahresmiete(ist)})`} />],
              [tm.letzteMieterhoehung, f.datum(mv.letzteMieterhoehung)],
              [tm.rueckstand, f.betrag(rueckstand)],
              [tm.kaution, <Bearbeitbar key="k" {...mb} feld="kaution" wert={mv.kaution} />],
              [t.allgemein.notiz, mv.notiz],
            ]}
          />
        </Karte>

        {schreiben && status !== "beendet" && (
          <div className="space-y-6">
            <Karte titel={tm.mieterhoehung}>
              <div className="mb-3">
                <LetzteMietaenderung liste={aenderungen} stichtag={stichtag} beginn={beginn!} hatListen={hatListen} t={t} f={f} />
                {minderung && (
                  <div className="mt-1 text-sm">
                    <MinderungMarke m={minderung} t={t} f={f} /> <span className="text-xs text-slate-600">{fuelle(tma.vertraglich, { miete: f.betrag(minderung.vertraglicheMiete) })}</span>
                  </div>
                )}
              </div>
              <p className="mb-3 text-xs text-slate-500">{tm.mieterhoehungHinweis}</p>
              <Formular aktion={mieterhoehungErfassen.bind(null, id)} absenden={t.allgemein.speichern}>
                <Felder>
                  <Feld name="datum" label={tm.wirksamAb} typ="date" wert={stichtag} pflicht />
                  <Feld name="sollMiete" label={tm.neueSollMiete} wert={f.eingabe(minderung ? minderung.vertraglicheMiete : soll, 2)} inputMode="decimal" pflicht />
                  <Feld name="istMiete" label={tm.neueIstMiete} inputMode="decimal" />
                </Felder>
              </Formular>
            </Karte>
            <Karte titel={tm.beenden}>
              <p className="mb-3 text-xs text-slate-500">{tm.beendenHinweis}</p>
              <Formular aktion={mietverhaeltnisBeenden.bind(null, id)} absenden={tm.beenden} art="gefahr" bestaetigen={tm.beendenHinweis}>
                <Felder>
                  <Feld name="ende" label={tm.ende} typ="date" wert={ende ?? stichtag} pflicht />
                </Felder>
              </Formular>
            </Karte>
          </div>
        )}
      </div>

      <Karte titel={<span id="mietaenderungen">{tma.titel}</span>}>
        <p className="mb-1 text-xs text-slate-500">{tma.beschreibung}</p>
        <p className="mb-3 text-xs font-medium text-amber-800">{tma.rechtlich}</p>
        <MietaenderungenTabelle id={id} liste={aenderungen} hatListen={hatListen} schreiben={schreiben && !kontext.standZum} t={t} f={f} />
      </Karte>

      <Karte titel={<span id="indexmiete">{t.indexmieten.regel}</span>}>
        {indexErgebnis && (
          <div className="mb-4 flex flex-wrap items-center gap-3 text-sm" data-index-ergebnis>
            <IndexStatus e={indexErgebnis} t={t} />
            <span>
              {t.indexmieten.tabelle.neueMiete}: <NeueMiete e={indexErgebnis} regel={indexRegel} t={t} f={f} />
            </span>
            {indexErgebnis.art === "berechnet" && (
              <span className="text-slate-600">
                {t.indexmieten.tabelle.neueJahresmiete}: {f.jahresmiete(indexErgebnis.neueMiete)} · {t.indexmieten.tabelle.wirksam} {f.datum(indexErgebnis.wirksamAb)}
              </span>
            )}
          </div>
        )}
        <p className="mb-3 text-xs text-slate-500">{t.indexmieten.regelHinweis}</p>
        {schreiben ? (
          <IndexRegelFormular id={id} mv={mv} t={t} f={f} />
        ) : (
          <p className="text-sm">{mv.indexmiete ? t.indexmieten.istIndexmiete : "–"}</p>
        )}
      </Karte>
      <VertragsangabenKarte art="MIETVERTRAG" zielId={id} daten={vertragsangaben} auslesen={darfAuslesen(kontext, "MIETVERTRAG")} t={t} f={f} />

      {mailDetails && (
        <Karte titel={t.mailversand.verlaufMieter}>
          <div className="mb-3 flex flex-wrap gap-3 text-sm">
            <Link href={`/mailversand/neu?anlass=MIETERHOEHUNG&mv=${id}`} className="text-teal-700 hover:underline">
              ✉ {t.mailversand.anlaesse.MIETERHOEHUNG}
            </Link>
            {rueckstand.greaterThan(0) && (
              <Link href={`/mailversand/neu?anlass=RUECKSTAND&mv=${id}`} className="text-teal-700 hover:underline">
                ✉ {t.mailversand.anlaesse.RUECKSTAND}
              </Link>
            )}
          </div>
          {mails.length === 0 ? (
            <Leer>{t.mailversand.keine}</Leer>
          ) : (
            <ul className="space-y-2 text-sm" data-mailverlauf>
              {mails.map((m) => (
                <li key={m.id} className="border-l-2 border-slate-200 pl-3">
                  <Link href={`/mailversand/${m.id}`} className="font-medium hover:underline">
                    {m.betreff}
                  </Link>
                  <div className="text-xs text-slate-500">
                    {f.datum(isoDatum(m.gesendetAm ?? m.erstelltAm))} · {t.mailversand.stati[m.status]} · {m.hausverwaltung?.name ?? t.mailversand.ohneHv}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Karte>
      )}

      <Karte titel={tm.verlauf}>
        {verlauf.length === 0 ? (
          <Leer>{tm.keinVerlauf}</Leer>
        ) : (
          <ul className="space-y-3 text-sm">
            {verlauf.map((v) => {
              const alt = (v.alteWerte ?? {}) as Record<string, unknown>;
              const neu = (v.neueWerte ?? {}) as Record<string, unknown>;
              const geaendert = VERLAUF_FELDER.filter((feld) => v.aktion === "GEAENDERT" && JSON.stringify(alt[feld]) !== JSON.stringify(neu[feld]));
              return (
                <li key={v.id} className="border-l-2 border-slate-200 pl-3">
                  <div className="text-xs text-slate-500">
                    {datumFormat(f.sprache, { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Berlin" }).format(v.zeitpunkt)}
                    {" · "}
                    {v.benutzer?.name ?? "System"} · {tm.aenderungen[v.aktion]}
                  </div>
                  {geaendert.length > 0 && (
                    <ul className="mt-1">
                      {geaendert.map((feld) => (
                        <li key={feld}>
                          {feldName[feld]}: <span className="text-slate-500 line-through">{wertText(feld, alt[feld])}</span> → {wertText(feld, neu[feld])}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Karte>
    </div>
  );
}
