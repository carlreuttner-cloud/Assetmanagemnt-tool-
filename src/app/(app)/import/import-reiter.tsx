import { Reiter } from "@/components/ui";
import type { Texte } from "@/i18n";
import type { Kontext } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";

/** Reiterzeile im Bereich „Dateien und Importe“: Mieterliste, Kreditbuchungen, Dokumente (je nach Recht). */
export function ImportReiter({ kontext, t, aktiv }: { kontext: Kontext; t: Texte; aktiv: "mieter" | "kredite" | "kontoauszuege" | "datev" | "leerstand" | "dokumente" }) {
  const r = kontext.rechte;
  const eintraege = [
    ...(darf(r, "import", "schreiben") ? [{ href: "/import", text: t.importe.mieterliste, aktiv: aktiv === "mieter" }] : []),
    ...(darf(r, "import", "schreiben") ? [{ href: "/import?art=leerstand", text: t.leerstandImport.reiter, aktiv: aktiv === "leerstand" }] : []),
    ...(darf(r, "import", "schreiben") && darf(r, "gesellschaften", "schreiben")
      ? [
          { href: "/import?art=kredite", text: t.importe.kreditbuchungen, aktiv: aktiv === "kredite" },
          { href: "/import?art=kontoauszuege", text: t.kontoauszuege.reiter, aktiv: aktiv === "kontoauszuege" },
        ]
      : []),
    ...(darf(r, "import", "schreiben") && darf(r, "gesellschaften", "schreiben")
      ? [{ href: "/import?art=datev", text: t.datev.reiter, aktiv: aktiv === "datev" }]
      : []),
    ...(darf(r, "dokumente") ? [{ href: "/import/dokumente", text: t.dateien.reiter, aktiv: aktiv === "dokumente" }] : []),
  ];
  if (eintraege.length < 2) return null;
  return <Reiter eintraege={eintraege} />;
}
