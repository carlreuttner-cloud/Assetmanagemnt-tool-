import { Formular } from "@/components/formular";
import { Auswahl, Felder, Karte, KnopfLink, Seitenkopf } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { zaehleNavigationswahl } from "@/lib/daten/navigationswahl";
import { NAVIGATIONSARTEN, NAVIGATION_STANDARD } from "@/lib/navigation";
import { navigationVoreinstellungSpeichern } from "./aktionen";

export default async function EinstellungenSeite() {
  const kontext = await pruefeZugriff("benutzerverwaltung");
  const t = texte(kontext.mandant.sprache);
  const tn = t.navigationsart;
  const schreiben = darf(kontext.rechte, "benutzerverwaltung", "schreiben");
  const wahl = await zaehleNavigationswahl(kontext);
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
