import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { Calculator, FileUp, ShieldCheck } from "lucide-react";
import { auth } from "@/auth";
import { MANDANT_COOKIE, SITZUNG_BEENDEN } from "@/lib/auth/kontext";
import { basisDb } from "@/lib/db/client";
import { fuelle, texte } from "@/i18n";
import { ssoAnmelden } from "@/app/aktionen";
import { konfigurierteAnbieter } from "@/lib/auth/sso";
import { alsFarbschema, designAttribut, FARBSCHEMA_COOKIE, farbschemaAttribut, wirksamesDesign, type Design } from "@/lib/farben";
import { markenAkzente, markenCss } from "@/lib/design-marke";
import { lese } from "@/lib/dateispeicher";
import { LoginFormular } from "./login-formular";
import { MarkenBild } from "./marken-bild";

const SYMBOLE = [FileUp, Calculator, ShieldCheck];

/**
 * Design der Anmeldeseite: Voreinstellung des zuletzt gewählten Mandanten (Cookie, falls noch vorhanden),
 * sonst des einzigen Mandanten der Installation, sonst Klassisch. Es wird nur die Design-Art gelesen.
 */
async function anmeldeDesign(): Promise<{ design: Design; mandantId: string | null }> {
  const gewuenscht = (await cookies()).get(MANDANT_COOKIE)?.value;
  if (gewuenscht) {
    const m = await basisDb.mandant.findUnique({ where: { id: gewuenscht }, select: { id: true, design: true } });
    if (m) return { design: wirksamesDesign(null, m.design), mandantId: m.id };
  }
  const einzige = await basisDb.mandant.findMany({ select: { id: true, design: true }, take: 2 });
  return einzige.length === 1 ? { design: wirksamesDesign(null, einzige[0].design), mandantId: einzige[0].id } : { design: wirksamesDesign(null, null), mandantId: null };
}

/**
 * Branding desselben Mandanten für die Anmeldeseite: Logo (als data-URL eingebettet, damit dafür keine
 * öffentliche Route nötig ist) und eigene Akzentfarbe. Ohne Mandant (mehrere, kein Cookie) neutral.
 */
async function anmeldeMarke(mandantId: string | null) {
  if (!mandantId) return { logo: null, farbe: null, name: null };
  const m = await basisDb.mandantmarke.findUnique({ where: { mandantId }, select: { farbe: true, logoPfad: true, logoMime: true, anzeigename: true } });
  let logo: string | null = null;
  if (m?.logoPfad && (m.logoMime === "image/png" || m.logoMime === "image/jpeg")) {
    const daten = await lese(m.logoPfad).catch(() => null);
    if (daten) logo = `data:${m.logoMime};base64,${Buffer.from(daten).toString("base64")}`;
  }
  return { logo, farbe: m?.farbe ?? null, name: m?.anzeigename ?? null };
}

