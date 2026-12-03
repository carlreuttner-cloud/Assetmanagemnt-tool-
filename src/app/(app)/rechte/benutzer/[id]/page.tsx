import { notFound } from "next/navigation";
import { Formular } from "@/components/formular";
import { Karte, Leer, Marke, Seitenkopf, Tabelle } from "@/components/ui";
import { texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { BEREICHE } from "@/lib/auth/rechte";
import { ladeRechteverwaltung } from "@/lib/daten/rechte";
import { DOKUMENT_KATEGORIEN } from "@/lib/dokument-vorschlag";
import { FESTE_REITER, reiterSichtbar, seitenJeEbene } from "@/lib/navigation";
import { ansichtStarten, benutzerSpeichern, freigabeHinzufuegen, freigabeLoeschen } from "../../aktionen";
import { AusschnittTabelle } from "../../ausschnitt-teile";
import { Haken } from "../../felder";

const AUSWAHL = "mt-1 block w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm";

export default async function BenutzerRechtePage({ params }: PageProps<"/rechte/benutzer/[id]">) {
  const kontext = await pruefeZugriff("benutzerverwaltung");
  const { id } = await params;
  const t = texte(kontext.mandant.sprache);
  const tr = t.rechte;
  const v = await ladeRechteverwaltung(kontext);
  const b = v.benutzer.find((x) => x.mitgliedschaftId === id);
  if (!b) notFound();
  const e = b.einzel;
  const name = (art: "p" | "g" | "h", oid: string) =>
    art === "p" ? v.portfolios.find((x) => x.id === oid)?.name : art === "g" ? v.gesellschaften.find((x) => x.id === oid)?.name : v.haeuser.find((x) => x.id === oid)?.bezeichnung;
  const objektName = (f: { portfolioId: string | null; gesellschaftId: string | null; hausId: string | null; hausverwaltungId: string | null }) =>
    f.hausverwaltungId ? `${tr.ausschnitt.hausverwaltung}: ${v.hausverwaltungen.find((x) => x.id === f.hausverwaltungId)?.name}` : f.portfolioId ? `${tr.portfolios}: ${name("p", f.portfolioId)}` : f.gesellschaftId ? `${tr.gesellschaften}: ${name("g", f.gesellschaftId)}` : `${tr.haeuser}: ${name("h", f.hausId!)}`;

  return (
    <div className="space-y-6">
      <Seitenkopf
        titel={b.name}
        beschreibung={`${b.email} · ${tr.grundrolle}: ${t.rollen[b.rolle]}`}
        zurueck={{ href: "/rechte", text: tr.titel }}
        aktionen={
          kontext.rolle === "ADMIN" && b.mitgliedschaftId !== kontext.mitgliedschaftId ? (
            <form action={ansichtStarten}>
              <input type="hidden" name="mitgliedschaftId" value={b.mitgliedschaftId} />
              <button className="inline-flex items-center rounded-md bg-white px-3 py-1.5 text-sm font-medium text-slate-800 ring-1 ring-slate-300 ring-inset hover:bg-slate-50" title={tr.ansichtAlsTitel}>
                {tr.ansichtAls}
              </button>
            </form>
          ) : undefined
        }
      />
      {b.rolle === "ADMIN" && <Marke>{tr.adminHinweis}</Marke>}

      <Karte titel={tr.wirksam}>
        <p className="mb-3 text-xs text-slate-500">{tr.wirksamHinweis}</p>
        <div className="flex flex-wrap gap-2 text-xs" data-wirksam>
          {BEREICHE.map((x) => (
            <span key={x} className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700" data-bereich={x} data-stufe={b.wirksam.bereiche[x] ?? "aus"}>
              {tr.bereiche[x]}: {tr.stufen[b.wirksam.bereiche[x] ?? "aus"]}
            </span>
          ))}
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">
            {tr.details}: {b.wirksam.hausverwaltungsdetails ? tr.an : tr.stufen.aus}
          </span>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">
            {tr.dokumenttypen}: {b.wirksam.dokumenttypen === "alle" ? tr.alleDokumenttypen : b.wirksam.dokumenttypen.join(", ") || "–"}
          </span>
        </div>
      </Karte>

      <Formular aktion={benutzerSpeichern} absenden={t.allgemein.speichern}>
        <input type="hidden" name="mitgliedschaftId" value={b.mitgliedschaftId} />
        <Karte titel={tr.gruppen}>
          {v.gruppen.length === 0 ? (
            <Leer>{tr.keineGruppen}</Leer>
          ) : (
            <div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
              {v.gruppen.map((g) => (
                <Haken key={g.id} name="gruppe" wert={g.id} an={b.gruppenIds.includes(g.id)} text={g.name} />
              ))}
            </div>
          )}
          {b.gruppenIds.length === 0 && <p className="mt-2 text-xs text-slate-500">{tr.keineGruppe}</p>}
        </Karte>

        <Karte titel={tr.einzelrechte}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {BEREICHE.map((x) => (
              <label key={x} className="block text-sm">
                <span className="font-medium text-slate-700">{tr.bereiche[x]}</span>
                <select name={`b_${x}`} defaultValue={e?.bereiche?.[x] ?? ""} className={AUSWAHL}>
                  <option value="">{tr.wieGruppe}</option>
                  <option value="aus">{tr.stufen.aus}</option>
                  <option value="lesen">{tr.stufen.lesen}</option>
                  <option value="schreiben">{tr.stufen.schreiben}</option>
                </select>
              </label>
            ))}
            <label className="block text-sm">
              <span className="font-medium text-slate-700">{tr.details}</span>
              <select name="details" defaultValue={e?.hausverwaltungsdetails == null ? "" : e.hausverwaltungsdetails ? "an" : "aus"} className={AUSWAHL}>
                <option value="">{tr.wieGruppe}</option>
                <option value="an">{tr.an}</option>
                <option value="aus">{tr.stufen.aus}</option>
              </select>
            </label>
          </div>

          <h3 className="mt-6 mb-2 text-sm font-semibold">{tr.reiter}</h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {seitenJeEbene().map((n) => {
              const reiter = n.seiten.filter((r) => !FESTE_REITER.includes(r.pfad));
              if (reiter.length === 0) return null;
              return (
                <fieldset key={n.schluessel} className="rounded-lg border border-slate-200 p-3">
                  <legend className="px-1 text-sm font-semibold text-slate-800">{t.navigationEbenen[n.schluessel]}</legend>
                  {reiter.map((r) => {
                    const wert = e?.reiter?.[r.pfad];
                    return (
                      <label key={r.pfad} className="flex items-center justify-between gap-2 py-0.5 text-sm">
                        <span className={reiterSichtbar(b.wirksam, r.pfad) ? "text-slate-700" : "text-slate-400 line-through"}>{t.navigation[r.textSchluessel]}</span>
                        <select name={`r_${r.pfad}`} defaultValue={wert === undefined ? "" : wert ? "an" : "aus"} className="rounded border border-slate-300 bg-white px-1 py-0.5 text-xs">
                          <option value="">{tr.wieGruppe}</option>
                          <option value="an">{tr.an}</option>
                          <option value="aus">{tr.stufen.aus}</option>
                        </select>
                      </label>
                    );
                  })}
                </fieldset>
              );
            })}
          </div>

          <h3 className="mt-6 mb-2 text-sm font-semibold">{tr.dokumenttypen}</h3>
          <div className="space-y-2 text-sm">
            <label className="flex items-center gap-2">
              <input type="radio" name="dokumentModus" value="" defaultChecked={!e?.dokumenttypen} />
              {tr.wieGruppe}
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="dokumentModus" value="auswahl" defaultChecked={!!e?.dokumenttypen} />
              {tr.dokumenttypen}:
            </label>
            <div className="grid gap-1 pl-6 sm:grid-cols-2 lg:grid-cols-3">
              {DOKUMENT_KATEGORIEN.map((k) => (
                <Haken key={k.name} name="dokumenttyp" wert={k.name} an={e?.dokumenttypen?.includes(k.name) ?? false} text={k.name} />
              ))}
            </div>
          </div>
        </Karte>
      </Formular>

      <Karte titel={tr.einzelFreigaben}>
        <p className="mb-3 text-xs text-slate-500">{tr.umfangHinweis}</p>
        {b.freigaben.length + b.zuweisungen.gesellschaftIds.length + b.zuweisungen.hausIds.length === 0 ? (
          <Leer>{tr.keineEinzelfreigaben}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{tr.objekt}</th>
                <th>{tr.freigabe}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {b.freigaben.map((x) => (
                <tr key={x.id}>
                  <td>{objektName(x)}</td>
                  <td>{x.freigabe ? <Marke ton="gut">{tr.freigabe}</Marke> : <Marke ton="schlecht">{tr.sperre}</Marke>}</td>
                  <td className="text-right">
                    <form action={freigabeLoeschen}>
                      <input type="hidden" name="id" value={x.id} />
                      <button className="text-xs text-red-700 hover:underline">{t.allgemein.loeschen}</button>
                    </form>
                  </td>
                </tr>
              ))}
              {b.zuweisungen.gesellschaftIds.map((g) => (
                <tr key={g}>
                  <td>{`${tr.gesellschaften}: ${name("g", g)}`}</td>
                  <td>
                    <Marke ton="gut">{tr.freigabe}</Marke> <span className="text-xs text-slate-500">({tr.bisherigeZuweisung})</span>
                  </td>
                  <td />
                </tr>
              ))}
              {b.zuweisungen.hausIds.map((h) => (
                <tr key={h}>
                  <td>{`${tr.haeuser}: ${name("h", h)}`}</td>
                  <td>
                    <Marke ton="gut">{tr.freigabe}</Marke> <span className="text-xs text-slate-500">({tr.bisherigeZuweisung})</span>
                  </td>
                  <td />
                </tr>
              ))}
            </tbody>
          </Tabelle>
        )}
        <div className="mt-4 max-w-2xl">
          <Formular aktion={freigabeHinzufuegen} absenden={t.allgemein.hinzufuegen}>
            <input type="hidden" name="mitgliedschaftId" value={b.mitgliedschaftId} />
            <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
              <label className="block text-sm">
                <span className="font-medium text-slate-700">{tr.objekt}</span>
                <select name="objekt" required className={AUSWAHL} defaultValue="">
                  <option value="" disabled>
                    –
                  </option>
                  <optgroup label={tr.ausschnitt.hausverwaltungen}>
                    {v.hausverwaltungen.map((h) => (
                      <option key={h.id} value={`v:${h.id}`}>
                        {h.name}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label={tr.portfolios}>
                    {v.portfolios.map((p) => (
                      <option key={p.id} value={`p:${p.id}`}>
                        {p.name}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label={tr.gesellschaften}>
                    {v.gesellschaften.map((g) => (
                      <option key={g.id} value={`g:${g.id}`}>
                        {g.name}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label={tr.haeuser}>
                    {v.haeuser.map((h) => (
                      <option key={h.id} value={`h:${h.id}`}>
                        {h.bezeichnung}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </label>
              <label className="block text-sm">
                <span className="font-medium text-slate-700">{tr.freigabe}</span>
                <select name="art" className={AUSWAHL} defaultValue="freigabe">
                  <option value="freigabe">{tr.freigeben}</option>
                  <option value="sperre">{tr.sperren}</option>
                </select>
              </label>
            </div>
          </Formular>
        </div>
      </Karte>

      {b.rolle !== "ADMIN" && (
        <Karte titel={tr.ausschnitt.karte}>
          <p className="mb-3 text-xs text-slate-500">{tr.ausschnitt.karteHinweis}</p>
          <AusschnittTabelle ausschnitte={b.ausschnitte} v={v} t={t} link={(x) => `/rechte/ausschnitt?benutzer=${b.mitgliedschaftId}&bereich=${x}`} />
        </Karte>
      )}
    </div>
  );
}
