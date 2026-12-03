import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Bearbeitbar } from "@/components/bearbeitbar";
import { Formular } from "@/components/formular";
import { Begriff, Glossar } from "@/components/herleitung";
import { Angaben, Auswahl, Feld, Felder, Karte, KnopfLink, Leer, Marke, Seitenkopf, Tabelle } from "@/components/ui";
import { VertragsangabenKarte } from "@/components/vertragsangaben";
import { AblaufZelle, KuendigungZelle, PraemieZelle, StatusMarken, SummeZelle } from "@/components/versicherung";
import { fuelle, texte } from "@/i18n";
import { pruefeSichtbar } from "@/lib/auth/datensatz";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { isoDatum } from "@/lib/datum";
import { bearbeitenRechte, ladeWertquellen } from "@/lib/daten/bearbeiten";
import { ladeVersicherungen } from "@/lib/daten/versicherungen";
import { darfAuslesen, ladeVertragsangaben } from "@/lib/daten/vertragsauslese";
import { formatierer } from "@/lib/format";
import { VERSICHERUNG_DOKUMENTARTEN } from "@/lib/versicherung-dokumente";
import { RISIKEN } from "@/lib/versicherung";
import { dokumentVerknuepfen, kreditBezugSpeichern, versicherungLoeschen } from "../aktionen";
import { formularOptionen } from "../optionen";
import { VersicherungFormular } from "../versicherung-formular";

