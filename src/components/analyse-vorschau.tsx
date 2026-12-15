import Link from "next/link";
import { BlockAnsicht } from "@/components/bericht-ansicht";
import { TextWerkzeug, TexteSchreiben, ZahlBestaetigen } from "@/components/analyse-texte";
import { Karte, Tabelle, rechts } from "@/components/ui";
import { fuelle, type Texte } from "@/i18n";
import { istKompaktSeite } from "@/lib/analyse/arten";
import { lueckePlatzhalter } from "@/lib/analyse/inhalt";
import { kompaktHinweisText, zerlegeKompaktText } from "@/lib/analyse/kompakt-text";
import { absaetze, ersetzeVerweise, offenePruefpunkte, MAX_TEXT_ZEICHEN } from "@/lib/analyse/text";
import type { Fakt } from "@/lib/analyse/fakten";
import { pruefstellen, type BerichtInhalt } from "@/lib/bericht";
import type { Formatierer } from "@/lib/format";
import { analyseTextNeu, analyseTextSchreiben, analyseTextSpeichern, analyseZahlBestaetigen } from "@/app/(app)/analysen/aktionen";

const istZahl = (typ: Fakt["typ"]) => typ !== "text" && typ !== "datum";

/** Text für das Darüberfahren: Kennung, Bezeichnung, Herleitung, Quelle, Stichtag bzw. Zeitraum. */
function herleitung(x: Fakt, t: Texte, f: Formatierer): string {
  const tv = t.analysen.vorschau;
  return [
    `${x.id} · ${x.bezeichnung}`,
    x.herleitung ?? null,
    x.roh === null && x.fehlt ? x.fehlt : null,
    x.quelle ? fuelle(tv.quelle, { quelle: x.quelle }) : null,
    x.zeitraum || x.stichtag ? fuelle(tv.stand, { stand: x.zeitraum ?? f.datum(x.stichtag!) }) : null,
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Vorschau einer Analyse (Berichtsinhalt Version 2): Inhaltsverzeichnis links, rechts je Abschnitt der
 * Text mit eingesetzten Werten (Herleitung beim Darüberfahren, Lücken gelb), Werkzeuge „Neu schreiben“
 * und „Selbst bearbeiten“, darunter Tabellen; Prüfleiste mit Lücken, Prüfstellen und fremden Zahlen.
 */
export function AnalyseVorschau({
  id,
  inhalt,
  bearbeiten,
  kiModus,
  auto,
  seiten = null,
  t,
  f,
}: {
  id: string;
  inhalt: BerichtInhalt;
  /** Entwurf und Schreibrecht */
  bearbeiten: boolean;
  kiModus: "claude" | "demo" | "aus";
  auto: boolean;
  /** Kompaktform: Adresse der Seitenansicht (Kompakt-PDF), null = keine */
  seiten?: string | null;
  t: Texte;
  f: Formatierer;
}) {
  const ta = t.analysen;
  const tv = ta.vorschau;
  const tw = t.berichtswesen;
  const fakten = inhalt.fakten ?? [];
  const jeId = new Map(fakten.map((x) => [x.id, x]));
  const luecke = lueckePlatzhalter(t);
  const texte = inhalt.texte ?? {};
  const ohneText = inhalt.abschnitte.filter((a) => !texte[a.id]);
  const stellen = pruefstellen(inhalt);
  const verweise = fakten.map((x) => ({ id: x.id, bezeichnung: x.bezeichnung, wert: x.art === "wert" ? x.text : "" }));
  const schreib = analyseTextSchreiben.bind(null, id);
  const kiMoeglich = kiModus !== "aus";
  const punkte = inhalt.abschnitte.map((a) => {
    const text = texte[a.id];
    return { a, text, offen: text ? offenePruefpunkte(text) : null };
  });
  // Kompaktform: Längenprüfung der Texte (leer zeigt schon „ohne Text“) und Kürzungen der Tabellen und Diagramme
  const tp = ta.kompakt.platz;
  const ts = ta.kompakt.seitenansicht;
  // Stand der Texte: ändert sich ein Text, lädt die Seitenansicht neu
  const textStand = Object.values(texte)
    .map((x) => x.bearbeitetAm ?? x.erstelltAm)
    .sort()
    .at(-1);
  const seitenUrl = seiten ? `${seiten}${textStand ? `?stand=${encodeURIComponent(textStand)}` : ""}` : null;
  const platz = [
    ...inhalt.abschnitte.flatMap((a) => {
      const text = texte[a.id];
      if (!text || !istKompaktSeite(a.id) || inhalt.analyse?.form !== "KOMPAKT") return [];
      return zerlegeKompaktText(a.id, text.text, fakten)
        .hinweise.filter((h) => h.art !== "leer")
        .map((h) => ({ abschnitt: a.titel, text: kompaktHinweisText(h, t, f) }));
    }),
    ...(inhalt.platz ?? []),
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-[14rem_minmax(0,1fr)]" data-analyse-vorschau>
      <nav className="lg:sticky lg:top-20 lg:self-start" aria-label={tv.inhalt}>
        <p className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">{tv.inhalt}</p>
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          {inhalt.abschnitte.map((a) => (
            <li key={a.id}>
              <a href={`#${a.id}`} className="text-teal-700 hover:underline">
                {a.titel}
              </a>
              {!texte[a.id] && <span className="ml-1 text-xs text-slate-500">·</span>}
            </li>
          ))}
          <li>
            <a href="#luecken" className="text-teal-700 hover:underline">
              {ta.abschnitte.datenluecken} ({inhalt.luecken.length})
            </a>
          </li>
          <li>
            <a href="#anhang" className="text-teal-700 hover:underline">
              {ta.abschnitte.anhang}
            </a>
          </li>
        </ol>
        {seitenUrl && (
          <p className="mt-3 text-sm">
            <a href="#seitenansicht" className="text-teal-700 hover:underline">
              {ts.titel}
            </a>
          </p>
        )}
        <p className="mt-3 text-sm">
          <a href="#pruefleiste" className="text-amber-800 hover:underline">
            {tv.pruefleiste}
          </a>
        </p>
      </nav>

      <div className="space-y-6">
        {bearbeiten && kiMoeglich && (
          <Karte>
            <p className="mb-3 text-sm text-slate-600">{kiModus === "claude" ? fuelle(ta.fenster.kiClaude, { modell: "Claude" }) : ta.fenster.kiDemo}</p>
            <TexteSchreiben
              abschnitte={(ohneText.length ? ohneText : inhalt.abschnitte).map((a) => ({ id: a.id, titel: a.titel }))}
              aktion={schreib}
              auto={auto && ohneText.length > 0}
              knopf={ohneText.length ? tv.fehlendeSchreiben : tv.schreiben}
              texte={{ fortschritt: tv.fortschritt, schreiben: tv.schreiben, wartet: tv.wartet, laeuft: tv.laeuft, fertig: tv.fertig, fehler: tv.fehler, abgebrochen: tv.abgebrochen, stoppen: tv.stoppen }}
            />
          </Karte>
        )}
        {bearbeiten && !kiMoeglich && <p className="text-sm text-slate-600">{ta.fenster.kiAus}</p>}

        {seitenUrl && (
          <section id="seitenansicht" className="scroll-mt-20" data-seitenansicht>
            <Karte
              titel={ts.titel}
              aktionen={
                <a href={seitenUrl} target="_blank" rel="noopener" className="text-sm text-teal-700 hover:underline">
                  {ts.oeffnen}
                </a>
              }
            >
              <p className="mb-2 text-xs text-slate-500">{ts.hinweis}</p>
              <iframe key={seitenUrl} src={seitenUrl} title={ts.titel} className="h-[80vh] min-h-[32rem] w-full rounded border border-slate-200 bg-slate-100" />
            </Karte>
          </section>
        )}

        <section id="pruefleiste" className="scroll-mt-20">
          <Karte titel={tv.pruefleiste}>
            <div className="space-y-3 text-sm" data-pruefleiste>
              <p>
                <span className="font-medium">{tv.luecken}:</span> {inhalt.luecken.length} ·{" "}
                <span className="font-medium">{tv.pruefstellen}:</span> {stellen.length}
              </p>
              {stellen.length > 0 && (
                <ul className="list-disc space-y-0.5 pl-5 text-amber-800" data-pruefstellen>
                  {stellen.map((s, i) => (
                    <li key={i}>
                      <span className="font-medium">{s.abschnitt}:</span> {s.text}
                    </li>
                  ))}
                </ul>
              )}
              {punkte.every((p) => !p.offen || (p.offen.fremd.length === 0 && p.offen.verweise.length === 0 && !p.text?.geprueft.laenge)) ? (
                <p className="text-emerald-700">{tv.allesGut}</p>
              ) : (
                <ul className="space-y-1" data-fremde-zahlen>
                  {punkte.flatMap(({ a, text, offen }) => {
                    if (!text || !offen) return [];
                    return [
                      ...offen.fremd.map((z) => (
                        <li key={`${a.id}-f-${z}`} className="text-red-700">
                          <span className="font-medium">{a.titel}:</span> {fuelle(tv.fremdText, { zahl: z })}
                          {bearbeiten && <ZahlBestaetigen aktion={analyseZahlBestaetigen.bind(null, id, a.id, z)} text={tv.bestaetigen} />}
                        </li>
                      )),
                      ...(offen.verweise.length ? [<li key={`${a.id}-v`} className="text-red-700"><span className="font-medium">{a.titel}:</span> {fuelle(tv.verweisFehler, { ids: offen.verweise.join(", ") })}</li>] : []),
                      ...(text.geprueft.laenge ? [<li key={`${a.id}-l`} className="text-amber-800"><span className="font-medium">{a.titel}:</span> {text.geprueft.laenge === "leer" ? tv.leer : fuelle(tv.zuLang, { zeichen: f.zahl(text.text.length, 0) })}</li>] : []),
                    ];
                  })}
                </ul>
              )}
              {platz.length > 0 && (
                <div data-platzregeln>
                  <p className="font-medium">{tp.titel}</p>
                  <p className="text-xs text-slate-500">{tp.hinweis}</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-5 text-amber-800">
                    {platz.map((p, i) => (
                      <li key={i}>
                        <span className="font-medium">{p.abschnitt}:</span> {p.text}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {punkte.some((p) => p.text && (p.text.bestaetigt ?? []).length > 0) && (
                <p className="text-xs text-slate-500">
                  {punkte.flatMap((p) => (p.text?.bestaetigt ?? []).map((z) => `${p.a.titel}: „${z}“ ${tv.bestaetigt}`)).join(" · ")}
                </p>
              )}
            </div>
          </Karte>
        </section>

        {inhalt.abschnitte.map((a, i) => {
          const text = texte[a.id];
          return (
            <section key={a.id} id={a.id} className="scroll-mt-20" data-abschnitt={a.id}>
              <Karte titel={`${i + 1}. ${a.titel}`}>
                <div className="space-y-4">
                  {text ? (
                    <div className="space-y-2 text-sm leading-relaxed text-slate-800" data-analyse-text>
                      {absaetze(text.text).map((roh, j) => (
                        <p key={j} className="whitespace-pre-line">
                          {ersetzeVerweise(roh, jeId, luecke).map((teil, k) => {
                            const fakt = teil.fakt ? jeId.get(teil.fakt) : undefined;
                            if (teil.luecke && fakt)
                              return (
                                <mark key={k} className="rounded bg-yellow-200 px-0.5" title={herleitung(fakt, t, f)} data-luecke>
                                  {teil.text}
                                  {fakt.nachtragen && (
                                    <Link href={fakt.nachtragen} className="ml-1 text-xs text-teal-700 underline">
                                      {tv.lueckeLink}
                                    </Link>
                                  )}
                                </mark>
                              );
                            if (fakt)
                              return (
                                <span key={k} className="cursor-help rounded bg-sky-50 px-0.5 underline decoration-slate-400 decoration-dotted" title={herleitung(fakt, t, f)} data-fakt={fakt.id}>
                                  {teil.text}
                                </span>
                              );
                            if (teil.fehler)
                              return (
                                <span key={k} className="text-red-700" data-verweis-fehler>
                                  {teil.text}
                                </span>
                              );
                            return <span key={k}>{teil.text}</span>;
                          })}
                        </p>
                      ))}
                      <p className="text-xs text-slate-500">
                        {[
                          text.demo ? ta.word.beispieltext : fuelle(tv.herkunft, { modell: text.modell, datum: f.datumZeit(new Date(text.erstelltAm)) }),
                          text.bearbeitetVon && text.bearbeitetAm ? fuelle(tv.bearbeitet, { name: text.bearbeitetVon, datum: f.datumZeit(new Date(text.bearbeitetAm)) }) : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                  ) : (
                    <p className="text-sm text-slate-500">{tv.keinText}</p>
                  )}
                  {bearbeiten && (
                    <TextWerkzeug
                      text={text?.text ?? ""}
                      verweise={verweise}
                      neu={analyseTextNeu.bind(null, id, a.id)}
                      speichern={analyseTextSpeichern.bind(null, id, a.id)}
                      kiMoeglich={kiMoeglich}
                      texte={{ neuSchreiben: tv.neuSchreiben, wunsch: tv.wunsch, wunschPlatzhalter: tv.wunschPlatzhalter, selbst: tv.selbst, speichern: tv.speichern, schliessen: tv.schliessen, verweiseHinweis: fuelle(tv.verweiseHinweis, { max: MAX_TEXT_ZEICHEN }), verweise: tv.verweise, laeuft: tv.laeuft }}
                    />
                  )}
                  {a.bloecke.map((b, j) => (
                    <BlockAnsicht key={j} b={b} t={t} f={f} />
                  ))}
                </div>
              </Karte>
            </section>
          );
        })}

        <section id="luecken" className="scroll-mt-20">
          <Karte titel={`${ta.abschnitte.datenluecken} (${inhalt.luecken.length})`}>
            {inhalt.luecken.length === 0 ? (
              <p className="text-sm text-slate-500">{tw.keineLuecken}</p>
            ) : (
              <>
                <p className="mb-2 text-sm text-slate-600">{tw.lueckenHinweis}</p>
                <ul className="list-disc space-y-0.5 pl-5 text-sm text-red-700" data-luecken>
                  {inhalt.luecken.map((l, k) => (
                    <li key={k}>
                      <span className="font-medium">{l.abschnitt}:</span> {l.text}{" "}
                      <Link href="/fehlende-daten" className="text-xs text-teal-700 underline">
                        {tv.lueckeLink}
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Karte>
        </section>

        <section id="anhang" className="scroll-mt-20">
          <Karte titel={ta.abschnitte.anhang}>
            <p className="mb-2 text-sm text-slate-600">{ta.word.anhangHinweis}</p>
            <Tabelle>
              <thead>
                <tr>
                  <th>{ta.word.anhangSpalten.nr}</th>
                  <th>{ta.word.anhangSpalten.bezeichnung}</th>
                  <th className={rechts}>{ta.word.anhangSpalten.wert}</th>
                  <th>{ta.word.anhangSpalten.herleitung}</th>
                  <th>{ta.word.anhangSpalten.quelle}</th>
                  <th>{ta.word.anhangSpalten.stichtag}</th>
                </tr>
              </thead>
              <tbody>
                {fakten.map((x) => (
                  <tr key={x.id} id={`fakt-${x.id}`} data-fakt-zeile={x.id}>
                    <td data-sortwert={`${x.id[0]}${x.id.slice(1).padStart(5, "0")}`}>{x.id}</td>
                    <td>{x.bezeichnung}</td>
                    <td className={istZahl(x.typ) ? rechts : undefined} data-sortwert={x.roh ?? undefined}>
                      {x.art === "wert" ? <span className={x.roh === null ? "text-red-700 italic" : undefined}>{x.text}</span> : "–"}
                    </td>
                    <td className="text-xs">{[x.herleitung, x.roh === null ? x.fehlt : null].filter(Boolean).join(" · ")}</td>
                    <td className="text-xs">{x.quelle ?? ""}</td>
                    <td className="text-xs" data-sortwert={x.stichtag ?? undefined}>{x.zeitraum ?? (x.stichtag ? f.datum(x.stichtag) : "")}</td>
                  </tr>
                ))}
              </tbody>
            </Tabelle>
          </Karte>
        </section>
      </div>
    </div>
  );
}
