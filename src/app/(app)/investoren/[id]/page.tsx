import Link from "next/link";
import { notFound } from "next/navigation";
import { Formular } from "@/components/formular";
import { Begriff, MitHerleitung } from "@/components/herleitung";
import { Aufzaehlung, Bearbeitbar } from "@/components/bearbeitbar";
import { bearbeitenFuer } from "@/lib/daten/bearbeiten";
import { Auswahl, Feld, Felder, Karte, Leer, Marke, Seitenkopf, Tabelle, Textfeld, rechts } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { ansichtStichtag, pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { isoDatum } from "@/lib/datum";
import { investorFilter } from "@/lib/daten/investoren";
import { erlaubt } from "@/lib/daten/portfolio";
import { formatierer } from "@/lib/format";
import { dezimal } from "@/lib/geld";
import { kontosummen } from "@/lib/kapitalkonto";
import {
  ansprechpartnerAnlegen,
  ansprechpartnerLoeschen,
  ansprechpartnerUmschalten,
  investorLoeschen,
  investorSpeichern,
  kontaktAnlegen,
  kontaktErledigen,
  kontaktLoeschen,
  kontoLoesen,
  kontoZuordnen,
} from "../aktionen";

const KONTAKT_ARTEN = ["GESPRAECH", "TELEFON", "EMAIL", "TERMIN", "SONSTIGES"] as const;

export default async function InvestorDetail({ params }: PageProps<"/investoren/[id]">) {
  const { id } = await params;
  const kontext = await pruefeZugriff("investoren");
  const t = texte(kontext.mandant.sprache);
  const ti = t.investoren;
  const f = formatierer(kontext.mandant);
  const sicht = await sichtbarkeit(kontext);
  const stichtag = ansichtStichtag(kontext);
  const i = await kontext.db.investor.findFirst({
    where: { id, ...investorFilter(sicht.gesellschaftIds) },
    include: {
      beteiligungen: {
        where: { gesellschaftId: erlaubt(sicht.gesellschaftIds) },
        orderBy: { gesellschaft: { name: "asc" } },
        include: { gesellschaft: { select: { id: true, name: true } }, bewegungen: { select: { art: true, datum: true, betrag: true } } },
      },
      ansprechpartner: { orderBy: [{ hauptkontakt: "desc" }, { name: "asc" }] },
      kontakte: { orderBy: [{ datum: "desc" }, { erstelltAm: "desc" }] },
    },
  });
  if (!i) notFound();
  const schreiben = darf(kontext.rechte, "investoren", "schreiben");
  const freieKonten = schreiben
    ? await kontext.db.gesellschafter.findMany({ where: { investorId: null, gesellschaftId: erlaubt(sicht.gesellschaftIds) }, orderBy: [{ gesellschaft: { name: "asc" } }, { name: "asc" }], select: { id: true, name: true, gesellschaft: { select: { name: true } } } })
    : [];
  const zeilen = i.beteiligungen.map((b) => ({ b, s: kontosummen(b.bewegungen.map((x) => ({ art: x.art, datum: x.datum ? isoDatum(x.datum) : null, betrag: dezimal(x.betrag) })), stichtag) }));
  const summe = zeilen.reduce(
    (x, { s }) => ({ einlagen: x.einlagen.plus(s.einlagen), rueckzahlungen: x.rueckzahlungen.plus(s.rueckzahlungen), ausschuettungen: x.ausschuettungen.plus(s.ausschuettungen), netto: x.netto.plus(s.nettoEinlagen) }),
    { einlagen: dezimal(0), rueckzahlungen: dezimal(0), ausschuettungen: dezimal(0), netto: dezimal(0) },
  );
  const bi = await bearbeitenFuer(kontext, "Investor", [i.id]);
  const feld = (name: "name" | "strasse" | "plz" | "ort" | "email" | "telefon", wert: string | null) =>
    wert ? <Bearbeitbar tabelle="Investor" id={i.id} feld={name} wert={wert} darf={bi.darf} quellen={bi.quellen} t={t} f={f} /> : null;
  const plzOrt = i.plz || i.ort ? <Aufzaehlung teile={[feld("plz", i.plz), feld("ort", i.ort)]} trenner=" " /> : null;
  const anschrift = i.strasse || plzOrt || i.land ? <Aufzaehlung teile={[feld("strasse", i.strasse), plzOrt, i.land]} trenner=", " /> : null;

  return (
    <div className="max-w-6xl space-y-6">
      <Seitenkopf
        titel={feld("name", i.name)}
        beschreibung={<Aufzaehlung teile={[ti.arten[i.art], anschrift, feld("email", i.email), feld("telefon", i.telefon)]} trenner=" · " />}
        zurueck={{ href: "/investoren", text: ti.zurueck }} />

      <Karte titel={ti.beteiligungen}>
        <p className="mb-3 text-xs text-slate-500">{ti.beteiligungenHinweis}</p>
        {zeilen.length === 0 ? (
          <Leer>{ti.keineBeteiligungen}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{ti.bSpalten.gesellschaft}</th>
                <th>{ti.bSpalten.konto}</th>
                <th className={rechts}>{ti.bSpalten.anteil}</th>
                <th className={rechts}>{ti.bSpalten.einlagen}</th>
                <th className={rechts}>{ti.bSpalten.rueckzahlungen}</th>
                <th className={rechts}>{ti.bSpalten.ausschuettungen}</th>
                <th className={rechts}>
                  <Begriff k="NettoEinlagen" t={t}>{ti.bSpalten.netto}</Begriff>
                </th>
                <th>{ti.bSpalten.portal}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {zeilen.map(({ b, s }) => (
                <tr key={b.id} data-beteiligung={b.gesellschaft.name}>
                  <td>
                    <Link href={`/gesellschaften/${b.gesellschaft.id}`} className="hover:underline">
                      {b.gesellschaft.name}
                    </Link>
                  </td>
                  <td className="text-sm">{b.name}</td>
                  <td className={rechts}>{b.beteiligungProzent ? f.prozent(dezimal(b.beteiligungProzent), 2) : t.allgemein.unbekannt}</td>
                  <td className={rechts}>{f.betragGanz(s.einlagen)}</td>
                  <td className={rechts}>{f.betragGanz(s.rueckzahlungen)}</td>
                  <td className={rechts}>{f.betragGanz(s.ausschuettungen)}</td>
                  <td className={`${rechts} font-medium`}>
                    <MitHerleitung ausrichtung="rechts" wert={f.betragGanz(s.nettoEinlagen)} herleitung={{ berechnung: t.glossar.NettoEinlagen.lang, stichtag: f.datum(stichtag) }} t={t} />
                  </td>
                  <td>{b.mitgliedschaftId ? <Marke ton="gut">{ti.portalJa}</Marke> : <span className="text-xs text-slate-500">{ti.portalNein}</span>}</td>
                  <td className="text-right">{schreiben && <Formular aktion={kontoLoesen.bind(null, i.id, b.id)} absenden={ti.loesen} inline />}</td>
                </tr>
              ))}
              {zeilen.length > 1 && (
                <tr className="font-semibold">
                  <td colSpan={3}>{ti.summe}</td>
                  <td className={rechts}>{f.betragGanz(summe.einlagen)}</td>
                  <td className={rechts}>{f.betragGanz(summe.rueckzahlungen)}</td>
                  <td className={rechts}>{f.betragGanz(summe.ausschuettungen)}</td>
                  <td className={rechts}>{f.betragGanz(summe.netto)}</td>
                  <td colSpan={2} />
                </tr>
              )}
            </tbody>
          </Tabelle>
        )}
        {schreiben && freieKonten.length > 0 && (
          <div className="mt-4 border-t border-slate-100 pt-4">
            <p className="mb-2 text-xs text-slate-500">{ti.zuordnenHinweis}</p>
            <Formular aktion={kontoZuordnen.bind(null, i.id)} absenden={ti.zuordnenKnopf} className="flex flex-wrap items-end gap-3">
              <div className="w-96 max-w-full">
                <Auswahl name="gesellschafterId" label={ti.zuordnen} pflicht optionen={freieKonten.map((k) => ({ wert: k.id, text: `${k.gesellschaft.name} · ${k.name}` }))} />
              </div>
            </Formular>
          </div>
        )}
      </Karte>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Karte titel={ti.ansprechpartner}>
          <p className="mb-3 text-xs text-slate-500">{ti.berichtsempfaengerHinweis}</p>
          {i.ansprechpartner.length === 0 ? (
            <Leer>{ti.keineAnsprechpartner}</Leer>
          ) : (
            <ul className="divide-y divide-slate-100">
              {i.ansprechpartner.map((a) => (
                <li key={a.id} className="py-2 text-sm" data-ansprechpartner={a.name}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{a.name}</span>
                    {a.funktion && <span className="text-slate-500">{a.funktion}</span>}
                    {a.hauptkontakt && <Marke ton="gut">{ti.hauptkontakt}</Marke>}
                    {a.berichtsempfaenger && <Marke>{ti.berichtsempfaenger}</Marke>}
                  </div>
                  <div className="text-xs text-slate-500">{[a.email, a.telefon].filter(Boolean).join(" · ")}</div>
                  {a.notiz && <div className="text-xs text-slate-500">{a.notiz}</div>}
                  {schreiben && (
                    <div className="mt-1 flex flex-wrap gap-3 text-xs">
                      <Formular aktion={ansprechpartnerUmschalten.bind(null, i.id, a.id, "hauptkontakt")} absenden={`${ti.hauptkontakt} ${a.hauptkontakt ? "✓" : "–"}`} inline />
                      <Formular aktion={ansprechpartnerUmschalten.bind(null, i.id, a.id, "berichtsempfaenger")} absenden={`${ti.berichtsempfaenger} ${a.berichtsempfaenger ? "✓" : "–"}`} inline />
                      <Formular aktion={ansprechpartnerLoeschen.bind(null, i.id, a.id)} absenden={t.allgemein.loeschen} bestaetigen={ti.apLoeschenFrage} inline />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          {schreiben && (
            <div className="mt-4 border-t border-slate-100 pt-4">
              <h3 className="mb-2 text-sm font-semibold">{ti.apNeu}</h3>
              <Formular aktion={ansprechpartnerAnlegen.bind(null, i.id)} absenden={ti.apNeu} zuruecksetzen>
                <Felder>
                  <Feld name="name" label={ti.name} pflicht />
                  <Feld name="funktion" label={ti.funktion} />
                  <Feld name="email" label={ti.email} typ="email" />
                  <Feld name="telefon" label={ti.telefon} />
                </Felder>
                <div className="flex flex-wrap gap-4 text-sm">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" name="hauptkontakt" value="1" className="h-4 w-4" />
                    {ti.hauptkontakt}
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" name="berichtsempfaenger" value="1" className="h-4 w-4" />
                    {ti.berichtsempfaenger}
                  </label>
                </div>
              </Formular>
            </div>
          )}
        </Karte>

        <Karte titel={ti.kontakte}>
          {i.kontakte.length === 0 ? (
            <Leer>{ti.keineKontakte}</Leer>
          ) : (
            <ul className="divide-y divide-slate-100">
              {i.kontakte.map((k) => {
                const wv = k.wiedervorlageAm ? isoDatum(k.wiedervorlageAm) : null;
                return (
                  <li key={k.id} className="py-2 text-sm" data-kontakt={k.betreff}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-slate-500">{f.datum(isoDatum(k.datum))}</span>
                      <Marke>{ti.kontaktArten[k.art]}</Marke>
                      <span className="font-medium">{k.betreff}</span>
                    </div>
                    {k.text && <div className="whitespace-pre-line text-slate-700">{k.text}</div>}
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                      {k.benutzerName && <span>{fuelle(ti.von, { name: k.benutzerName })}</span>}
                      {wv && (
                        <Marke ton={k.erledigtAm ? "gut" : wv <= stichtag ? "warnung" : "neutral"}>
                          {ti.wiedervorlage} {f.datum(wv)}
                          {k.erledigtAm ? ` · ${ti.erledigt}` : wv <= stichtag ? ` · ${ti.faellig}` : ""}
                        </Marke>
                      )}
                      {schreiben && wv && !k.erledigtAm && <Formular aktion={kontaktErledigen.bind(null, i.id, k.id)} absenden={ti.erledigen} inline />}
                      {schreiben && <Formular aktion={kontaktLoeschen.bind(null, i.id, k.id)} absenden={t.allgemein.loeschen} bestaetigen={ti.kontaktLoeschenFrage} inline />}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {schreiben && (
            <div className="mt-4 border-t border-slate-100 pt-4">
              <h3 className="mb-2 text-sm font-semibold">{ti.kontaktNeu}</h3>
              <Formular aktion={kontaktAnlegen.bind(null, i.id)} absenden={ti.kontaktNeu} zuruecksetzen>
                <Felder>
                  <Feld name="datum" label={ti.datum} typ="date" pflicht wert={stichtag} />
                  <Auswahl name="art" label={ti.kontaktArt} pflicht optionen={KONTAKT_ARTEN.map((a) => ({ wert: a, text: ti.kontaktArten[a] }))} />
                  <Feld name="betreff" label={ti.betreff} pflicht breit />
                  <Textfeld name="text" label={ti.text} />
                  <Feld name="wiedervorlageAm" label={ti.wiedervorlage} typ="date" />
                </Felder>
              </Formular>
            </div>
          )}
        </Karte>
      </div>

      {schreiben && (
        <Karte titel={ti.stammdaten}>
          <Formular aktion={investorSpeichern.bind(null, i.id)} absenden={t.allgemein.speichern}>
            <Felder>
              <Feld name="name" label={ti.name} pflicht wert={i.name} />
              <Auswahl name="art" label={ti.art} pflicht wert={i.art} optionen={(["PERSON", "STIFTUNG", "UNTERNEHMEN"] as const).map((a) => ({ wert: a, text: ti.arten[a] }))} />
              <Feld name="email" label={ti.email} typ="email" wert={i.email} />
              <Feld name="telefon" label={ti.telefon} wert={i.telefon} />
              <Feld name="strasse" label={ti.strasse} wert={i.strasse} />
              <Feld name="plz" label={ti.plz} wert={i.plz} />
              <Feld name="ort" label={ti.ort} wert={i.ort} />
              <Feld name="land" label={ti.land} wert={i.land} />
              <Textfeld name="notiz" label={ti.notiz} wert={i.notiz} />
            </Felder>
          </Formular>
          <div className="mt-4 border-t border-slate-100 pt-4">
            <Formular aktion={investorLoeschen.bind(null, i.id)} absenden={ti.loeschen} bestaetigen={ti.loeschenFrage} art="gefahr" inline />
          </div>
        </Karte>
      )}
    </div>
  );
}
