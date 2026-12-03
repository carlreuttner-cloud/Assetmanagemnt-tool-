import type { Metadata } from "next";
import { texte } from "@/i18n";
import { cookies } from "next/headers";
import { alsFarbschema, designCss, FARBSCHEMA_COOKIE, farbschemaAttribut } from "@/lib/farben";
import "./globals.css";

const t = texte();

export const metadata: Metadata = {
  title: t.app.titel,
  description: "Verwaltung und Analyse von Immobilienportfolios",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Farbschema aus dem Cookie (spiegelt die Wahl des Benutzers), damit Scrollbalken und Überscrollen schon beim
  // ersten Bild passen; ohne Cookie „automatisch“ (nur CSS, kein Aufblitzen). Den Ausschlag geben App-Rahmen bzw. Anmeldeseite.
  const farbschema = alsFarbschema((await cookies()).get(FARBSCHEMA_COOKIE)?.value) ?? "AUTOMATISCH";
  return (
    <html lang="de" className="h-full antialiased" data-farbschema={farbschemaAttribut(farbschema)}>
      <head>
        {/* Farben aller Designs als CSS-Variablen aus src/lib/farben.ts */}
        <style dangerouslySetInnerHTML={{ __html: designCss() }} />
      </head>
      <body className="min-h-full bg-slate-50 text-slate-900">{children}</body>
    </html>
  );
}
