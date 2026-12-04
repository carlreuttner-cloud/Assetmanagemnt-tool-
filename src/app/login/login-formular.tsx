"use client";

import { useActionState, useState, type KeyboardEvent } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { anmelden, type AnmeldeStatus } from "@/app/aktionen";

type Texte = { email: string; passwort: string; absenden: string; laeuft: string; zeigen: string; verbergen: string; feststelltaste: string };

const FELD =
  "mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-500 focus:border-knopf focus:outline-none focus:ring-2 focus:ring-knopf/25 aria-[invalid=true]:border-red-500";

/**
 * Anmeldeformular. Die Texte kommen von der Seite (Server), damit das Wörterbuch nicht im Browser-Paket
 * der Anmeldung landet. Die Anmeldung selbst (Server-Aktion `anmelden`) ist unverändert.
 */
export function LoginFormular({ texte: t }: { texte: Texte }) {
  const [status, aktion, laeuft] = useActionState<AnmeldeStatus, FormData>(anmelden, {});
  // E-Mail als gesteuertes Feld, damit sie nach einer fehlgeschlagenen Anmeldung stehen bleibt
  const [email, setEmail] = useState("");
  const [sichtbar, setSichtbar] = useState(false);
  const [gross, setGross] = useState(false);
  const pruefeGross = (e: KeyboardEvent<HTMLInputElement>) => setGross(e.getModifierState?.("CapsLock") ?? false);
  const fehlerId = "anmelde-fehler";

  return (
    <form action={aktion} className="mt-8 space-y-5" data-anmeldeformular>
      <label className="block">
        <span className="text-sm font-medium text-slate-800">{t.email}</span>
        <input
          name="email"
          type="email"
          autoComplete="username"
          autoFocus
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          aria-invalid={status.fehler ? true : undefined}
          aria-describedby={status.fehler ? fehlerId : undefined}
          className={FELD}
        />
      </label>
      <div>
        <label htmlFor="anmelde-passwort" className="text-sm font-medium text-slate-800">
          {t.passwort}
        </label>
        <div className="relative">
          <input
            id="anmelde-passwort"
            name="passwort"
            type={sichtbar ? "text" : "password"}
            autoComplete="current-password"
            required
            onKeyDown={pruefeGross}
            onKeyUp={pruefeGross}
            onBlur={() => setGross(false)}
            aria-invalid={status.fehler ? true : undefined}
            aria-describedby={[status.fehler ? fehlerId : "", gross ? "anmelde-gross" : ""].filter(Boolean).join(" ") || undefined}
            className={`${FELD} pr-12`}
          />
          <button
            type="button"
            onClick={() => setSichtbar((s) => !s)}
            aria-pressed={sichtbar}
            aria-label={sichtbar ? t.verbergen : t.zeigen}
            title={sichtbar ? t.verbergen : t.zeigen}
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-slate-500 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-knopf"
            data-passwort-zeigen
          >
            {sichtbar ? <EyeOff aria-hidden className="size-5" /> : <Eye aria-hidden className="size-5" />}
          </button>
        </div>
        <div aria-live="polite">
          {gross && (
            <p id="anmelde-gross" className="mt-1.5 text-sm text-amber-800" data-feststelltaste>
              {t.feststelltaste}
            </p>
          )}
        </div>
      </div>
      <div aria-live="assertive">
        {status.fehler && (
          <p id={fehlerId} role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800" data-anmelde-fehler>
            {status.fehler}
          </p>
        )}
      </div>
      <button
        type="submit"
        disabled={laeuft}
        aria-busy={laeuft}
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-knopf px-4 py-2.5 text-base font-medium text-knopf-text hover:bg-knopf-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-knopf disabled:cursor-wait disabled:opacity-70"
      >
        {laeuft && <Loader2 aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />}
        {laeuft ? t.laeuft : t.absenden}
      </button>
    </form>
  );
}
