"use client";

import { Paperclip, FolderOpen, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type DragEvent } from "react";
import { knopfKlasse } from "@/components/klassen";
import { fuelle } from "@/i18n/fuelle";
import { dateienEinspielen, sitzungBeginnen } from "@/app/(app)/einspielen/aktionen";

type Texte = {
  platzhalter: string;
  ablage: string;
  ablageAktiv: string;
  formate: string;
  dateien: string;
  ordner: string;
  senden: string;
  fragen: string;
  laeuft: string;
  entfernen: string;
  hinweisRegel: string;
  zuGross: string;
  neu: string;
};

/** Höchstens so viel je Anfrage (das Limit der Server-Aktionen liegt etwas darüber). */
const PAKET_BYTES = 24 * 1024 * 1024;

/** Liest abgelegte Ordner rekursiv (Chrome, Edge, Firefox, Safari: `webkitGetAsEntry`). */
async function dateienAus(e: DragEvent): Promise<File[]> {
  type Eintrag = { isFile: boolean; isDirectory: boolean; file?: (ok: (f: File) => void, fehler: () => void) => void; createReader?: () => { readEntries: (ok: (e: Eintrag[]) => void, fehler: () => void) => void } };
  const eintraege = Array.from(e.dataTransfer.items).flatMap((i) => {
    const x = (i as unknown as { webkitGetAsEntry?: () => unknown }).webkitGetAsEntry?.();
    return x ? [x as Eintrag] : [];
  });
  if (eintraege.length === 0) return Array.from(e.dataTransfer.files);
  const dateien: File[] = [];
  const lies = async (x: Eintrag): Promise<void> => {
    if (dateien.length >= 200) return;
    if (x.isFile && x.file) {
      const f = await new Promise<File | null>((ok) => x.file!(ok, () => ok(null)));
      if (f) dateien.push(f);
    } else if (x.isDirectory && x.createReader) {
      const leser = x.createReader();
      for (;;) {
        const teil = await new Promise<Eintrag[]>((ok) => leser.readEntries(ok, () => ok([])));
        if (teil.length === 0) break;
        for (const y of teil) await lies(y);
      }
    }
  };
  for (const x of eintraege) await lies(x);
  return dateien;
}

/**
 * Eingabe des Fensters „Daten einspielen“: Textfeld (Hinweis oder Frage), große Ablagefläche für Dateien und
 * Ordner, Büroklammer und Einfügen aus der Zwischenablage. Gesendet wird in Paketen; gespeichert wird dabei
 * nichts außer den abgelegten Dateien, die Vorschläge erscheinen danach als Karten.
 */
