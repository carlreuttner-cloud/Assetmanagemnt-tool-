import { Formular } from "@/components/formular";
import { Ankreuzfeld, Feld, Felder, Karte, Seitenkopf } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { MAX_LOGO_KB, MIN_KONTRAST, STANDARD_FARBE, kontrast } from "@/lib/branding";
import { ladeMarke } from "@/lib/daten/branding";
import { markeSpeichern } from "./aktionen";
import { DesignVorschau } from "@/components/design-vorschau";
import { designVorschauTexte } from "@/components/design-vorschau-texte";
import { markenAkzente } from "@/lib/design-marke";

export default async function BrandingSeite() {
  const kontext = await pruefeZugriff("benutzerverwaltung");
  const t = texte(kontext.mandant.sprache);
  const tb = t.branding;
  const marke = await ladeMarke(kontext);
  const eintrag = await kontext.db.mandantmarke.findFirst({ select: { anzeigename: true, farbe: true, fusszeile: true, logoName: true } });
  const farbe = marke.farbe ?? STANDARD_FARBE;
  const k = kontrast(farbe, "#ffffff").toFixed(1).replace(".", ",");
  const min = String(MIN_KONTRAST).replace(".", ",");
  const akzente = markenAkzente(marke.farbe);
  const vorschauTexte = designVorschauTexte(t);

  return (
    <div className="max-w-4xl space-y-6">
      <Seitenkopf titel={tb.titel} beschreibung={tb.beschreibung} zurueck={{ href: "/rechte", text: t.rechte.titel }} />

      <Karte titel={tb.vorschau}>
        <p className="-mt-2 mb-3 text-sm text-slate-600">{tb.vorschauText}</p>
        <div className="overflow-hidden rounded-md border border-slate-200">
          <div className="flex items-center gap-4 bg-white px-4 py-3" style={{ borderTop: `4px solid ${farbe}` }}>
            {marke.logoVersion && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/branding/logo?v=${marke.logoVersion}`} alt={tb.logoAktuell} className="h-9 w-auto max-w-40 object-contain" />
            )}
            <span className="text-lg font-semibold" style={{ color: farbe }}>
              {marke.name}
            </span>
          </div>
          {marke.fusszeile && <p className="border-t border-slate-100 bg-slate-50 px-4 py-2 text-xs text-slate-500">{marke.fusszeile}</p>}
        </div>
        <p className="mt-2 text-xs text-slate-500">{fuelle(tb.kontrast, { wert: k })}</p>
      </Karte>

      <Karte titel={tb.designs}>
        <p className="-mt-2 mb-3 text-sm text-slate-600">{tb.designsText}</p>
        {akzente.length === 0 ? (
          <p className="text-sm text-slate-600">{tb.keineFarbe}</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-3" data-marken-akzente>
            {akzente.map((a) => (
              <div key={a.design} className="space-y-2">
                <DesignVorschau design={a.design} texte={vorschauTexte[a.design]} />
                <p className="flex items-center gap-2 text-xs text-slate-600">
                  <span aria-hidden className="inline-block size-3 rounded-sm" style={{ background: a.farbe }} />
                  {fuelle(tb.verwendet, { farbe: a.farbe })}
                </p>
                {a.angepasst && (
                  <p className="rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-xs text-amber-900" data-marke-angepasst>
                    {fuelle(tb.angepasst, { wunsch: a.wunsch, farbe: a.farbe })}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </Karte>

      <Karte titel={tb.einstellungen}>
        <Formular aktion={markeSpeichern} absenden={tb.speichern}>
          <Felder>
            <Feld name="anzeigename" label={tb.anzeigename} wert={eintrag?.anzeigename ?? ""} platzhalter={tb.anzeigenamePlatzhalter} />
            <Feld name="fusszeile" label={tb.fusszeile} wert={eintrag?.fusszeile ?? ""} platzhalter={tb.fusszeilePlatzhalter} />
          </Felder>
          <div className="mt-4 space-y-2">
            <Ankreuzfeld name="eigeneFarbe" label={tb.eigeneFarbe} wert={!!eintrag?.farbe} />
            <Felder>
              <Feld name="farbe" label={tb.farbe} typ="color" wert={eintrag?.farbe ?? STANDARD_FARBE} />
            </Felder>
            <p className="text-xs text-slate-500">{fuelle(tb.farbeHinweis, { min })}</p>
          </div>
          <div className="mt-4 space-y-2">
            <p className="text-sm text-slate-700">
              {tb.logoAktuell}: {eintrag?.logoName ?? tb.keinLogo}
            </p>
            <Felder>
              <Feld name="logo" label={fuelle(tb.logo, { kb: MAX_LOGO_KB })} typ="file" accept="image/png,image/jpeg" />
            </Felder>
            {eintrag?.logoName && <Ankreuzfeld name="logoEntfernen" label={tb.logoEntfernen} />}
          </div>
        </Formular>
        <p className="mt-4 text-xs text-slate-500">{tb.hinweisBriefe}</p>
      </Karte>
    </div>
  );
}