export default async function VersicherungSeite({ params, searchParams }: PageProps<"/versicherungen/[id]">) {
  const kontext = await pruefeZugriff("haeuser");
  const { id } = await params;
  const sp = await searchParams;
  await pruefeSichtbar(kontext, "versicherung", id);
  const t = texte(kontext.mandant.sprache);
  const tv = t.versicherungen;
  const f = formatierer(kontext.mandant);
  const db = kontext.db;
  const roh = await db.versicherung.findFirst({ where: { id } });
  if (!roh) notFound();
  const daten = await ladeVersicherungen(kontext);
  const p = daten.policen.find((x) => x.id === id);
  if (!p) notFound();
  const schreiben = darf(kontext.rechte, "haeuser", "schreiben");
  const bearbeiten = schreiben && sp.bearbeiten === "1";
  const recht = bearbeitenRechte(kontext).haeuser;
  const quellen = await ladeWertquellen(kontext, "Versicherung", [id]);

  // Kredite, deren Bank Sicherungsgläubiger sein kann: Kredite des Hauses bzw. der Gesellschaft.
  const kredite = await db.kredit.findMany({
    where: p.hausId ? { haeuser: { some: { hausId: p.hausId } } } : { gesellschaftId: p.gesellschaftId },
    orderBy: { bezeichnung: "asc" },
    select: { id: true, bezeichnung: true, bank: true, kreditart: true },
  });
  const bezug = new Map(p.kredite.map((k) => [k.kreditId, k]));
  const [dokumente, kandidaten] = await Promise.all([
    db.dokument.findMany({ where: { versicherungId: id }, orderBy: { dokumentDatum: "desc" }, select: { id: true, titel: true, kategorie: true, dokumentDatum: true } }),
    schreiben
      ? db.dokument.findMany({
          where: { versicherungId: null, ...(p.hausId ? { hausId: p.hausId } : { gesellschaftId: p.gesellschaftId }) },
          orderBy: [{ dokumentDatum: "desc" }, { titel: "asc" }],
          take: 200,
          select: { id: true, titel: true },
        })
      : Promise.resolve([]),
  ]);
  const opt = bearbeiten ? await formularOptionen(kontext) : null;
  const jaNein = (w: boolean | null) => (w === null ? <span className="text-slate-400">{t.allgemein.unbekannt}</span> : w ? t.allgemein.ja : t.allgemein.nein);
  const titel = `${tv.arten[p.art]}${p.bezeichnung ? ` · ${p.bezeichnung}` : ""}`;

  return (
    <div className="max-w-5xl space-y-6">
      <Seitenkopf
        titel={titel}
        beschreibung={
          <>
            {p.haus ? <Link href={`/haeuser/${p.haus.id}`} className="hover:underline">{p.haus.bezeichnung}</Link> : tv.gesellschaftspolice} ·{" "}
            <Link href={`/gesellschaften/${p.gesellschaft.id}`} className="hover:underline">{p.gesellschaft.name}</Link>
          </>
        }
        zurueck={{ href: "/versicherungen", text: tv.zurueck }}
        aktionen={schreiben && !bearbeiten ? <KnopfLink href={`/versicherungen/${id}?bearbeiten=1`}>{t.allgemein.bearbeiten}</KnopfLink> : undefined}
      />

      <Karte titel={tv.abschnitte.status}>
        <StatusMarken p={p} t={t} f={f} />
        {p.nachfolger && (
          <p className="mt-2 text-sm text-slate-600">
            {tv.nachfolgerText} <Link href={`/versicherungen/${p.nachfolger.id}`} className="font-medium hover:underline">{p.nachfolger.versicherer}</Link>
          </p>
        )}
      </Karte>

      {bearbeiten && opt ? (
        <Karte titel={t.allgemein.bearbeiten}>
          <VersicherungFormular
            start={{
              ...roh,
              art: roh.art,
              zahlweise: roh.zahlweise,
            }}
            t={t}
            f={f}
            {...opt}
          />
          <div className="mt-4 flex flex-wrap gap-3 border-t border-slate-100 pt-4">
            <KnopfLink href={`/versicherungen/${id}`}>{t.allgemein.abbrechen}</KnopfLink>
            <Formular aktion={versicherungLoeschen.bind(null, id)} absenden={t.allgemein.loeschen} art="gefahr" bestaetigen={tv.loeschenFrage} inline />
          </div>
        </Karte>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <Karte titel={tv.abschnitte.police}>
            <Angaben
              eintraege={[
                [tv.felder.versicherer, <Bearbeitbar key="v" tabelle="Versicherung" id={id} feld="versicherer" wert={p.versicherer} darf={recht} quellen={quellen} t={t} f={f} />],
                [tv.felder.makler, <Bearbeitbar key="m" tabelle="Versicherung" id={id} feld="makler" wert={p.makler} darf={recht} quellen={quellen} t={t} f={f} />],
                [tv.felder.policennummer, <Bearbeitbar key="n" tabelle="Versicherung" id={id} feld="policennummer" wert={p.policennummer} darf={recht} quellen={quellen} t={t} f={f} />],
                [tv.felder.versicherungsnehmer, <Bearbeitbar key="vn" tabelle="Versicherung" id={id} feld="versicherungsnehmer" wert={p.versicherungsnehmer} darf={recht} quellen={quellen} t={t} f={f} />],
                [tv.felder.quelle, p.quelle ?? <span className="text-slate-400">{tv.quelleUnbekannt}</span>],
                [tv.felder.stand, p.stand ? f.datum(p.stand) : <span className="text-slate-400">{t.allgemein.unbekannt}</span>],
                ...(p.notiz ? ([[tv.felder.notiz, p.notiz]] as Array<[string, string]>) : []),
              ]}
            />
          </Karte>
          <Karte titel={tv.abschnitte.laufzeit}>
            <Angaben
              eintraege={[
                [tv.felder.beginn, <Bearbeitbar key="b" tabelle="Versicherung" id={id} feld="beginn" wert={p.beginn} darf={recht} quellen={quellen} t={t} f={f} />],
                [tv.felder.ablauf, <Bearbeitbar key="a" tabelle="Versicherung" id={id} feld="ablauf" wert={p.ablauf} darf={recht} quellen={quellen} t={t} f={f} />],
                [tv.spalten.periodeEnde, <AblaufZelle key="pe" p={p} t={t} f={f} />],
                [tv.felder.kuendigungsfristMonate, p.kuendigungsfristMonate === null ? <span className="text-slate-400">{t.allgemein.unbekannt}</span> : fuelle(tv.monate, { anzahl: p.kuendigungsfristMonate })],
                [tv.felder.automatischeVerlaengerung, jaNein(p.automatischeVerlaengerung)],
                [<Begriff key="lk" k="LetzterKuendigungstermin" t={t}>{tv.spalten.kuendigung}</Begriff>, <KuendigungZelle key="k" p={p} t={t} f={f} />],
                ...(p.kuendigenZum ? ([[tv.felder.kuendigenZum, f.datum(p.kuendigenZum)]] as Array<[string, string]>) : []),
                ...(p.gekuendigtZum ? ([[tv.felder.gekuendigtZum, f.datum(p.gekuendigtZum)]] as Array<[string, string]>) : []),
              ]}
            />
          </Karte>
          <Karte titel={tv.abschnitte.summe}>
            <Angaben
              eintraege={[
                [tv.spalten.summe, <SummeZelle key="s" p={p} t={t} f={f} />],
                [tv.felder.versicherungssumme, <Bearbeitbar key="vs" tabelle="Versicherung" id={id} feld="versicherungssumme" wert={p.versicherungssumme?.toFixed() ?? null} darf={recht} quellen={quellen} t={t} f={f} />],
                [<Begriff key="w" k="Wert1914" t={t}>{tv.felder.wert1914}</Begriff>, <Bearbeitbar key="w14" tabelle="Versicherung" id={id} feld="wert1914" wert={p.wert1914?.toFixed() ?? null} darf={recht} quellen={quellen} t={t} f={f} />],
                [tv.felder.anpassungsfaktor, p.anpassungsfaktor ? f.zahl(p.anpassungsfaktor, 4) : <span className="text-slate-400">{t.allgemein.unbekannt}</span>],
                [tv.felder.selbstbehalt, <Bearbeitbar key="sb" tabelle="Versicherung" id={id} feld="selbstbehalt" wert={p.selbstbehalt?.toFixed() ?? null} darf={recht} quellen={quellen} t={t} f={f} />],
                [tv.felder.jahrespraemie, recht ? <Bearbeitbar key="jp" tabelle="Versicherung" id={id} feld="jahrespraemie" wert={p.jahrespraemie?.toFixed() ?? null} darf={recht} quellen={quellen} t={t} f={f} /> : <PraemieZelle key="jp" p={p} t={t} f={f} />],
                [tv.felder.zahlweise, p.zahlweise ? tv.zahlweisen[p.zahlweise as keyof typeof tv.zahlweisen] : <span className="text-slate-400">{t.allgemein.unbekannt}</span>],
              ]}
            />
          </Karte>
          <Karte titel={tv.abschnitte.risiken}>
            <Angaben
              eintraege={[
                ...RISIKEN.map((r) => [tv.risiken[r], jaNein(p.risiken[r])] as [string, ReactNode]),
                [tv.felder.mietausfallMonate, p.mietausfallMonate === null ? <span className="text-slate-400">{t.allgemein.unbekannt}</span> : fuelle(tv.monate, { anzahl: p.mietausfallMonate })],
              ]}
            />
          </Karte>
        </div>
      )}

      <Karte titel={<Begriff k="Sicherungsschein" t={t}>{tv.abschnitte.kredite}</Begriff>}>
        <p className="mb-3 text-sm text-slate-600">{tv.krediteHinweis}</p>
        {kredite.length === 0 ? (
          <Leer>{tv.keineKredite}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{tv.kredit.kredit}</th>
                <th>{tv.kredit.sicherungsschein}</th>
                <th>{tv.kredit.sicherungsscheinDatum}</th>
                <th>{tv.kredit.nachweisAnBankAm}</th>
                {schreiben && <th />}
              </tr>
            </thead>
            <tbody>
              {kredite.map((k) => {
                const b = bezug.get(k.id);
                const fehlt = k.kreditart === "BANK" && !b?.sicherungsschein;
                return (
                  <tr key={k.id} data-kredit-schein={b?.sicherungsschein ? "ja" : "nein"}>
                    <td>
                      <Link href={`/gesellschaften/kredite/${k.id}`} className="font-medium hover:underline">{k.bezeichnung}</Link>
                      {k.bank && <span className="ml-1 text-xs text-slate-500">{k.bank}</span>}
                    </td>
                    <td data-sortwert={b?.sicherungsschein ? 1 : 0}>{b?.sicherungsschein ? <Marke ton="gut">✓ {t.allgemein.ja}</Marke> : fehlt ? <Marke ton="warnung">{tv.kredit.fehlt}</Marke> : t.allgemein.nein}</td>
                    <td data-sortwert={b?.sicherungsscheinDatum ?? ""}>{b?.sicherungsscheinDatum ? f.datum(b.sicherungsscheinDatum) : "–"}</td>
                    <td data-sortwert={b?.nachweisAnBankAm ?? ""}>{b?.nachweisAnBankAm ? f.datum(b.nachweisAnBankAm) : "–"}</td>
                    {schreiben && (
                      <td>
                        <details>
                          <summary className="cursor-pointer text-xs text-slate-600 hover:underline">{t.allgemein.bearbeiten}</summary>
                          <div className="mt-2 w-72">
                            <Formular aktion={kreditBezugSpeichern.bind(null, id)} absenden={tv.speichern}>
                              <input type="hidden" name="kreditId" value={k.id} />
                              <Auswahl name="sicherungsschein" label={tv.kredit.sicherungsschein} wert={b?.sicherungsschein ? "ja" : "nein"} optionen={[{ wert: "ja", text: t.allgemein.ja }, { wert: "nein", text: t.allgemein.nein }]} />
                              <Feld name="sicherungsscheinDatum" label={tv.kredit.sicherungsscheinDatum} typ="date" wert={b?.sicherungsscheinDatum} />
                              <Feld name="nachweisAnBankAm" label={tv.kredit.nachweisAnBankAm} typ="date" wert={b?.nachweisAnBankAm} />
                            </Formular>
                          </div>
                        </details>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </Tabelle>
        )}
      </Karte>

      <Karte titel={tv.abschnitte.dokumente} aktionen={schreiben ? <KnopfLink href="/import/dokumente">{tv.importLink}</KnopfLink> : undefined}>
        <p className="mb-3 text-sm text-slate-600">{tv.dokumenteHinweis}</p>
        {dokumente.length === 0 ? (
          <Leer>{tv.keineDokumente}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{tv.dokumente.dokument}</th>
                <th>{tv.dokumente.art}</th>
                <th>{tv.dokumente.datum}</th>
                {schreiben && <th />}
              </tr>
            </thead>
            <tbody>
              {dokumente.map((d) => (
                <tr key={d.id}>
                  <td>
                    <a href={`/api/dokumente/${d.id}`} target="_blank" rel="noreferrer" className="font-medium hover:underline">{d.titel}</a>
                  </td>
                  <td>{d.kategorie ?? "–"}</td>
                  <td data-sortwert={d.dokumentDatum ? isoDatum(d.dokumentDatum) : ""}>{d.dokumentDatum ? f.datum(isoDatum(d.dokumentDatum)) : <span className="text-slate-400">{t.allgemein.unbekannt}</span>}</td>
                  {schreiben && (
                    <td className="text-right">
                      <Formular aktion={dokumentVerknuepfen.bind(null, id)} absenden={tv.dokumente.loesen} art="sekundaer" inline>
                        <input type="hidden" name="dokumentId" value={d.id} />
                        <input type="hidden" name="loesen" value="ja" />
                      </Formular>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </Tabelle>
        )}
        {schreiben && kandidaten.length > 0 && (
          <div className="mt-4 border-t border-slate-100 pt-4">
            <Formular aktion={dokumentVerknuepfen.bind(null, id)} absenden={tv.dokumente.verknuepfen}>
              <Felder>
                <Auswahl name="dokumentId" label={tv.dokumente.dokument} pflicht leerText={tv.keineAuswahl} optionen={kandidaten.map((d) => ({ wert: d.id, text: d.titel }))} />
                <Auswahl name="kategorie" label={tv.dokumente.art} pflicht wert="Versicherungspolice" optionen={VERSICHERUNG_DOKUMENTARTEN.map((a) => ({ wert: a, text: a }))} />
              </Felder>
            </Formular>
          </div>
        )}
      </Karte>

      <VertragsangabenKarte art="VERSICHERUNG" zielId={id} daten={await ladeVertragsangaben(kontext, { art: "VERSICHERUNG", id })} auslesen={darfAuslesen(kontext, "VERSICHERUNG")} t={t} f={f} />

      <Glossar begriffe={["Sicherungsschein", "Wert1914", "LetzterKuendigungstermin"]} t={t} />
    </div>
  );
}
