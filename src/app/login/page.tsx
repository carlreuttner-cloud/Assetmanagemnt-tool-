import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { SITZUNG_BEENDEN } from "@/lib/auth/kontext";
import { basisDb } from "@/lib/db/client";
import { fuelle, texte } from "@/i18n";
import { ssoAnmelden } from "@/app/aktionen";
import { konfigurierteAnbieter } from "@/lib/auth/sso";
import { LoginFormular } from "./login-formular";

export default async function LoginSeite({ searchParams }: PageProps<"/login">) {
  const session = await auth();
  const benutzerId = session?.user?.id;
  if (benutzerId) {
    // Nur weiterleiten, wenn der Benutzer der Sitzung noch existiert und aktiv ist
    const benutzer = await basisDb.benutzer.findUnique({ where: { id: benutzerId }, select: { aktiv: true } });
    redirect(benutzer?.aktiv ? "/" : SITZUNG_BEENDEN);
  }
  const t = texte();
  const sp = await searchParams;
  const abgelaufen = sp.sitzung === "abgelaufen";
  const fehler = typeof sp.error === "string" ? sp.error : null;
  const anbieter = konfigurierteAnbieter();

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-xl font-semibold">{t.app.titel}</h1>
        <p className="mt-1 text-sm text-slate-500">{t.login.titel}</p>
        {abgelaufen && <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{t.login.sitzungAbgelaufen}</p>}
        {fehler && (
          <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800" data-sso-fehler>
            {fehler === "AccessDenied" ? t.login.ssoAbgelehnt : t.login.ssoFehler}
          </p>
        )}
        <LoginFormular texte={{ email: t.login.email, passwort: t.login.passwort, absenden: t.login.absenden }} />
        {anbieter.length > 0 && (
          <div className="mt-6 space-y-2 border-t border-slate-100 pt-4">
            <p className="text-xs text-slate-500">{t.login.ssoHinweis}</p>
            {anbieter.map((a) => (
              <form key={a.id} action={ssoAnmelden.bind(null, a.id)}>
                <button type="submit" className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50" data-sso={a.id}>
                  {fuelle(t.login.ssoMit, { anbieter: a.name })}
                </button>
              </form>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
