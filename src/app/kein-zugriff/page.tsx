import Link from "next/link";
import { abmelden } from "@/app/aktionen";
import { texte } from "@/i18n";

/** Ziel, wenn selbst die Startseite des Benutzers gesperrt ist (kein Umleiten im Kreis). */
export default function KeinZugriff() {
  const t = texte();
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="max-w-md rounded-xl border border-slate-200 bg-white p-8 text-sm shadow-sm">
        <p>{t.rechte.keinZugriff}</p>
        <div className="mt-4 flex gap-4">
          <Link href="/" className="text-slate-600 underline">
            {t.rechte.zurStartseite}
          </Link>
          <form action={abmelden}>
            <button className="text-slate-600 underline">{t.konto.abmelden}</button>
          </form>
        </div>
      </div>
    </main>
  );
}
