import Link from "next/link";
import { ExportDaten } from "@/components/export-daten";
import { exportKopf } from "@/lib/export/seiten/kopf";
import { exportVersicherungen } from "@/lib/export/seiten/fristen";
import { AuswahlFilter, FilterZeile } from "@/components/auswahl-filter";
import { Bearbeitbar } from "@/components/bearbeitbar";
import { Begriff, Glossar, Hinweismarke, MitHerleitung, Unbekannt } from "@/components/herleitung";
import { Kachel, Kacheln, Karte, KnopfLink, Leer, Marke, Seitenkopf, Tabelle, rechts } from "@/components/ui";
import { AblaufZelle, DeckungZelle, KuendigungZelle, PoliceLink, PraemieZelle, SicherungsscheinZelle, StatusMarken, statusText, SummeZelle, TeilsummeWert } from "@/components/versicherung";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { herleitungenBeimAufklappen } from "@/lib/herleitung-anfrage";
import { darf } from "@/lib/auth/rechte";
import { plusMonate } from "@/lib/datum";
import { bearbeitenRechte, ladeWertquellen } from "@/lib/daten/bearbeiten";
import { ladeVersicherungen, praemieJeGesellschaft } from "@/lib/daten/versicherungen";
import { auswahlOptionen, einParam, filterHref } from "@/lib/filter";
import { formatierer } from "@/lib/format";
import { POLICE_STATUS, VERSICHERUNG_ARTEN, policeAktiv, praemieJeQm, summiere, type PoliceStatus } from "@/lib/versicherung";

const PFAD = "/versicherungen";
const ABLAUF_MONATE = ["3", "6", "12"] as const;