export default async function LoginSeite({ searchParams }: PageProps<"/login">) {
  const session = await auth();
  const benutzerId = session?.user?.id;
  if (benutzerId) {
    // Nur weiterleiten, wenn der Benutzer der Sitzung noch existiert und aktiv ist
    const benutzer = await basisDb.benutzer.findUnique({ where: { id: benutzerId }, select: { aktiv: true } });
    redirect(benutzer?.aktiv ? "/" : SITZUNG_BEENDEN);
  }
  const t = texte();
  const tl = t.login;
  const sp = await searchParams;
  const abgelaufen = sp.sitzung === "abgelaufen";
  const fehler = typeof sp.error === "string" ? sp.error : null;
  const anbieter = konfigurierteAnbieter();
  const { design, mandantId } = await anmeldeDesign();
  const marke = await anmeldeMarke(mandantId);
  const markenStil = markenCss(markenAkzente(marke.farbe), "[data-anmeldeseite]", markenAkzente(marke.farbe, "dunkel"));
  // Farbschema: zuletzt gewähltes (Cookie), sonst wie das Betriebssystem
  const farbschema = alsFarbschema((await cookies()).get(FARBSCHEMA_COOKIE)?.value) ?? "AUTOMATISCH";

  return (
    <main data-design={designAttribut(design)} data-farbschema={farbschemaAttribut(farbschema)} className="flex min-h-screen flex-col bg-seite lg:flex-row" data-anmeldeseite>
      {markenStil && <style>{markenStil}</style>}
      {/* Markenfläche: unter 1024 px ein schmales Band über dem Formular, darüber links ca. 55 % */}
      <section className="relative overflow-hidden bg-leiste text-white lg:flex lg:w-[55%] lg:flex-col" aria-label={t.app.titel} data-marke data-leiste>
        <div aria-hidden className="pointer-events-none absolute inset-0" style={{ backgroundImage: "radial-gradient(120% 90% at 0% 0%, color-mix(in srgb, var(--color-knopf) 45%, transparent), transparent 60%)" }} />
        <MarkenBild />
        {/* feines Raster über die ganze Fläche */}
        <div aria-hidden className="pointer-events-none absolute inset-0 hidden lg:block" style={{ backgroundImage: "linear-gradient(color-mix(in srgb, var(--color-white) 6%, transparent) 1px, transparent 1px), linear-gradient(90deg, color-mix(in srgb, var(--color-white) 6%, transparent) 1px, transparent 1px)", backgroundSize: "48px 48px" }} />
        <div className="relative px-6 py-5 sm:px-10 lg:px-14 lg:pt-14">
          {marke.logo && (
            <div className="mb-4 inline-block rounded-md bg-white px-3 py-2 lg:mb-8" data-anmelde-logo>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={marke.logo} alt={marke.name ?? ""} className="h-8 w-auto max-w-48 object-contain lg:h-10" />
            </div>
          )}
          <p className="text-lg font-semibold tracking-tight lg:text-2xl">{t.app.titel}</p>
          <p className="mt-1 max-w-xl text-sm text-white/80 lg:mt-6 lg:text-3xl lg:font-semibold lg:leading-tight lg:text-white">{tl.markeSatz}</p>
        </div>
        <ul className="relative hidden space-y-6 px-14 pt-12 pb-16 lg:block">
          {tl.vorteile.map((v, i) => {
            const Symbol = SYMBOLE[i];
            return (
              <li key={v.titel} className="flex max-w-lg gap-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-white/10 ring-1 ring-white/20">
                  <Symbol aria-hidden className="size-5" />
                </span>
                <span>
                  <span className="block font-medium">{v.titel}</span>
                  <span className="mt-0.5 block text-sm text-white/75">{v.text}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="flex flex-1 items-start justify-center px-4 py-10 sm:items-center lg:px-10">
        <div className="w-full max-w-md">
          <h1 className="text-2xl font-semibold text-slate-900">{tl.willkommen}</h1>
          <p className="mt-1 text-base text-slate-600">{tl.untertitel}</p>
          {abgelaufen && <p className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" data-sitzung-abgelaufen>{tl.sitzungAbgelaufen}</p>}
          {fehler && (
            <p role="alert" className="mt-6 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" data-sso-fehler>
              {fehler === "AccessDenied" ? tl.ssoAbgelehnt : tl.ssoFehler}
            </p>
          )}
          <LoginFormular
            texte={{ email: tl.email, passwort: tl.passwort, absenden: tl.absenden, laeuft: tl.laeuft, zeigen: tl.passwortZeigen, verbergen: tl.passwortVerbergen, feststelltaste: tl.feststelltaste }}
          />
          {anbieter.length > 0 && (
            <div className="mt-8">
              <p className="border-t border-slate-200 pt-6 text-sm text-slate-600">{tl.ssoHinweis}</p>
              <div className="mt-3 space-y-2">
                {anbieter.map((a) => (
                  <form key={a.id} action={ssoAnmelden.bind(null, a.id)}>
                    <button type="submit" className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-base font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-knopf" data-sso={a.id}>
                      {fuelle(tl.ssoMit, { anbieter: a.name })}
                    </button>
                  </form>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
