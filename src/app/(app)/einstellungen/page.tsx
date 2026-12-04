import { Formular } from "@/components/formular";
import { Auswahl, Feld, Felder, Karte, KnopfLink, Seitenkopf } from "@/components/ui";
import { ladeVorlauf } from "@/lib/daten/versicherungen";
import { vorlaufSpeichern } from "../versicherungen/aktionen";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { zaehleNavigationswahl } from "@/lib/daten/navigationswahl";
import { NAVIGATIONSARTEN, NAVIGATION_STANDARD } from "@/lib/navigation";
import { zaehleDesignwahl, zaehleFarbschemawahl } from "@/lib/daten/designwahl";
import { DESIGNS, DESIGN_STANDARD, FARBSCHEMATA, FARBSCHEMA_STANDARD, farbschemaAttribut } from "@/lib/farben";
import { DesignVorschau } from "@/components/design-vorschau";
import { designVorschauTexte } from "@/components/design-vorschau-texte";
import { designVoreinstellungSpeichern, farbschemaVoreinstellungSpeichern, navigationVoreinstellungSpeichern } from "./aktionen";

export default async function EinstellungenSeite() {
  const kontext = await pruefeZugriff("benutzerverwaltung");
  const t = texte(kontext.mandant.sprache);
  const tn = t.navigationsart;
  const schreiben = darf(kontext.rechte, "benutzerverwaltung", "schreiben");
  const [wahl, designWahl, farbschemaWahl, vorlauf] = await Promise.all([zaehleNavigationswahl(kontext), zaehleDesignwahl(kontext), zaehleFarbschemawahl(kontext), ladeVorlauf(kontext)]);
  const td = t.design;
  const designVoreinstellung = kontext.design?.voreinstellung ?? DESIGN_STANDARD;
  const designOptionen = DESIGNS.map((d) => ({ wert: d, text: `${td[d]} (${td.untertitel[d]})` }));
  const vorschauTexte = designVorschauTexte(t);
  // Vorschauen im Farbschema des Benutzers; die Farbschema-Karte zeigt jedes Design dunkel
  const eigenesSchema = farbschemaAttribut(kontext.farbschema?.art ?? FARBSCHEMA_STANDARD);
  const tf = t.farbschema;
  const farbschemaVoreinstellung = kontext.farbschema?.voreinstellung ?? FARBSCHEMA_STANDARD;
  const farbschemaOptionen = FARBSCHEMATA.map((f) => ({ wert: f, text: tf[f] }));
  const voreinstellung = kontext.navigation?.voreinstellung ?? NAVIGATION_STANDARD;
  const optionen = NAVIGATIONSARTEN.map((a) => ({ wert: a, text: tn[a] }));

  return (
    <div className="max-w-4xl space-y-6">
      <Seitenkopf titel={tn.titel} beschreibung={tn.beschreibung} />

      <Karte titel={tn.karte} einklappbar={false}>
        <ul className="-mt-2 mb-4 list-disc space-y-1 pl-5 text-sm text-slate-600">
          <li>{tn.beschreibungNEU}</li>
          <li>{tn.beschreibungSEITENLEISTE}</li>
          <li>{tn.beschreibungARBEITSBEREICHE}</li>
        </ul>
        <p className="mb-4 text-sm text-slate-600">{tn.gleich}</p>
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
        {/* Vorschau je Design in den echten Farben und Formen (data-design an der Karte) */}
        <div className="-mt-2 mb-4 grid gap-4 sm:grid-cols-3" data-design-vorschauen>
          {DESIGNS.map((d) => (
            <div key={d} className="space-y-2">
              <DesignVorschau design={d} texte={vorschauTexte[d]} aktiv={d === designVoreinstellung} farbschema={eigenesSchema} />
              <p className="text-xs text-slate-600">{td[`beschreibung${d}`]}</p>
            </div>
          ))}
        </div>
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

      <Karte titel={tf.karte} einklappbar={false}>
        {/* Jedes Design in seiner dunklen Fassung (data-farbschema="dunkel" an der Vorschau) */}
        <div className="-mt-2 mb-4 grid gap-4 sm:grid-cols-3" data-farbschema-vorschauen>
          {DESIGNS.map((d) => (
            <DesignVorschau key={d} design={d} texte={{ ...vorschauTexte[d], aktiv: undefined }} farbschema="dunkel" />
          ))}
        </div>
        <p className="mb-2 text-sm text-slate-600">{tf.beschreibung}</p>
        <p className="mb-4 text-sm text-slate-600">{tf.gleich}</p>
        {schreiben ? (
          <Formular aktion={farbschemaVoreinstellungSpeichern} absenden={t.allgemein.speichern}>
            <Felder>
              <Auswahl name="farbschema" label={tf.voreinstellung} optionen={farbschemaOptionen} wert={farbschemaVoreinstellung} pflicht hinweis={tf.voreinstellungHinweis} />
            </Felder>
          </Formular>
        ) : (
          <p className="text-sm text-slate-700" data-farbschema-voreinstellung>
            {tf.voreinstellung}: <span className="font-medium">{tf[farbschemaVoreinstellung]}</span>
          </p>
        )}
        <p className="mt-3 text-xs text-slate-500">{fuelle(tf.eigeneWahl, farbschemaWahl)}</p>
      </Karte>

      <Karte titel={<span id="versicherungen">{t.versicherungen.vorlauf.titel}</span>} einklappbar={false}>
        <p className="-mt-2 mb-3 text-sm text-slate-600">{fuelle(t.versicherungen.vorlaufHinweis, { ablauf: vorlauf.ablaufTage, kuendigung: vorlauf.kuendigungTage })}</p>
        {schreiben ? (
          <Formular aktion={vorlaufSpeichern} absenden={t.allgemein.speichern}>
            <Felder>
              <Feld name="ablaufTage" label={t.versicherungen.vorlauf.ablauf} wert={String(vorlauf.ablaufTage)} inputMode="numeric" pflicht />
              <Feld name="kuendigungTage" label={t.versicherungen.vorlauf.kuendigung} wert={String(vorlauf.kuendigungTage)} inputMode="numeric" pflicht />
            </Felder>
          </Formular>
        ) : null}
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
