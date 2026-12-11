import { GesellschaftenTabelle } from "@/components/gesellschaften-tabelle";
import { KnopfLink, Seitenkopf } from "@/components/ui";
import { texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { ladePortfolioGruppen } from "@/lib/daten/gesellschaften";
import { bearbeitenFuer } from "@/lib/daten/bearbeiten";
import { ladeAmpel } from "@/lib/daten/warnungen";
import { formatierer } from "@/lib/format";
import { ExportDaten } from "@/components/export-daten";
import { exportGesellschaften } from "@/lib/export/seiten/bestand";
import { exportKopf } from "@/lib/export/seiten/kopf";

/** Alle Gesellschaften als eine Liste; die Gruppierung nach Portfolio steht unter "Portfolios". */
export default async function GesellschaftenSeite() {
  const kontext = await pruefeZugriff("gesellschaften");
  const t = texte(kontext.mandant.sprache);
  const f = formatierer(kontext.mandant);
  const { stichtag, gruppen, gesamt, gesamtZeilen, grundlage } = await ladePortfolioGruppen(kontext, { bereich: true });
  const ampel = await ladeAmpel(kontext, stichtag, grundlage);
  const schreiben = darf(kontext.rechte, "gesellschaften", "schreiben");
  const bearbeiten = await bearbeitenFuer(kontext, "Gesellschaft", gesamtZeilen.map((z) => z.id));
  const mitPortfolios = gruppen.some((g) => g.portfolio !== null && g.zeilen.length > 0);

  return (
    <div className="space-y-6">
      <ExportDaten
        modell={() =>
          exportGesellschaften(
          gesamtZeilen.map((z) => ({ name: z.name, k: z.k, extra: { kredite: z.kredite }, herleitung: [z.rechtsform ?? "", z.portfolio?.name ?? ""].filter(Boolean).join(" · ") })),
          exportKopf(kontext),
          t,
          f,
        )}
      />
      <Seitenkopf
        titel={t.gesellschaften.titel}
        beschreibung={t.seiten.gesellschaften}
        aktionen={
          schreiben && (
            <KnopfLink href="/gesellschaften/neu" art="primaer">
              {t.gesellschaften.neu}
            </KnopfLink>
          )
        }
      />
      <div className="rounded-xl border border-slate-200 bg-white">
        <GesellschaftenTabelle zeilen={gesamtZeilen} summe={gesamt} summeText={t.gesellschaften.summePortfolio} t={t} f={f} stichtag={stichtag} mitPortfolio={mitPortfolios} ampel={ampel} bearbeiten={bearbeiten} />
      </div>
    </div>
  );
}
