"use client";
/**
 * Spalte „Notizen“ in den Listen Einheiten, Mieter und Leerstand: neueste Notiz der Einheit gekürzt (voller
 * Text im Tooltip), Anzahl weiterer Notizen und Schnelleingabe direkt in der Zeile. Klick in die Zelle öffnet
 * ein kleines Eingabefeld, Enter speichert (Server-Aktion `notizSchnell`), Esc bricht ab. Kein Seitenwechsel
 * und kein Bearbeiten-Modus; die Zelle erscheint nur mit dem Recht, Notizen zu schreiben, als eingebbar.
 */
import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { notizSchnell } from "@/app/(app)/notizen/aktionen";

export type NotizZelleTexte = { weitere: string; hinzufuegen: string; platzhalter: string; hinweis: string; speichert: string; alle: string; stammdaten: string };

export function NotizZelle({
  einheitId,
  neueste,
  anzahl,
  stammNotiz,
  schreiben,
  texte: tx,
}: {
  einheitId: string;
  /** neueste Notiz, schon formatiert: Text und „Verfasser, Datum“ */
  neueste: { text: string; von: string } | null;
  anzahl: number;
  /** Notiz aus den Stammdaten der Einheit (Feld „Notiz“), falls vorhanden */
  stammNotiz?: string | null;
  schreiben: boolean;
  texte: NotizZelleTexte;
}) {
  const [offen, setOffen] = useState(false);
  const [text, setText] = useState("");
  const [fehler, setFehler] = useState<string | null>(null);
  const [laeuft, starte] = useTransition();
  const feld = useRef<HTMLInputElement>(null);

  const oeffnen = () => {
    if (!schreiben || offen) return;
    setOffen(true);
    setFehler(null);
    setTimeout(() => feld.current?.focus(), 0);
  };
  const speichern = () => {
    const inhalt = text.trim();
    if (!inhalt) return;
    starte(async () => {
      const r = await notizSchnell(einheitId, inhalt);
      if (r.fehler) setFehler(r.fehler);
      else {
        setText("");
        setOffen(false);
      }
    });
  };
  const weitere = anzahl - (neueste ? 1 : 0);

  return (
    <div
      className={`min-w-[10rem] max-w-[16rem] text-xs ${schreiben && !offen ? "cursor-text rounded hover:bg-slate-100" : ""}`}
      onClick={oeffnen}
      data-notiz-zelle={einheitId}
      title={neueste ? `${neueste.text}\n— ${neueste.von}` : undefined}
    >
      {neueste && (
        <div>
          <span className="block truncate text-slate-800">{neueste.text}</span>
          <span className="text-slate-500">{neueste.von}</span>
          {weitere > 0 && (
            <Link href={`/notizen?o=einheit:${einheitId}`} onClick={(e) => e.stopPropagation()} className="ml-1.5 text-teal-700 hover:underline" title={tx.alle}>
              {tx.weitere.replace("{anzahl}", String(weitere))}
            </Link>
          )}
        </div>
      )}
      {stammNotiz && (
        <div className="truncate text-slate-500" title={`${tx.stammdaten}: ${stammNotiz}`}>
          {stammNotiz}
        </div>
      )}
      {offen ? (
        <div className="mt-1">
          <input
            ref={feld}
            value={text}
            disabled={laeuft}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                speichern();
              } else if (e.key === "Escape") {
                setOffen(false);
                setText("");
              }
            }}
            onBlur={() => {
              if (!text.trim() && !laeuft) setOffen(false);
            }}
            placeholder={tx.platzhalter}
            aria-label={tx.hinzufuegen}
            maxLength={4000}
            className="w-full rounded border border-slate-300 bg-white px-1.5 py-1 text-xs shadow-sm"
            data-notiz-eingabe
          />
          <div className={fehler ? "text-red-700" : "text-slate-400"}>{laeuft ? tx.speichert : (fehler ?? tx.hinweis)}</div>
        </div>
      ) : (
        schreiben && !neueste && <span className="text-slate-400 print:hidden">{tx.hinzufuegen}</span>
      )}
    </div>
  );
}