export default async function VersicherungenSeite({ searchParams }: PageProps<"/versicherungen">) {
  const kontext = await pruefeZugriff("haeuser");
  await herleitungenBeimAufklappen();
  const t = texte(kontext.mandant.sprache);
  const tv = t.versicherungen;
  const f = formatierer(kontext.mandant);
  const sp = await searchParams;
  const daten = await ladeVersicherungen(kontext, { bereich: true });
  const { stichtag, vorlauf } = daten;
  const schreiben = darf(kontext.rechte, "haeuser", "schreiben");

  const filter = {
    g: einParam(sp.g),
    h: einParam(sp.h),
    art: VERSICHERUNG_ARTEN.find((a) => a === sp.art),
    v: einParam(sp.v),
    ab: ABLAUF_MONATE.find((m) => m === sp.ab),
    ss: sp.ss === "ohne" ? ("ohne" as const) : undefined,
    st: POLICE_STATUS.find((s) => s === sp.st),
  };
  const gesellschaften = [...new Map([...daten.haeuser.map((h) => [h.gesellschaftId, h.gesellschaft] as const), ...daten.policen.map((p) => [p.gesellschaftId, p.gesellschaft.name] as const)]).entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, "de"));
  const versicherer = [...new Set(daten.policen.map((p) => p.versicherer))].sort((a, b) => a.localeCompare(b, "de"));
  const bis = filter.ab ? plusMonate(stichtag, Number(filter.ab)) : null;

  const policen = daten.policen.filter((p) => {
    if (filter.g && p.gesellschaftId !== filter.g) return false;
    if (filter.h && p.hausId !== filter.h && !(p.hausId === null && daten.haeuser.find((h) => h.id === filter.h)?.gesellschaftId === p.gesellschaftId)) return false;
    if (filter.art && p.art !== filter.art) return false;
    if (filter.v && p.versicherer !== filter.v) return false;
    if (bis) {
      const ende = p.bewertung.laufzeit.verlaengertSich ? null : p.bewertung.laufzeit.periodeEnde;
      if (!ende || ende < stichtag || ende > bis) return false;
    }
    if (filter.ss && p.ohneSchein.length === 0) return false;
    if (filter.st && !p.bewertung.status.includes(filter.st)) return false;
    return true;
  });
  const haeuser = daten.haeuser.filter((h) => (!filter.g || h.gesellschaftId === filter.g) && (!filter.h || h.id === filter.h));

  // Kacheln (über die gefilterte Liste)
  const aktive = policen.filter((p) => policeAktiv(p, stichtag) !== false);
  const praemie = summiere(aktive.map((p) => p.jahrespraemie));
  const bald = policen.filter((p) => p.bewertung.status.includes("laeuftBald") || p.bewertung.status.includes("kuendigungBald"));
  const ohneNachfolger = policen.filter((p) => p.bewertung.status.includes("abgelaufen") && !p.nachfolger);
  const mitLuecke = haeuser.filter((h) => h.deckung.some((d) => d.ergebnis !== "ok"));
  const ohneSchein = policen.filter((p) => p.ohneSchein.length > 0 && policeAktiv(p, stichtag) !== false);
  const jeGesellschaft = [...praemieJeGesellschaft(daten).entries()].filter(([id]) => !filter.g || id === filter.g);

  const kreditNamen = new Map(daten.policen.flatMap((p) => [...p.kreditNamen.entries()]).concat(daten.kreditAuflagen.map((k) => [k.kredit.id, { bezeichnung: k.kredit.bezeichnung, bank: k.kredit.bank }] as const)));
  const kreditName = (id: string) => kreditNamen.get(id)?.bezeichnung ?? id;
  const hausName = new Map(daten.haeuser.map((h) => [h.id, h.bezeichnung]));

  // Bearbeiten-Modus (Grundregel 3)
  const recht = bearbeitenRechte(kontext).haeuser;
  const [qPolice, qHaus] = await Promise.all([ladeWertquellen(kontext, "Versicherung", policen.map((p) => p.id)), ladeWertquellen(kontext, "Haus", haeuser.map((h) => h.id))]);
  const statusName = (s: PoliceStatus) => tv.status[s];
  // Excel-Export (gefilterte Policen und Häuser wie die Ansicht)
  const exportModell = () =>
    exportVersicherungen(
    {
      filter: [
        filter.g ? (gesellschaften.find((g) => g.id === filter.g)?.name ?? "") : "",
        filter.h ? (hausName.get(filter.h) ?? "") : "",
        filter.art ? tv.arten[filter.art] : "",
        filter.v ?? "",
        filter.ab ? fuelle(tv.filter.ablaufIn, { monate: filter.ab }) : "",
        filter.ss ? tv.filter.ohneSicherungsschein : "",
        filter.st ? statusName(filter.st) : "",
      ],
      policen: policen.map((p) => {
        const lz = p.bewertung.laufzeit;
        const aktiv = policeAktiv(p, stichtag);
        const mitSchein = p.kredite.filter((k) => k.sicherungsschein).map((k) => p.kreditNamen.get(k.kreditId)?.bank ?? p.kreditNamen.get(k.kreditId)?.bezeichnung ?? "");
        return {
          gesellschaft: p.gesellschaft.name,
          haus: p.haus?.bezeichnung ?? null,
          art: p.bezeichnung ? `${tv.arten[p.art]} · ${p.bezeichnung}` : tv.arten[p.art],
          policennummer: p.policennummer,
          versicherer: p.versicherer,
          summe: p.summe.wert,
          praemie: p.jahrespraemie,
          aktiv: aktiv !== false,
          aktivUnbekannt: aktiv === null,
          ablauf: lz.periodeEnde,
          ablaufText: lz.verlaengertSich ? tv.verlaengertSich : null,
          kuendigung: p.bewertung.verpasst
            ? { datum: p.bewertung.verpasst }
            : !lz.verlaengertSich
              ? { text: p.gekuendigtZum ? tv.gekuendigt : tv.keineVerlaengerung }
              : lz.fristFehlt || !lz.kuendigungstermin
                ? null
                : { datum: lz.kuendigungstermin.datum },
          status: p.bewertung.status.map((s) => statusText(p, s, t, f)).join(", "),
          sicherungsschein: [...mitSchein.map((n) => `✓ ${n}`), p.ohneSchein.length ? fuelle(tv.ohneScheinAnzahl, { anzahl: p.ohneSchein.length }) : ""].filter(Boolean).join(", ") || "–",
          quelle: p.quelle,
          bald: p.bewertung.status.includes("laeuftBald") || p.bewertung.status.includes("kuendigungBald"),
          ohneNachfolger: p.bewertung.status.includes("abgelaufen") && !p.nachfolger,
          ohneSchein: p.ohneSchein.length > 0,
        };
      }),
      haeuser: haeuser.map((h) => {
        const u = h.unterversicherung;
        return {
          haus: h.bezeichnung,
          gesellschaft: h.gesellschaft,
          deckung: h.deckung.map((d) => `${d.ergebnis === "ok" ? "✓ " : d.ergebnis === "unklar" ? "? " : `${tv.luecke}: `}${tv.artenKurz[d.art]}`).join(", "),
          luecke: h.deckung.some((d) => d.ergebnis !== "ok"),
          summe: u.summe,
          vergleich: u.vergleich?.wert ?? null,
          vergleichHerleitung: u.vergleich
            ? [tv.vergleichArten[u.vergleich.art], u.vergleich.art === "wiederaufbauwert" ? tv.quelleWiederaufbau : fuelle(tv.quelleGutachten, { gutachter: h.gutachten?.gutachter ?? t.allgemein.unbekannt }), u.vergleich.stichtag ? f.datum(u.vergleich.stichtag) : ""].filter(Boolean).join(" · ")
            : tv.vergleichFehlt,
          praemie: h.praemie,
          flaeche: h.flaeche,
        };
      }),
    },
    exportKopf(kontext),
    t,
    f,
  );

  return (
    <div className="max-w-7xl space-y-6">
      {(policen.length > 0 || haeuser.length > 0) && <ExportDaten modell={exportModell} />}
      <Seitenkopf
        titel={t.navigation.versicherungen}
        beschreibung={t.seiten.versicherungen}
        aktionen={
          schreiben ? (
            <>
              <KnopfLink href="/versicherungen/neu" art="primaer">
                {tv.neu}
              </KnopfLink>
              <KnopfLink href="/versicherungen/import">{tv.excelImport}</KnopfLink>
              <KnopfLink href="/import/dokumente">{tv.importLink}</KnopfLink>
            </>
          ) : undefined
        }
      />
      <FilterZeile>
        {gesellschaften.length > 1 && <AuswahlFilter name="g" label={tv.filter.gesellschaft} optionen={auswahlOptionen(PFAD, filter, "g", t.listen.alleGesellschaften, gesellschaften, ["h"])} />}
        <AuswahlFilter
          name="h"
          label={tv.filter.haus}
          optionen={auswahlOptionen(PFAD, filter, "h", tv.filter.alleHaeuser, daten.haeuser.filter((h) => !filter.g || h.gesellschaftId === filter.g).map((h) => ({ id: h.id, name: h.bezeichnung })))}
        />
        <AuswahlFilter name="art" label={tv.filter.art} optionen={auswahlOptionen(PFAD, filter, "art", tv.filter.alleArten, VERSICHERUNG_ARTEN.map((a) => ({ id: a, name: tv.arten[a] })))} />
        {versicherer.length > 1 && <AuswahlFilter name="v" label={tv.filter.versicherer} optionen={auswahlOptionen(PFAD, filter, "v", tv.filter.alleVersicherer, versicherer.map((v) => ({ id: v, name: v })))} />}
        <AuswahlFilter name="ab" label={tv.filter.ablauf} optionen={auswahlOptionen(PFAD, filter, "ab", tv.filter.jederAblauf, ABLAUF_MONATE.map((m) => ({ id: m, name: fuelle(tv.filter.ablaufIn, { monate: m }) })))} />
        <AuswahlFilter name="ss" label={tv.filter.sicherungsschein} optionen={auswahlOptionen(PFAD, filter, "ss", tv.filter.alle, [{ id: "ohne", name: tv.filter.ohneSicherungsschein }])} />
        <AuswahlFilter name="st" label={tv.filter.status} optionen={auswahlOptionen(PFAD, filter, "st", tv.filter.alleStatus, POLICE_STATUS.map((s) => ({ id: s, name: statusName(s) })))} />
      </FilterZeile>

      <Kacheln>
        <Kachel titel={tv.kacheln.policen} wert={aktive.length} unter={fuelle(tv.kacheln.policenUnter, { gesamt: policen.length })} />
        <Kachel
          titel={tv.kacheln.praemie}
          wert={<TeilsummeWert s={praemie} t={t} f={f} formel={tv.formelPraemieSumme} />}
          unter={fuelle(tv.kacheln.praemieUnter, { datum: f.datum(stichtag) })}
        />
        <Kachel titel={tv.kacheln.bald} wert={bald.length} ton={bald.length ? "warnung" : undefined} unter={fuelle(tv.kacheln.baldUnter, { ablauf: vorlauf.ablaufTage, kuendigung: vorlauf.kuendigungTage })} />
        <Kachel titel={tv.kacheln.ohneNachfolger} wert={ohneNachfolger.length} ton={ohneNachfolger.length ? "schlecht" : undefined} unter={tv.kacheln.ohneNachfolgerUnter} />
        <Kachel titel={<Begriff k="Pflichtdeckung" t={t}>{tv.kacheln.luecken}</Begriff>} wert={mitLuecke.length} ton={mitLuecke.length ? "schlecht" : undefined} unter={fuelle(tv.kacheln.lueckenUnter, { gesamt: haeuser.length })} />
        <Kachel
          titel={<Begriff k="Sicherungsschein" t={t}>{tv.kacheln.ohneSchein}</Begriff>}
          wert={<Link href={filterHref(PFAD, filter, "ss", "ohne")} className="hover:underline">{ohneSchein.length}</Link>}
          ton={ohneSchein.length ? "warnung" : undefined}
          unter={tv.kacheln.ohneScheinUnter}
        />
      </Kacheln>
      <p className="text-xs text-slate-500">
        {fuelle(tv.vorlaufHinweis, { ablauf: vorlauf.ablaufTage, kuendigung: vorlauf.kuendigungTage })}{" "}
        {darf(kontext.rechte, "benutzerverwaltung") && (
          <Link href="/einstellungen#versicherungen" className="text-sky-700 underline">
            {tv.vorlaufAendern}
          </Link>
        )}
      </p>

      <Karte titel={fuelle(tv.policenTitel, { anzahl: policen.length })}>
        {policen.length === 0 ? (
          <Leer>{daten.policen.length === 0 ? tv.keine : tv.keineTreffer}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{tv.spalten.haus}</th>
                <th>{tv.spalten.art}</th>
                <th>{tv.spalten.versicherer}</th>
                <th className={rechts}>{tv.spalten.summe}</th>
                <th className={rechts}>{tv.spalten.praemie}</th>
                <th>{tv.spalten.ablauf}</th>
                <th>
                  <Begriff k="LetzterKuendigungstermin" t={t}>{tv.spalten.kuendigung}</Begriff>
                </th>
                <th>{tv.spalten.status}</th>
                <th>
                  <Begriff k="Sicherungsschein" t={t}>{tv.spalten.sicherungsschein}</Begriff>
                </th>
              </tr>
            </thead>
            <tbody>
              {policen.map((p) => (
                <tr key={p.id} id={`police-${p.id}`}>
                  <td className="min-w-40 whitespace-normal">
                    {p.haus ? (
                      <Link href={`/haeuser/${p.haus.id}`} className="hover:underline">
                        {p.haus.bezeichnung}
                      </Link>
                    ) : (
                      <span className="italic text-slate-600">{tv.gesellschaftspolice}</span>
                    )}
                    <div className="text-xs text-slate-500">{p.gesellschaft.name}</div>
                  </td>
                  <td className="min-w-32 whitespace-normal">
                    <PoliceLink p={p} t={t} />
                    {p.policennummer && <div className="text-xs text-slate-500">{p.policennummer}</div>}
                  </td>
                  <td className="whitespace-normal">
                    <Bearbeitbar tabelle="Versicherung" id={p.id} feld="versicherer" wert={p.versicherer} darf={recht} quellen={qPolice} t={t} f={f} />
                    {p.makler && <div className="text-xs text-slate-500">{fuelle(tv.ueberMakler, { makler: p.makler })}</div>}
                  </td>
                  <td className={rechts} data-sortwert={p.summe.wert?.toFixed(2) ?? ""}>
                    <SummeZelle p={p} t={t} f={f} />
                  </td>
                  <td className={rechts} data-sortwert={p.jahrespraemie?.toFixed(2) ?? ""}>
                    <Bearbeitbar tabelle="Versicherung" id={p.id} feld="jahrespraemie" wert={p.jahrespraemie} anzeige={<PraemieZelle p={p} t={t} f={f} />} darf={recht} quellen={qPolice} t={t} f={f} rechts />
                  </td>
                  <td data-sortwert={p.bewertung.laufzeit.periodeEnde ?? ""}>
                    <AblaufZelle p={p} t={t} f={f} />
                  </td>
                  <td data-sortwert={p.bewertung.verpasst ?? p.bewertung.laufzeit.kuendigungstermin?.datum ?? ""}>
                    <KuendigungZelle p={p} t={t} f={f} />
                  </td>
                  <td className="min-w-36" data-sortwert={String(POLICE_STATUS.indexOf(p.bewertung.status[0]))}>
                    <StatusMarken p={p} t={t} f={f} />
                  </td>
                  <td data-sortwert={String(p.ohneSchein.length)}>
                    <SicherungsscheinZelle p={p} t={t} />
                  </td>
                </tr>
              ))}
            </tbody>
          </Tabelle>
        )}
      </Karte>

      <Karte titel={<Begriff k="Pflichtdeckung" t={t}>{tv.haeuserTitel}</Begriff>}>
        <p className="mb-3 text-xs text-slate-500">{tv.haeuserHinweis}</p>
        {haeuser.length === 0 ? (
          <Leer>{tv.keineHaeuser}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{tv.spalten.haus}</th>
                <th>{tv.spalten.pflichtdeckung}</th>
                <th className={rechts}>{tv.spalten.summeGebaeude}</th>
                <th className={rechts}>{tv.spalten.vergleichswert}</th>
                <th className={rechts}>
                  <Begriff k="Unterversicherung" t={t}>{tv.spalten.quote}</Begriff>
                </th>
                <th className={rechts}>{tv.spalten.praemieJahr}</th>
                <th className={rechts}>{tv.spalten.praemieQm}</th>
              </tr>
            </thead>
            <tbody>
              {haeuser.map((h) => {
                const u = h.unterversicherung;
                const jeQm = praemieJeQm(h.praemie, h.flaeche);
                return (
                  <tr key={h.id}>
                    <td className="min-w-40 whitespace-normal">
                      <Link href={`/haeuser/${h.id}`} className="font-medium hover:underline">
                        {h.bezeichnung}
                      </Link>
                      <div className="text-xs text-slate-500">{h.gesellschaft}</div>
                    </td>
                    <td className="min-w-48" data-sortwert={String(h.deckung.filter((d) => d.ergebnis !== "ok").length)}>
                      <DeckungZelle h={h} t={t} kreditName={kreditName} />
                    </td>
                    <td className={rechts} data-sortwert={u.summe?.toFixed(2) ?? ""}>
                      {u.summe ? f.betragGanz(u.summe) : <Unbekannt t={t} grund={tv.summeGebaeudeFehlt} />}
                    </td>
                    <td className={rechts} data-sortwert={u.vergleich?.wert.toFixed(2) ?? ""}>
                      <Bearbeitbar
                        tabelle="Haus"
                        id={h.id}
                        feld="wiederaufbauwert"
                        wert={h.wiederaufbauwert}
                        anzeige={
                          u.vergleich ? (
                            <MitHerleitung
                              wert={f.betragGanz(u.vergleich.wert)}
                              herleitung={{
                                berechnung: tv.vergleichArten[u.vergleich.art],
                                quelle: u.vergleich.art === "wiederaufbauwert" ? tv.quelleWiederaufbau : fuelle(tv.quelleGutachten, { gutachter: h.gutachten?.gutachter ?? t.allgemein.unbekannt }),
                                stichtag: u.vergleich.stichtag ? f.datum(u.vergleich.stichtag) : undefined,
                              }}
                              t={t}
                              ausrichtung="rechts"
                            />
                          ) : (
                            <MitHerleitung wert={<Unbekannt t={t} />} herleitung={{ fehlt: [tv.vergleichFehlt], nachtragen: [{ href: `/haeuser/${h.id}#gutachten`, text: tv.gutachtenNachtragen }] }} t={t} ausrichtung="rechts" />
                          )
                        }
                        darf={recht}
                        quellen={qHaus}
                        t={t}
                        f={f}
                        rechts
                      />
                    </td>
                    <td className={rechts} data-sortwert={u.quote?.toFixed(2) ?? ""}>
                      {u.quote ? (
                        <MitHerleitung
                          wert={
                            <span className={u.hinweis ? "text-amber-700" : ""}>
                              {f.prozent(u.quote, 0)}
                              {u.hinweis && <Hinweismarke>{tv.richtwert}</Hinweismarke>}
                            </span>
                          }
                          herleitung={{
                            berechnung: tv.formelQuote,
                            werte: [
                              [tv.spalten.summeGebaeude, f.betrag(u.summe)],
                              [tv.vergleichArten[u.vergleich!.art], f.betrag(u.vergleich!.wert)],
                            ],
                            hinweis: tv.richtwertHinweis,
                          }}
                          t={t}
                          ausrichtung="rechts"
                        />
                      ) : (
                        <Unbekannt t={t} grund={tv.quoteFehlt} />
                      )}
                    </td>
                    <td className={rechts} data-sortwert={h.praemie.bekannt ? h.praemie.summe.toFixed(2) : ""}>
                      <TeilsummeWert s={h.praemie} t={t} f={f} formel={tv.formelPraemieHaus} nachtragen={`${PFAD}?h=${h.id}`} />
                    </td>
                    <td className={rechts} data-sortwert={jeQm?.toFixed(4) ?? ""}>
                      {jeQm ? (
                        <MitHerleitung
                          wert={f.betrag(jeQm)}
                          herleitung={{ berechnung: tv.formelJeQm, werte: [[tv.spalten.praemieJahr, f.betrag(h.praemie.summe)], [tv.flaeche, f.flaeche(h.flaeche)]] }}
                          t={t}
                          ausrichtung="rechts"
                        />
                      ) : h.praemie.gesamt === 0 ? (
                        <span className="text-xs text-slate-500">–</span>
                      ) : (
                        <Unbekannt t={t} grund={h.flaeche ? tv.praemieFehlt : tv.flaecheFehlt} />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Tabelle>
        )}
      </Karte>

      <Karte titel={tv.gesellschaftenTitel}>
        <p className="mb-3 text-xs text-slate-500">{tv.gesellschaftenHinweis}</p>
        <Tabelle>
          <thead>
            <tr>
              <th>{tv.spalten.gesellschaft}</th>
              <th className={rechts}>{tv.spalten.praemieJahr}</th>
              <th className={rechts}>{tv.flaeche}</th>
              <th className={rechts}>{tv.spalten.praemieQm}</th>
            </tr>
          </thead>
          <tbody>
            {jeGesellschaft.map(([id, g]) => {
              const jeQm = praemieJeQm(g.praemie, g.flaeche);
              return (
                <tr key={id}>
                  <td>
                    <Link href={filterHref(PFAD, {}, "g", id)} className="hover:underline">
                      {g.name}
                    </Link>
                  </td>
                  <td className={rechts} data-sortwert={g.praemie.bekannt ? g.praemie.summe.toFixed(2) : ""}>
                    <TeilsummeWert s={g.praemie} t={t} f={f} formel={tv.formelPraemieGesellschaft} nachtragen={filterHref(PFAD, {}, "g", id)} />
                  </td>
                  <td className={rechts} data-sortwert={g.flaeche?.toFixed(2) ?? ""}>
                    {g.flaeche ? f.flaeche(g.flaeche) : <Unbekannt t={t} grund={tv.flaecheFehlt} />}
                  </td>
                  <td className={rechts} data-sortwert={jeQm?.toFixed(4) ?? ""}>
                    {jeQm ? f.betrag(jeQm) : g.praemie.gesamt === 0 ? <span className="text-xs text-slate-500">–</span> : <Unbekannt t={t} />}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Tabelle>
      </Karte>

      <Karte titel={<Begriff k="Versicherungsauflage" t={t}>{tv.auflagenTitel}</Begriff>}>
        <p className="mb-3 text-xs text-slate-500">{tv.auflagenHinweis}</p>
        {daten.kreditAuflagen.length === 0 ? (
          <Leer>{tv.keineAuflagen}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{tv.spalten.kredit}</th>
                <th>{tv.spalten.art}</th>
                <th>{tv.spalten.haus}</th>
                <th>{tv.spalten.ergebnis}</th>
                <th>{tv.spalten.naechsterNachweis}</th>
              </tr>
            </thead>
            <tbody>
              {daten.kreditAuflagen
                .filter((k) => !filter.g || k.kredit.gesellschaftId === filter.g)
                .flatMap((k) =>
                  k.pruefungen
                    .filter((p) => !filter.h || p.hausId === filter.h)
                    .map((p) => (
                      <tr key={`${p.auflage.id}-${p.hausId}`}>
                        <td className="whitespace-normal">
                          <Link href={`/gesellschaften/kredite/${k.kredit.id}#versicherungsauflagen`} className="hover:underline">
                            {k.kredit.bezeichnung}
                          </Link>
                          <div className="text-xs text-slate-500">{k.kredit.bank ?? ""}</div>
                        </td>
                        <td>
                          {tv.arten[p.auflage.art]}
                          {p.auflage.sicherungsscheinErforderlich && <div className="text-xs text-slate-500">{tv.mitSicherungsschein}</div>}
                        </td>
                        <td>{hausName.get(p.hausId) ?? "–"}</td>
                        <td data-sortwert={String(p.mangel.length)}>
                          {p.mangel.length === 0 ? (
                            <Marke ton="gut">{tv.auflageErfuellt}</Marke>
                          ) : (
                            <span className="flex flex-wrap gap-1">
                              {p.mangel.map((m) => (
                                <Marke key={m} ton={m === "unklar" ? "warnung" : "schlecht"}>
                                  {m === "nachweisFehlt" && p.letzterTermin ? fuelle(tv.maengel.nachweisFehltSeit, { datum: f.datum(p.letzterTermin) }) : tv.maengel[m]}
                                </Marke>
                              ))}
                            </span>
                          )}
                        </td>
                        <td data-sortwert={p.naechsterTermin ?? ""}>{p.naechsterTermin ? f.datum(p.naechsterTermin) : <span className="text-xs text-slate-500">{tv.keineTermine}</span>}</td>
                      </tr>
                    )),
                )}
            </tbody>
          </Tabelle>
        )}
      </Karte>

      <Glossar begriffe={["Pflichtdeckung", "Sicherungsschein", "Wert1914", "Unterversicherung", "LetzterKuendigungstermin", "Versicherungsauflage"]} t={t} />
    </div>
  );
}
