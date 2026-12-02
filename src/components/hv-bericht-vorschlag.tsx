/**
 * Vorschlag aus einem ausgelesenen HV-Bericht: jede Angabe mit Fundstelle (Seite, Zitat) zum
 * Ankreuzen. Übernommen wird nur, was bestätigt wird; die Werte kommen dabei aus dem gespeicherten
 * Ergebnis, nicht aus dem Formular.
 */
import { Formular } from "@/components/formular";
import { Hinweismarke } from "@/components/herleitung";
import { Auswahl, Karte, Marke } from "@/components/ui";
import { fuelle, type Texte } from "@/i18n";
import type { Formatierer } from "@/lib/format";
import { HV_WERTE, ordneEinheitZu, type GeprufterHvBericht } from "@/lib/hv-bericht";
import { ibanLesbar } from "@/lib/hv-konto";
import { hvBerichtUebernehmen, hvBerichtVerwerfen } from "@/app/(app)/haeuser/[id]/hv-aktionen";

export interface OffeneAuslese {
  id: string;
  hausId: string | null;
  modell: string;
  status: "ERFOLGREICH" | "FEHLER";
  ergebnis: GeprufterHvBericht | null;
  fehler: string | null;
  erstelltAm: Date;
  dokument: { titel: string } | null;
  eingang: { dateiname: string } | null;
}

function Fund({ seite, zitat, pruefung, t }: { seite: number; zitat: string; pruefung: string; t: Texte }) {
  return (
    <div className="text-xs text-slate-500">
      {fuelle(t.hvKonten.seite, { seite })}: „{zitat}“{pruefung !== "ok" && <Hinweismarke>{t.hvKonten.wertNichtImZitat}</Hinweismarke>}
    </div>
  );
}

export function HvBerichtVorschlag({
  a,
  haeuser,
  einheiten,
  darf,
  t,
  f,
}: {
  a: OffeneAuslese;
  /** Auswahl, falls das Haus nicht erkannt wurde */
  haeuser: Array<{ id: string; bezeichnung: string }>;
  /** Einheiten des Hauses zur Anzeige, ob eine Bezeichnung erkannt wird */
  einheiten: Array<{ id: string; bezeichnung: string }>;
  darf: boolean;
  t: Texte;
  f: Formatierer;
}) {
  const th = t.hvKonten;
  const titel = a.dokument?.titel ?? a.eingang?.dateiname ?? "";
  const kopf = fuelle(th.vorschlag, { titel, modell: a.modell, zeit: f.datumZeit(a.erstelltAm) });
  const e = a.ergebnis;
  if (a.status === "FEHLER" || !e) {
    return (
      <Karte titel={kopf}>
        <p className="text-sm text-red-700">{fuelle(th.fehler, { fehler: a.fehler ?? "–" })}</p>
        {darf && <Formular aktion={hvBerichtVerwerfen.bind(null, a.id)} absenden={th.verwerfen} art="sekundaer" />}
      </Karte>
    );
  }
  if (!e.istHvBericht) {
    return (
      <Karte titel={kopf}>
        <p className="text-sm">{th.nichtErkannt}</p>
        {e.begruendung && <p className="text-xs text-slate-500">{e.begruendung}</p>}
        {darf && <Formular aktion={hvBerichtVerwerfen.bind(null, a.id)} absenden={th.verwerfen} art="sekundaer" />}
      </Karte>
    );
  }
  return (
    <Karte titel={kopf}>
      <Formular aktion={hvBerichtUebernehmen.bind(null, a.id)} absenden={th.uebernehmen} className="space-y-3">
        <div className="text-sm">
          {e.stichtag ? (
            <>
              <span className="font-medium">{th.stichtag}:</span> {f.datum(e.stichtag.wert)}
              <Fund {...e.stichtag} t={t} />
            </>
          ) : (
            <Marke ton="warnung">{th.ohneStichtag}</Marke>
          )}
          {e.objekt && <div className="text-xs text-slate-500">„{e.objekt}“</div>}
          {e.iban && <div className="text-xs text-slate-500">{th.iban}: {ibanLesbar(e.iban)}</div>}
        </div>
        {!a.hausId && <Auswahl name="hausId" label={th.hausWaehlen} leerText={th.hausUnbekannt} pflicht optionen={haeuser.map((h) => ({ wert: h.id, text: h.bezeichnung }))} />}
        {e.werte.kontostand && (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="kontostand" value="ja" defaultChecked className="mt-1" />
            <span>
              {HV_WERTE.filter((w) => e.werte[w]).map((w) => (
                <span key={w} className="mr-4 inline-block">
                  <span className="font-medium">{th.werte[w]}:</span> {f.betrag(e.werte[w]!.wert)}
                  <Fund {...e.werte[w]!} t={t} />
                </span>
              ))}
            </span>
          </label>
        )}
        {e.ueberweisungen.length > 0 && (
          <fieldset className="text-sm">
            <legend className="font-medium">{th.ueberweisungen}</legend>
            {e.ueberweisungen.map((u) => (
              <label key={`${u.datum}|${u.betrag}`} className="flex items-start gap-2">
                <input type="checkbox" name="ueberweisung" value={`${u.datum}|${u.betrag}`} defaultChecked className="mt-1" />
                <span>
                  {f.datum(u.datum)} · {f.betrag(u.betrag)}
                  <Fund {...u} t={t} />
                </span>
              </label>
            ))}
          </fieldset>
        )}
        {e.leerstaende.length > 0 && (
          <fieldset className="text-sm">
            <legend className="font-medium">{t.navigation.leerstaende}</legend>
            {e.leerstaende.map((l) => {
              const erkannt = !a.hausId || ordneEinheitZu(l.einheit, einheiten) !== null;
              return (
                <label key={l.einheit} className="flex items-start gap-2">
                  <input type="checkbox" name="leerstand" value={l.einheit} defaultChecked={erkannt && !!l.status} disabled={!l.status} className="mt-1" />
                  <span>
                    {l.einheit} · {l.status ? t.leerstaende.statusArten[l.status] : t.leerstaende.ohneStatus}
                    {l.freigegebenAb && ` · ${t.leerstaende.freigegebenAb} ${f.datum(l.freigegebenAb)}`}
                    {l.einzugAb && ` · ${fuelle(t.leerstaende.einzugAb, { datum: f.datum(l.einzugAb) })}`}
                    {!erkannt && <Hinweismarke>{th.einheitUnbekannt}</Hinweismarke>}
                    <Fund {...l} t={t} />
                  </span>
                </label>
              );
            })}
          </fieldset>
        )}
        {e.verworfen.length > 0 && <p className="text-xs text-amber-700">{fuelle(th.verworfeneWerte, { anzahl: e.verworfen.length })}</p>}
        {a.eingang && !a.dokument && <p className="text-xs text-slate-500">{th.eintragUebernehmenHinweis}</p>}
      </Formular>
      {darf && (
        <div className="mt-2">
          <Formular aktion={hvBerichtVerwerfen.bind(null, a.id)} absenden={th.verwerfen} art="sekundaer" />
        </div>
      )}
    </Karte>
  );
}
