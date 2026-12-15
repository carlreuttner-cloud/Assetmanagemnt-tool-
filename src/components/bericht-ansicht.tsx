import type { ReactNode } from "react";
import { Karte, Tabelle, rechts } from "@/components/ui";
import { fuelle, type Texte } from "@/i18n";
import { diagrammAlsTabelle, einfacheBloecke, istEinfacherBlock, pruefstellen, type BerichtInhalt, type Block, type Zelle, type ZellTyp } from "@/lib/bericht";
import type { Formatierer } from "@/lib/format";

const FARBE = { gut: "text-emerald-700", schlecht: "text-red-700", warnung: "text-amber-700" } as const;
const istZahl = (typ?: ZellTyp) => !!typ && typ !== "text" && typ !== "datum";

function ZellInhalt({ z, unbekannt }: { z: Zelle; unbekannt?: string }): ReactNode {
  const klasse = [z.unbekannt ? "text-red-700" : z.ton ? FARBE[z.ton] : "", z.fett ? "font-medium" : "", z.pruefen ? "rounded bg-amber-100 px-1" : ""].join(" ");
  const titel = [z.hinweis, z.pruefen].filter(Boolean).join(" · ") || undefined;
  return (
    <span className={klasse} title={titel} data-unbekannt={z.unbekannt ? "" : undefined} data-pruefen={z.pruefen ? "" : undefined}>
      {z.unbekannt ? (unbekannt ?? z.text) : z.text}
      {titel && <span className="ml-1 cursor-help text-xs text-slate-500">ⓘ</span>}
    </span>
  );
}

function sortwert(z: Zelle): string | undefined {
  if (z.unbekannt) return undefined;
  return z.roh ?? undefined;
}

export function BlockAnsicht({ b, t, f }: { b: Block; t: Texte; f: Formatierer }) {
  const tw = t.berichtswesen;
  // Bausteine der Kompaktform als einfache Blöcke (die seitenweise Vorschau folgt mit der Kompakt-PDF)
  if (!istEinfacherBlock(b))
    return (
      <>
        {einfacheBloecke([b]).map((x, i) => (
          <BlockAnsicht key={i} b={x} t={t} f={f} />
        ))}
      </>
    );
  if (b.art === "diagramm") return <BlockAnsicht b={diagrammAlsTabelle(b.diagramm, f, tw.unbekanntWert)} t={t} f={f} />;
  if (b.art === "text") return <p className={`text-sm ${b.ton === "warnung" ? "text-amber-700" : "text-slate-600"}`}>{b.text}</p>;
  if (b.art === "angaben")
    return (
      <dl className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-[minmax(12rem,auto)_auto_1fr]">
        {b.zeilen.map((z) => (
          <div key={z.label} className="contents">
            <dt className="text-slate-600">{z.label}</dt>
            <dd className="tabular-nums sm:text-right">
              <ZellInhalt z={z.wert} />
            </dd>
            <dd className="text-xs text-slate-500">{[z.wert.stichtag ? fuelle(tw.stand, { datum: f.datum(z.wert.stichtag) }) : null, z.wert.quelle, z.wert.hinweis].filter(Boolean).join(" · ")}</dd>
          </div>
        ))}
      </dl>
    );
  return (
    <div className="space-y-1">
      {b.titel && <h3 className="text-sm font-medium text-slate-700">{b.titel}</h3>}
      <Tabelle>
        <thead>
          <tr>
            {b.spalten.map((s, i) => (
              <th key={i} className={istZahl(s.typ) ? rechts : undefined}>
                {s.titel}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {b.zeilen.map((zeile, i) => (
            <tr key={i}>
              {zeile.map((z, j) => (
                <td key={j} className={istZahl(b.spalten[j]?.typ) ? rechts : undefined} data-sortwert={sortwert(z)}>
                  <ZellInhalt z={z} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {b.summe && (
          <tfoot>
            <tr className="border-t font-medium">
              {b.summe.map((z, j) => (
                <td key={j} className={istZahl(b.spalten[j]?.typ) ? rechts : undefined}>
                  <ZellInhalt z={z} />
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </Tabelle>
    </div>
  );
}

/**
 * Vorschau eines eingefrorenen Berichts: Inhaltsverzeichnis, markierte Prüfstellen, Abschnitte,
 * Datenlücken und Quellen. Liest nur den gespeicherten Inhalt.
 */
export function BerichtAnsicht({ inhalt, t, f, mitPruefstellen }: { inhalt: BerichtInhalt; t: Texte; f: Formatierer; mitPruefstellen: boolean }) {
  const tw = t.berichtswesen;
  const stellen = pruefstellen(inhalt);
  return (
    <div className="space-y-6">
      {inhalt.kennzeichnung && <p className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm font-semibold text-red-800">{inhalt.kennzeichnung}</p>}
      <Karte titel={tw.inhaltsverzeichnis}>
        <ol className="list-decimal space-y-0.5 pl-5 text-sm">
          {inhalt.abschnitte.map((a) => (
            <li key={a.id}>
              <a href={`#${a.id}`} className="text-teal-700 hover:underline">
                {a.titel}
              </a>
            </li>
          ))}
          <li>
            <a href="#luecken" className="text-teal-700 hover:underline">
              {tw.datenluecken} ({inhalt.luecken.length})
            </a>
          </li>
          <li>
            <a href="#quellen" className="text-teal-700 hover:underline">
              {tw.quellen}
            </a>
          </li>
        </ol>
      </Karte>

      {mitPruefstellen && (
        <Karte titel={`${tw.pruefstellen} (${stellen.length})`}>
          <p className="mb-2 text-sm text-slate-600">{tw.pruefstellenHinweis}</p>
          {stellen.length === 0 ? (
            <p className="text-sm text-slate-500">{tw.keinePruefstellen}</p>
          ) : (
            <ul className="list-disc space-y-0.5 pl-5 text-sm text-amber-800" data-pruefstellen>
              {stellen.map((s, i) => (
                <li key={i}>
                  <span className="font-medium">{s.abschnitt}:</span> {s.text}
                </li>
              ))}
            </ul>
          )}
        </Karte>
      )}

      {inhalt.abschnitte.map((a, i) => (
        <section key={a.id} id={a.id} className="scroll-mt-20">
          <Karte titel={`${i + 1}. ${a.titel}`}>
            <div className="space-y-4">
              {a.bloecke.map((b, j) => (
                <BlockAnsicht key={j} b={b} t={t} f={f} />
              ))}
            </div>
          </Karte>
        </section>
      ))}

      <section id="luecken" className="scroll-mt-20">
        <Karte titel={`${inhalt.abschnitte.length + 1}. ${tw.datenluecken} (${inhalt.luecken.length})`}>
          {inhalt.luecken.length === 0 ? (
            <p className="text-sm text-slate-500">{tw.keineLuecken}</p>
          ) : (
            <>
              <p className="mb-2 text-sm text-slate-600">{tw.lueckenHinweis}</p>
              <ul className="list-disc space-y-0.5 pl-5 text-sm text-red-700" data-luecken>
                {inhalt.luecken.map((l, k) => (
                  <li key={k}>
                    <span className="font-medium">{l.abschnitt}:</span> {l.text}
                  </li>
                ))}
              </ul>
            </>
          )}
        </Karte>
      </section>

      <section id="quellen" className="scroll-mt-20">
        <Karte titel={`${inhalt.abschnitte.length + 2}. ${tw.quellen}`}>
          <ul className="list-disc space-y-0.5 pl-5 text-sm text-slate-700">
            {inhalt.quellen.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
        </Karte>
      </section>
    </div>
  );
}
