import type { Texte } from "@/i18n";
import type { Stufe } from "@/lib/auth/rechte";
import { benutzerBereichSchalten, gruppeBereichSchalten } from "./aktionen";

const STUFE_FARBE: Record<Stufe, string> = {
  aus: "bg-white text-slate-400 ring-slate-200",
  lesen: "bg-sky-50 text-sky-800 ring-sky-200",
  schreiben: "bg-emerald-50 text-emerald-800 ring-emerald-300",
};

/** Ein Schalter in der Rechte-Tabelle; jeder Klick schaltet auf dem Server weiter (ohne JavaScript). */
function Schalter({
  aktion,
  felder,
  stufe,
  titel,
  einzel,
  text,
  aktiv = true,
}: {
  aktion: (fd: FormData) => Promise<void>;
  felder: Record<string, string>;
  stufe: Stufe;
  titel: string;
  einzel?: boolean;
  text: string;
  aktiv?: boolean;
}) {
  return (
    <form action={aktion} className="inline">
      {Object.entries(felder).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <button
        type="submit"
        disabled={!aktiv}
        title={titel}
        aria-label={titel}
        data-stufe={stufe}
        data-einzel={einzel ? "ja" : undefined}
        className={`inline-flex h-7 min-w-9 items-center justify-center rounded-md px-1.5 text-xs font-semibold ring-1 ring-inset disabled:cursor-not-allowed disabled:opacity-60 ${STUFE_FARBE[stufe]} ${
          einzel ? "outline-2 outline-offset-1 outline-amber-500" : ""
        }`}
      >
        {text}
      </button>
    </form>
  );
}

export function GruppenZelle({ gruppeId, bereich, stufe, t, name }: { gruppeId: string; bereich: string; stufe: Stufe; t: Texte; name: string }) {
  const tr = t.rechte;
  return (
    <Schalter
      aktion={gruppeBereichSchalten}
      felder={{ gruppeId, bereich }}
      stufe={stufe}
      titel={`${name}: ${tr.stufen[stufe]}`}
      text={tr.stufeKurz[stufe]}
    />
  );
}

export function DetailsZelle({
  felder,
  an,
  einzel,
  t,
  name,
  benutzer,
  aktiv,
}: {
  felder: Record<string, string>;
  an: boolean;
  einzel?: boolean;
  t: Texte;
  name: string;
  benutzer?: boolean;
  aktiv?: boolean;
}) {
  const tr = t.rechte;
  return (
    <Schalter
      aktion={benutzer ? benutzerBereichSchalten : gruppeBereichSchalten}
      felder={{ ...felder, bereich: "details" }}
      stufe={an ? "lesen" : "aus"}
      titel={`${name}: ${tr.details} ${an ? tr.an : tr.stufen.aus}${einzel ? ` (${tr.ueberschrieben})` : ""}`}
      text={an ? tr.an : tr.stufeKurz.aus}
      einzel={einzel}
      aktiv={aktiv}
    />
  );
}

export function BenutzerZelle({
  mitgliedschaftId,
  bereich,
  stufe,
  einzel,
  t,
  name,
  aktiv,
}: {
  mitgliedschaftId: string;
  bereich: string;
  stufe: Stufe;
  einzel: boolean;
  t: Texte;
  name: string;
  aktiv: boolean;
}) {
  const tr = t.rechte;
  return (
    <Schalter
      aktion={benutzerBereichSchalten}
      felder={{ mitgliedschaftId, bereich }}
      stufe={stufe}
      titel={`${name}: ${tr.stufen[stufe]}${einzel ? ` (${tr.ueberschrieben})` : ` (${tr.wieGruppe})`}`}
      text={tr.stufeKurz[stufe]}
      einzel={einzel}
      aktiv={aktiv}
    />
  );
}
