import { Karte, Seitenkopf } from "@/components/ui";
import { texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { formatierer } from "@/lib/format";
import { VERSICHERUNG_ARTEN } from "@/lib/versicherung";
import { formularOptionen } from "../optionen";
import { LEERE_POLICE, VersicherungFormular } from "../versicherung-formular";

export default async function NeueVersicherungSeite({ searchParams }: PageProps<"/versicherungen/neu">) {
  const kontext = await pruefeZugriff("haeuser", "schreiben");
  const t = texte(kontext.mandant.sprache);
  const sp = await searchParams;
  const opt = await formularOptionen(kontext);
  const haus = typeof sp.haus === "string" ? opt.haeuser.find((h) => h.id === sp.haus) : undefined;
  const art = VERSICHERUNG_ARTEN.find((a) => a === sp.art);
  return (
    <div className="max-w-4xl">
      <Seitenkopf titel={t.versicherungen.neu} zurueck={{ href: "/versicherungen", text: t.versicherungen.zurueck }} />
      <Karte>
        <p className="mb-4 text-sm text-slate-600">{t.versicherungen.neuHinweis}</p>
        <VersicherungFormular start={{ ...LEERE_POLICE, ...(art ? { art } : {}), hausId: haus?.id ?? null, gesellschaftId: null }} t={t} f={formatierer(kontext.mandant)} {...opt} />
      </Karte>
    </div>
  );
}