export function EinspielEingabe({ sitzungId, objektArt, objektId, maxMb, texte: tx }: { sitzungId: string | null; objektArt: string | null; objektId: string | null; maxMb: number; texte: Texte }) {
  const router = useRouter();
  const pfad = usePathname();
  const sp = useSearchParams();
  const [dateien, setDateien] = useState<File[]>([]);
  const [hinweis, setHinweis] = useState("");
  const [darueber, setDarueber] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const [laeuft, starte] = useTransition();
  const feld = useRef<HTMLInputElement>(null);
  const ordner = useRef<HTMLInputElement>(null);
  const ende = useRef<HTMLDivElement>(null);

  // Wie in einem Chat: beim Öffnen und nach jedem Einspielen ans Ende (zur Eingabe) rollen
  useEffect(() => {
    ende.current?.scrollIntoView({ block: "nearest" });
  }, [sitzungId]);

  const nimm = (neue: File[]) => {
    const zuGross = neue.find((f) => f.size > maxMb * 1024 * 1024);
    setFehler(zuGross ? fuelle(tx.zuGross, { datei: zuGross.name, mb: maxMb }) : null);
    setDateien((alt) => [...alt, ...neue.filter((f) => f.size > 0 && f.size <= maxMb * 1024 * 1024)]);
  };

  const zeige = (id: string | undefined) => {
    if (id && id !== sp.get("sitzung")) {
      const p = new URLSearchParams(sp.toString());
      p.set("sitzung", id);
      router.replace(`${pfad}?${p.toString()}`);
    } else router.refresh();
  };

  const sende = () =>
    starte(async () => {
      setFehler(null);
      const pakete: File[][] = [];
      let groesse = 0;
      for (const f of dateien) {
        if (pakete.length === 0 || groesse + f.size > PAKET_BYTES) {
          pakete.push([]);
          groesse = 0;
        }
        pakete[pakete.length - 1].push(f);
        groesse += f.size;
      }
      if (pakete.length === 0) pakete.push([]);
      let sitzung = sitzungId;
      for (const [i, paket] of pakete.entries()) {
        const fd = new FormData();
        if (sitzung) fd.set("sitzung", sitzung);
        if (objektArt && objektId) {
          fd.set("objektArt", objektArt);
          fd.set("objektId", objektId);
        }
        if (hinweis.trim() && i === 0) fd.set("hinweis", hinweis.trim());
        for (const f of paket) fd.append("dateien", f, f.name);
        const r = await dateienEinspielen({}, fd);
        if (r.fehler) {
          setFehler(r.fehler);
          setDateien(pakete.slice(i).flat());
          zeige(sitzung ?? undefined);
          return;
        }
        sitzung = r.sitzungId ?? sitzung;
      }
      setDateien([]);
      setHinweis("");
      zeige(sitzung ?? undefined);
    });

  const neu = () =>
    starte(async () => {
      const r = await sitzungBeginnen(objektArt, objektId);
      if (r.fehler) setFehler(r.fehler);
      else zeige(r.sitzungId);
    });

  return (
    <div
      ref={ende}
      className={`rounded-xl border-2 border-dashed p-4 transition-colors ${darueber ? "border-teal-600 bg-teal-50" : "border-slate-300 bg-white"}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDarueber(true);
      }}
      onDragLeave={() => setDarueber(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDarueber(false);
        void dateienAus(e).then(nimm);
      }}
      onPaste={(e) => {
        const f = Array.from(e.clipboardData.files);
        if (f.length > 0) {
          e.preventDefault();
          nimm(f);
        }
      }}
      data-einspiel-eingabe
      data-nicht-drucken
    >
      <p className="text-center text-sm font-medium text-slate-700">{darueber ? tx.ablageAktiv : tx.ablage}</p>
      <p className="mt-1 text-center text-xs text-slate-500">{tx.formate}</p>
      {dateien.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2" data-einspiel-dateien>
          {dateien.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center gap-1.5 rounded-md bg-slate-100 px-2 py-1 text-xs text-slate-800 ring-1 ring-slate-200">
              <span className="max-w-[16rem] truncate" title={f.name}>
                {f.name}
              </span>
              <span className="text-slate-500">{f.size >= 1024 * 1024 ? `${(f.size / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(f.size / 1024))} KB`}</span>
              <button type="button" onClick={() => setDateien((alt) => alt.filter((_, j) => j !== i))} aria-label={`${f.name} ${tx.entfernen}`} className="rounded p-0.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900">
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex items-end gap-2">
        <button type="button" onClick={() => feld.current?.click()} title={tx.dateien} aria-label={tx.dateien} className="rounded-md p-2 text-slate-600 ring-1 ring-inset ring-slate-300 hover:bg-slate-50">
          <Paperclip className="h-4 w-4" aria-hidden />
        </button>
        <button type="button" onClick={() => ordner.current?.click()} title={tx.ordner} aria-label={tx.ordner} className="rounded-md p-2 text-slate-600 ring-1 ring-inset ring-slate-300 hover:bg-slate-50">
          <FolderOpen className="h-4 w-4" aria-hidden />
        </button>
        <input
          ref={feld}
          type="file"
          multiple
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            nimm(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
          data-einspiel-datei
        />
        <input
          ref={(el) => {
            ordner.current = el;
            el?.setAttribute("webkitdirectory", "");
          }}
          type="file"
          multiple
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            nimm(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
        <textarea
          value={hinweis}
          onChange={(e) => setHinweis(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && (dateien.length > 0 || hinweis.trim())) {
              e.preventDefault();
              sende();
            }
          }}
          rows={2}
          maxLength={4000}
          placeholder={tx.platzhalter}
          aria-label={tx.platzhalter}
          className="min-h-[2.75rem] flex-1 resize-y rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
          data-einspiel-hinweis
        />
        <button type="button" onClick={sende} disabled={laeuft || (dateien.length === 0 && !hinweis.trim())} className={knopfKlasse("primaer")} data-einspiel-senden>
          {laeuft ? tx.laeuft : dateien.length > 0 ? tx.senden : tx.fragen}
        </button>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500">{tx.hinweisRegel}</p>
        <button type="button" onClick={neu} disabled={laeuft} className="text-xs text-slate-600 underline hover:text-slate-900">
          {tx.neu}
        </button>
      </div>
      {fehler && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {fehler}
        </p>
      )}
    </div>
  );
}
