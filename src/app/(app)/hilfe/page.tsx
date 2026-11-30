import Link from "next/link";
import { Karte, Seitenkopf, knopfKlasse } from "@/components/ui";
import { texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";

/** Hilfe: Funktionsübersicht als PDF, Glossar und die fünf Grundgedanken der App. */
export default async function HilfeSeite() {
  const kontext = await pruefeZugriff("uebersicht");
  const t = texte(kontext.mandant.sprache);
  const th = t.hilfe;
  return (
    <div className="max-w-4xl space-y-6">
      <Seitenkopf titel={t.navigation.hilfe} beschreibung={t.seiten.hilfe} />
      <Karte titel={th.uebersichtTitel}>
        <p className="mb-4 text-sm text-slate-600">{th.uebersichtText}</p>
        <a href="/api/hilfe/funktionsuebersicht" target="_blank" rel="noopener" className={knopfKlasse("primaer")} data-funktionsuebersicht>
          {th.uebersichtOeffnen}
        </a>
      </Karte>
      <Karte titel={th.vorteileTitel}>
        <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-700">
          {th.vorteile.map((v) => (
            <li key={v.titel}>
              <span className="font-medium">{v.titel}</span> {v.text}
            </li>
          ))}
        </ol>
      </Karte>
      <Karte titel={th.weiterTitel}>
        <ul className="space-y-2 text-sm">
          <li>
            <Link href="/glossar" className="font-medium text-teal-700 hover:underline">{t.navigation.glossar}</Link>
            <span className="text-slate-600">: {th.glossarText}</span>
          </li>
          <li>
            <Link href="/fehlende-daten" className="font-medium text-teal-700 hover:underline">{t.navigation.fehlendeDaten}</Link>
            <span className="text-slate-600">: {th.fehlendText}</span>
          </li>
          <li>
            <Link href="/auswertungen" className="font-medium text-teal-700 hover:underline">{t.navigation.auswertungen}</Link>
            <span className="text-slate-600">: {th.auswertungenText}</span>
          </li>
        </ul>
        <p className="mt-4 text-sm text-slate-600">{th.symbole}</p>
      </Karte>
    </div>
  );
}
