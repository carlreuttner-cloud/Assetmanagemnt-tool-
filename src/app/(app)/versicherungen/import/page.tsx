import Link from "next/link";
import { Karte, KnopfLink, Seitenkopf } from "@/components/ui";
import { texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { VersicherungImportFormular } from "./import-formular";

export default async function VersicherungImportSeite() {
  const kontext = await pruefeZugriff("haeuser", "schreiben");
  const t = texte(kontext.mandant.sprache);
  const tv = t.versicherungen;
  const ti = tv.import;
  return (
    <div className="max-w-6xl space-y-6">
      <Seitenkopf titel={ti.titel} beschreibung={ti.beschreibung} zurueck={{ href: "/versicherungen", text: tv.zurueck }} />
      <Karte titel={ti.vorlage} einklappbar={false}>
        <div className="flex flex-wrap items-center gap-3">
          <a href="/api/versicherungen/vorlage" className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50" data-vorlage>
            ⤓ {ti.vorlage}
          </a>
          <span className="text-xs text-slate-500">{ti.hinweisZeile}</span>
        </div>
      </Karte>
      <Karte titel={ti.datei} einklappbar={false}>
        <VersicherungImportFormular
          t={{
            datei: ti.datei,
            pruefen: ti.pruefen,
            uebernehmen: ti.uebernehmen,
            zeile: ti.zeile,
            haus: tv.spalten.haus,
            gesellschaft: tv.spalten.gesellschaft,
            art: tv.spalten.art,
            versicherer: tv.spalten.versicherer,
            ablauf: tv.spalten.ablauf,
            praemie: tv.spalten.praemie,
            fehler: ti.fehler,
            ok: ti.ok,
            gesamt: ti.gesamt,
            fehlerZeilen: ti.fehlerZeilen,
            laeuft: ti.laeuft,
            status: ti.status,
            statusNamen: ti.statusNamen,
            aendert: ti.aendert,
            zusammenfassung: ti.zusammenfassung,
            nichtsZuTun: ti.nichtsZuTun,
            doppelt: t.importprotokoll.doppelt,
            doppeltLink: t.importprotokoll.doppeltLink,
            doppeltBestaetigung: t.importprotokoll.doppeltBestaetigung,
            protokollLink: t.importprotokoll.protokollLink,
          }}
        />
      </Karte>
      <Karte titel={tv.importLink} einklappbar={false}>
        <p className="mb-3 text-sm text-slate-600">{ti.kiHinweis}</p>
        <KnopfLink href="/import/dokumente">{tv.importLink}</KnopfLink>{" "}
        <Link href="/versicherungen" className="ml-2 text-sm text-slate-600 hover:underline">
          {tv.zurueck}
        </Link>
      </Karte>
    </div>
  );
}
