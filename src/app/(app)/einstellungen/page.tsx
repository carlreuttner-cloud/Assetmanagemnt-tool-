import { Formular } from "@/components/formular";
import { Ankreuzfeld, Auswahl, Feld, Felder, Karte, KnopfLink, Marke, Seitenkopf } from "@/components/ui";
import { KopierenKnopf } from "@/components/kopieren-knopf";
import { ladeImportEinstellung } from "@/lib/daten/import-adresse";
import { AUTOMATIK_ARTEN_WAEHLBAR } from "@/lib/einspielen/automatik";
import { mailVersandEingerichtet } from "@/lib/mail-senden";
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
import { designVoreinstellungSpeichern, farbschemaVoreinstellungSpeichern, importAutomatikSpeichern, navigationVoreinstellungSpeichern, tagesberichtSpeichern } from "./aktionen";

export default async function EinstellungenSeite() {
  const kontext = await pruefeZugriff("benutzerverwaltung");
  const t = texte(kontext.mandant.sprache);
  const tn = t.navigationsart;
  const schreiben = darf(kontext.rechte, "benutzerverwaltung", "schreiben");
  const [wahl, designWahl, farbschemaWahl, vorlauf] = await Promise.all([zaehleNavigationswahl(kontext), zaehleDesignwahl(kontext), zaehleFarbschemawahl(kontext), ladeVorlauf(kontext)]);
  const ti = t.importAdresse;
  const imp = await ladeImportEinstellung(kontext);
  const automatikRecht = darf(kontext.rechte, "importAutomatik", "schreiben");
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

      <Karte titel={<span id="import-adresse">{ti.titel}</span>} einklappbar={false}>
        <p className="-mt-2 mb-4 text-sm text-slate-600">{ti.beschreibung}</p>
        <div className="mb-4 rounded-lg border border-slate-200 p-4" data-import-adresse-karte>
          <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{ti.adresse}</div>
          {imp.adresse ? (
            <div className="mt-1 flex flex-wrap items-center gap-3">
              <code className="rounded bg-slate-100 px-2 py-1 text-sm" data-import-adresse>
                {imp.adresse}
              </code>
              <KopierenKnopf text={imp.adresse} texte={{ kopieren: ti.kopieren, kopiert: ti.kopiert }} />
              {!imp.aktiv && <Marke ton="neutral">{ti.pausiert}</Marke>}
            </div>
          ) : (
            <p className="mt-1 text-sm text-slate-600">{ti.keine}</p>
          )}
          {!imp.eingerichtet && <p className="mt-2 text-xs text-slate-500">{ti.nichtEingerichtet}</p>}
          <p className="mt-3">
            <KnopfLink href="/posteingang">{ti.zumPosteingang}</KnopfLink>
          </p>
        </div>
        <h3 className="mb-1 text-sm font-semibold text-slate-800">{ti.anleitungTitel}</h3>
        <ol className="mb-5 list-decimal space-y-1 pl-5 text-sm text-slate-600">
          {ti.anleitung.map((schritt) => (
            <li key={schritt}>{schritt}</li>
          ))}
        </ol>

        <h3 className="mb-1 text-sm font-semibold text-slate-800">{ti.modusTitel}</h3>
        <p className="mb-2 text-sm text-slate-600" data-import-modus={imp.modus}>
          <span className="font-medium">{ti.modus[imp.modus]}</span>: {ti.modusHinweis[imp.modus]}
        </p>
        <details className="mb-3 text-sm text-slate-600">
          <summary className="cursor-pointer font-medium text-slate-700">{ti.bedingungenTitel}</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {ti.bedingungen.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        </details>
        {automatikRecht && imp.adresse ? (
          <Formular aktion={importAutomatikSpeichern} absenden={t.allgemein.speichern}>
            <Felder>
              <Auswahl name="modus" label={ti.modusTitel} optionen={(["AUTOMATISCH", "NUR_VORSCHLAGEN"] as const).map((m) => ({ wert: m, text: ti.modus[m] }))} wert={imp.modus} pflicht />
            </Felder>
            <fieldset className="space-y-1">
              <legend className="mb-1 text-sm font-medium text-slate-700">{ti.artenTitel}</legend>
              {AUTOMATIK_ARTEN_WAEHLBAR.map((a) => (
                <Ankreuzfeld key={a} name={`art:${a}`} label={t.einspielen.arten[a]} wert={imp.arten.includes(a)} />
              ))}
            </fieldset>
          </Formular>
        ) : (
          <p className="text-sm text-slate-600">
            {ti.artenTitel}: {imp.arten.map((a) => t.einspielen.arten[a]).join(", ") || "–"}
            {!automatikRecht && <span className="mt-1 block text-xs text-slate-500">{ti.keinRecht}</span>}
          </p>
        )}

        <h3 className="mb-1 mt-6 text-sm font-semibold text-slate-800">{ti.berichtTitel}</h3>
        <p className="mb-3 text-sm text-slate-600">{ti.berichtHinweis}</p>
        {schreiben ? (
          <Formular aktion={tagesberichtSpeichern} absenden={t.allgemein.speichern}>
            <Felder>
              <Feld name="uhrzeit" label={ti.berichtUhrzeit} wert={imp.bericht.uhrzeit} pflicht platzhalter="18:00" />
            </Felder>
            <fieldset className="space-y-1">
              <legend className="mb-1 text-sm font-medium text-slate-700">{ti.berichtEmpfaenger}</legend>
              {imp.moeglicheEmpfaenger.map((m) => (
                <Ankreuzfeld key={m.id} name={`an:${m.id}`} label={`${m.name} (${m.email})`} wert={imp.bericht.empfaenger.includes(m.id)} />
              ))}
            </fieldset>
          </Formular>
        ) : null}
        {!mailVersandEingerichtet() && <p className="mt-2 text-xs text-slate-500">{ti.berichtKeinVersand}</p>}
        <p className="mt-2 text-xs text-slate-500">{ti.berichtZeitplan}</p>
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
