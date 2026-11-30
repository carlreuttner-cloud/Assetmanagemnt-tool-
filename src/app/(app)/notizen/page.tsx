import Link from "next/link";
import { Formular } from "@/components/formular";
import { NotizFormular } from "@/components/notizen";
import { Karte, Leer, Marke, Seitenkopf, Tabelle, EINGABE_KLASSE, knopfKlasse } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { heute } from "@/lib/datum";
import { ladeNotizAuswahl, ladeNotizObjekt, ladeNotizen } from "@/lib/daten/notizen";
import { einParam } from "@/lib/filter";
import { formatierer } from "@/lib/format";
import { NOTIZ_ARTEN, NOTIZ_BEREICH, istNotizArt, istNotizZahl } from "@/lib/notizen";
import { notizErledigenFormular, notizLoeschenFormular } from "./aktionen";

/** Übersicht aller sichtbaren Notizen mit Filter (Gesellschaft, Art, Text, „An mich“, Fälligkeit). */
export default async function NotizenSeite({ searchParams }: PageProps<"/notizen">) {
  const sp = await searchParams;
  const kontext = await pruefeZugriff("uebersicht");
  const t = texte(kontext.mandant.sprache);
  const tn = t.notizen;
  const f = formatierer(kontext.mandant);
  const sicht = await sichtbarkeit(kontext);

  const g = einParam(sp.g);
  const artRoh = einParam(sp.a);
  const art = artRoh && istNotizArt(artRoh) ? artRoh : undefined;
  const q = einParam(sp.q)?.trim().slice(0, 100) || undefined;
  const mich = einParam(sp.mich) === "1";
  const nurFaellig = einParam(sp.faellig) === "1";
  const zahlRoh = einParam(sp.z);
  const zahl = zahlRoh && istNotizZahl(zahlRoh) ? zahlRoh : undefined;
  const [oArt, oId] = (einParam(sp.o) ?? "").split(":");
  const bezug = oArt && oId && istNotizArt(oArt) ? { art: oArt, id: oId } : undefined;
  const einzeln = einParam(sp.n);

  const [notizen, gesellschaften, objekt, auswahl] = await Promise.all([
    ladeNotizen(kontext, { gesellschaftId: g, art, suche: q, erwaehntId: mich ? kontext.benutzer.id : undefined, nurFaellig, bezug, zahl, id: einzeln }),
    darf(kontext.rechte, "gesellschaften") ? kontext.db.gesellschaft.findMany({ where: sicht.gesellschaftIds === "alle" ? {} : { id: { in: sicht.gesellschaftIds } }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [],
    bezug ? ladeNotizObjekt(kontext, bezug.art, bezug.id) : null,
    ladeNotizAuswahl(kontext),
  ]);
  const intern = kontext.rolle === "ADMIN" || kontext.rolle === "MITARBEITER";
  const schreiben = !!auswahl;
  const gefiltert = !!(g || art || q || mich || nurFaellig || bezug || zahl || einzeln);
  const stichtag = heute();

  return (
    <div className="space-y-6">
      <Seitenkopf titel={tn.uebersichtTitel} beschreibung={tn.beschreibung} zurueck={objekt ? { href: objekt.href, text: objekt.name } : undefined} />

      {bezug && objekt && auswahl && darf(kontext.rechte, NOTIZ_BEREICH[bezug.art]) && (
        <Karte titel={fuelle(tn.neuFuer, { objekt: objekt.name })}>
          <div className="max-w-3xl" data-notiz-neu>
            <NotizFormular art={bezug.art} id={bezug.id} zahl={zahl} auswahl={auswahl} t={t} />
          </div>
        </Karte>
      )}

      <form method="get" className="flex flex-wrap items-end gap-3 text-sm print:hidden" data-notiz-filter>
        {gesellschaften.length > 1 && (
          <label className="block">
            <span className="font-medium text-slate-700">{tn.filter.gesellschaft}</span>
            <select name="g" defaultValue={g ?? ""} className={EINGABE_KLASSE}>
              <option value="">{tn.filter.alleGesellschaften}</option>
              {gesellschaften.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="block">
          <span className="font-medium text-slate-700">{tn.filter.art}</span>
          <select name="a" defaultValue={art ?? ""} className={EINGABE_KLASSE}>
            <option value="">{tn.filter.alleArten}</option>
            {NOTIZ_ARTEN.map((a) => (
              <option key={a} value={a}>
                {tn.arten[a]}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="font-medium text-slate-700">{tn.filter.suche}</span>
          <input name="q" type="search" defaultValue={q ?? ""} className={EINGABE_KLASSE} />
        </label>
        {intern && (
          <label className="flex items-center gap-2 pb-2">
            <input type="checkbox" name="mich" value="1" defaultChecked={mich} className="h-4 w-4 rounded border-slate-300" /> {tn.filter.anMich}
          </label>
        )}
        <label className="flex items-center gap-2 pb-2">
          <input type="checkbox" name="faellig" value="1" defaultChecked={nurFaellig} className="h-4 w-4 rounded border-slate-300" /> {tn.filter.nurFaellig}
        </label>
        <button type="submit" className={knopfKlasse("sekundaer")}>
          {tn.filter.anwenden}
        </button>
        {gefiltert && (
          <Link href="/notizen" className="pb-2 text-slate-600 hover:underline">
            {tn.filter.zuruecksetzen}
          </Link>
        )}
      </form>

      <Karte titel={fuelle(tn.anzahl, { anzahl: notizen.length })}>
        {notizen.length === 0 ? (
          <Leer>{gefiltert ? tn.keineTreffer : tn.keine}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{tn.spalten.datum}</th>
                <th>{tn.spalten.objekt}</th>
                <th>{tn.spalten.notiz}</th>
                <th>{tn.spalten.verfasser}</th>
                <th>{tn.spalten.faellig}</th>
                {intern && <th>{tn.spalten.sichtbar}</th>}
                {schreiben && <th data-nicht-sortieren>{tn.spalten.aktionen}</th>}
              </tr>
            </thead>
            <tbody>
              {notizen.map((n) => {
                const offen = n.faelligAm && !n.erledigtAm && n.aufgabe?.status !== "ERLEDIGT";
                const eigene = kontext.rolle === "ADMIN" || n.autorId === kontext.benutzer.id;
                return (
                  <tr key={n.id} data-notiz={n.id}>
                    <td className="whitespace-nowrap" data-sortwert={n.erstelltAm.toISOString()}>
                      {f.datum(n.erstelltAm)}
                    </td>
                    <td>
                      {n.href ? (
                        <Link href={`${n.href}#notizen`} className="font-medium hover:underline">
                          {n.objekt}
                        </Link>
                      ) : (
                        n.objekt
                      )}
                      <div className="text-xs text-slate-500">
                        {n.art ? tn.arten[n.art] : ""}
                        {n.gesellschaft && n.art !== "gesellschaft" ? ` · ${n.gesellschaft}` : ""}
                      </div>
                    </td>
                    <td className="max-w-xl">
                      <p className="whitespace-pre-wrap">{n.text}</p>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {n.zahl && istNotizZahl(n.zahl) && <Marke>{fuelle(tn.zurZahl, { zahl: tn.zahlen[n.zahl] })}</Marke>}
                        {n.erwaehnt && <Marke ton={n.erwaehnt.id === kontext.benutzer.id ? "warnung" : "neutral"}>@{n.erwaehnt.name}</Marke>}
                        {n.aufgabe && (
                          <Link href="/aufgaben" className="text-xs text-amber-700 hover:underline">
                            {n.aufgabe.status === "ERLEDIGT" ? tn.aufgabeErledigt : tn.aufgabeOffen}
                          </Link>
                        )}
                      </div>
                    </td>
                    <td>{n.autor}</td>
                    <td className="whitespace-nowrap" data-sortwert={n.faelligAm ?? ""}>
                      {n.faelligAm ? <Marke ton={offen ? (n.faelligAm < stichtag ? "schlecht" : "warnung") : "gut"}>{fuelle(offen ? tn.faelligBis : tn.faelligErledigt, { datum: f.datum(n.faelligAm) })}</Marke> : ""}
                    </td>
                    {intern && <td>{n.sichtbarkeit === "INTERN" ? <Marke>{tn.intern}</Marke> : <Marke ton="warnung">{fuelle(tn.fuerGruppen, { gruppen: n.gruppen.join(", ") })}</Marke>}</td>}
                    {schreiben && (
                      <td className="whitespace-nowrap">
                        {offen && !n.aufgabe && (eigene || n.erwaehnt?.id === kontext.benutzer.id) && (
                          <Formular aktion={notizErledigenFormular} absenden={tn.erledigen} inline>
                            <input type="hidden" name="id" value={n.id} />
                          </Formular>
                        )}{" "}
                        {eigene && (
                          <Formular aktion={notizLoeschenFormular} absenden={tn.loeschen} inline bestaetigen={tn.loeschenFrage}>
                            <input type="hidden" name="id" value={n.id} />
                          </Formular>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </Tabelle>
        )}
      </Karte>
    </div>
  );
}
