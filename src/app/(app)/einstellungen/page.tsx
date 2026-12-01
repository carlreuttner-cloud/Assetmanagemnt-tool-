import { Formular } from "@/components/formular";
import { Auswahl, Felder, Karte, KnopfLink, Seitenkopf } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { zaehleNavigationswahl } from "@/lib/daten/navigationswahl";
import { NAVIGATIONSARTEN, NAVIGATION_STANDARD } from "@/lib/navigation";
import { zaehleDesignwahl } from "@/lib/daten/designwahl";
import { DESIGNS, DESIGN_STANDARD } from "@/lib/farben";
import { designVoreinstellungSpeichern, navigationVoreinstellungSpeichern } from "./aktionen";

export default async function EinstellungenSeite() {
  const kontext = await pruefeZugriff("benutzerverwaltung");
  const t = texte(kontext.mandant.sprache);
  const tn = t.navigationsart;
  const schreiben = darf(kontext.rechte, "benutzerverwaltung", "schreiben");
  const [wahl, designWahl] = await Promise.all([zaehleNavigationswahl(kontext), zaehleDesignwahl(kontext)]);
  const td = t.design;
  const designVoreinstellung = kontext.design?.voreinstellung ?? DESIGN_STANDARD;
  const designOptionen = DESIGNS.map((d) => ({ wert: d, text: td[d] }));
  const voreinstellung = kontext.navigation?.voreinstellung ?? NAVIGATION_STANDARD;
  const optionen = NAVIGATIONSARTEN.map((a) => ({ wert: a, text: tn[a] }));

  return (
    <div className="max-w-4xl space-y-6">
      <Seitenkopf titel={tn.titel} beschreibung={tn.beschreibung} />

      <Karte titel={tn.karte} einklappbar={false}>
        <ul className="-mt-2 mb-4 list-disc space-y-1 pl-5 text-sm text-slate-600">
          <li>{tn.beschreibungNEU}</li>
          <li>{tn.beschreibungKLASSISCH}</li>
        </ul>
        {schreiben ? (
          <Formular aktion={navigationVoreinstellungSpeichern} absenden={t.allgemein.speichern}>
            <Felder>
              <Auswahl name="navigation" label={tn.voreinstellung} optionen={optionen} wert={voreinstellung} pflicht hinweis={tn.voreinstellungHinweis} />
            </Felder>
          </Formular>
        ) : (
          <p className="text-sm text-slate-700" data-navigation-voreinstellung>
            {tn.voreinstellung}: <span className="font-medium">{tn[voreinstellung]}</span>
          </p>
        )}
        <p className="mt-3 text-xs text-slate-500">{fuelle(tn.eigeneWahl, wahl)}</p>
      </Karte>

      <Karte titel={td.karte} einklappbar={false}>
        <ul className="-mt-2 mb-4 list-disc space-y-1 pl-5 text-sm text-slate-600">
          <li>{td.beschreibungKLASSISCH}</li>
          <li>{td.beschreibungWARM}</li>
          <li>{td.beschreibungMODERN}</li>
        </ul>
        <p className="mb-4 text-sm text-slate-600">{td.gleich}</p>
        {schreiben ? (
          <Formular aktion={designVoreinstellungSpeichern} absenden={t.allgemein.speichern}>
            <Felder>
              <Auswahl name="design" label={td.voreinstellung} optionen={designOptionen} wert={designVoreinstellung} pflicht hinweis={td.voreinstellungHinweis} />
            </Felder>
          </Formular>
        ) : (
          <p className="text-sm text-slate-700" data-design-voreinstellung>
            {td.voreinstellung}: <span className="font-medium">{td[designVoreinstellung]}</span>
          </p>
        )}
        <p className="mt-3 text-xs text-slate-500">{fuelle(td.eigeneWahl, designWahl)}</p>
      </Karte>

      <Karte titel={tn.weitere} einklappbar={false}>
        <div className="flex flex-wrap gap-2">
          <KnopfLink href="/rechte/anmeldung">{t.navigation.anmeldung}</KnopfLink>
          <KnopfLink href="/rechte/branding">{t.navigation.branding}</KnopfLink>
          <KnopfLink href="/rechte/api-schluessel">{t.navigation.apiSchluessel}</KnopfLink>
          <KnopfLink href="/rechte/anmeldeprotokoll">{t.navigation.anmeldeprotokoll}</KnopfLink>
        </div>
      </Karte>
    </div>
  );
}
