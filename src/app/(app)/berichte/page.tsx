import Link from "next/link";
import { Formular } from "@/components/formular";
import { Begriff, Glossar } from "@/components/herleitung";
import { Auswahl, Feld, Felder, Karte, Leer, Marke, Seitenkopf, Tabelle, rechts, type Ton } from "@/components/ui";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { heute } from "@/lib/datum";
import { archivFilter, berichtFilter } from "@/lib/daten/quartalsbericht";
import { BERICHT_ARTEN } from "@/lib/bericht";
import { erlaubt } from "@/lib/daten/portfolio";
import { vorlagenFilter } from "@/lib/daten/vorlagen";
import { formatierer } from "@/lib/format";
import { KONTENRAHMEN } from "@/lib/jahresabschluss";
import { letztesQuartal, vorquartal } from "@/lib/quartalsbericht";
import { berichtErstellen } from "./aktionen";
import { berichtArchivieren } from "./archiv/aktionen";

const STATUS_TON: Record<"ENTWURF" | "FREIGEGEBEN" | "VERWORFEN", Ton> = { ENTWURF: "warnung", FREIGEGEBEN: "gut", VERWORFEN: "neutral" };

export default async function BerichteSeite({ searchParams }: PageProps<"/berichte">) {
  const kontext = await pruefeZugriff("berichte");
  const sp = await searchParams;
  const artFilter = BERICHT_ARTEN.find((a) => a === sp.art);
  const sicht = await sichtbarkeit(kontext);
  const t = texte(kontext.mandant.sprache);
  const tq = t.quartalsbericht;
  const f = formatierer(kontext.mandant);
  const schreiben = darf(kontext.rechte, "berichte", "schreiben");
  const tw = t.berichtswesen;
  const [berichte, gesellschaften, kredite, archiv, vorlagen] = await Promise.all([
    kontext.db.quartalsbericht.findMany({
      where: berichtFilter(kontext.rolle, sicht.gesellschaftIds),
      orderBy: [{ jahr: "desc" }, { quartal: "desc" }, { erstelltAm: "desc" }],
      take: 200,
      select: { id: true, jahr: true, quartal: true, status: true, erstelltVonName: true, erstelltAm: true, freigegebenVonName: true, freigegebenAm: true, gesellschaft: { select: { name: true } } },
    }),
    kontext.db.gesellschaft.findMany({ where: { id: erlaubt(sicht.gesellschaftIds) }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    kontext.db.kredit.findMany({ where: { gesellschaftId: erlaubt(sicht.gesellschaftIds) }, orderBy: { bezeichnung: "asc" }, select: { id: true, bezeichnung: true, kreditnummer: true, gesellschaft: { select: { name: true } } } }),
    kontext.db.bericht.findMany({
      where: { AND: [archivFilter(kontext.rolle, sicht.gesellschaftIds), artFilter ? { art: artFilter } : {}] },
      orderBy: [{ erstelltAm: "desc" }],
      take: 200,
      select: { id: true, art: true, titel: true, stichtag: true, status: true, erstelltVonName: true, erstelltAm: true, freigegebenVonName: true, freigegebenAm: true, inhalt: true },
    }),
    schreiben
      ? kontext.db.berichtsvorlage.findMany({ where: { status: "AKTIV", ...vorlagenFilter(sicht) }, orderBy: [{ name: "asc" }, { version: "desc" }], select: { id: true, name: true, version: true, format: true, berichtArt: true, gesellschaft: { select: { name: true } } } })
      : [],
  ]);
  const quartale: Array<{ jahr: number; quartal: number }> = [];
  for (let q = letztesQuartal(heute()), i = 0; i < 8; i++, q = vorquartal(q.jahr, q.quartal)) quartale.push(q);

  return (
    <div className="max-w-6xl space-y-6">
      <Seitenkopf titel={t.navigation.berichte} beschreibung={t.seiten.berichte} />

      {schreiben && (
        <Karte titel={tw.neu}>
          <p className="mb-3 text-sm text-slate-600">
            {tw.hinweis} <Begriff k="VierAugen" t={t} />
          </p>
          <Formular aktion={berichtArchivieren} absenden={tw.erstellen} laeuftText={tw.laeuft}>
            <Felder>
              <Auswahl name="art" label={tw.art} wert="BANKBERICHT" pflicht optionen={(["BANKBERICHT", "PRUEFUNGSUNTERLAGEN", "JAHRESABSCHLUSS"] as const).map((a) => ({ wert: a, text: tw.arten[a] }))} />
              <Auswahl
                name="umfang"
                label={tw.umfang}
                pflicht
                wert={gesellschaften[0] ? `g:${gesellschaften[0].id}` : undefined}
                optionen={[
                  ...gesellschaften.map((g) => ({ wert: `g:${g.id}`, text: fuelle(tw.umfangGesellschaft, { name: g.name }) })),
                  ...kredite.map((k) => ({ wert: `k:${k.id}`, text: fuelle(tw.umfangKredit, { name: `${[k.bezeichnung, k.kreditnummer].filter(Boolean).join(" · ")} (${k.gesellschaft.name})` }) })),
                ]}
              />
              <Feld name="stichtag" label={tw.stichtag} typ="date" wert={heute()} hinweis={tw.stichtagHinweis} />
              <Auswahl
                name="geschaeftsjahr"
                label={t.pruefungsunterlagen.geschaeftsjahr}
                hinweis={tw.jahrHinweis}
                wert={String(Number(heute().slice(0, 4)) - 1)}
                optionen={Array.from({ length: 8 }, (_, i) => String(Number(heute().slice(0, 4)) - i)).map((j) => ({ wert: j, text: j }))}
              />
              <Auswahl
                name="vorlageId"
                label={t.vorlagen.formular.vorlage}
                hinweis={t.vorlagen.formular.hinweis}
                leerText={t.vorlagen.formular.ohne}
                optionen={vorlagen.map((v) => ({
                  wert: v.id,
                  text: fuelle(t.vorlagen.formular.eintrag, { name: v.name, version: v.version, format: v.format, art: tw.arten[v.berichtArt], gesellschaft: v.gesellschaft ? `, ${v.gesellschaft.name}` : "" }),
                }))}
              />
              <Auswahl name="kontenrahmen" label={t.jahresabschluss.kontenrahmen} hinweis={t.jahresabschluss.kontenrahmenHinweis} wert="SKR03" optionen={KONTENRAHMEN.map((k) => ({ wert: k, text: k }))} />
            </Felder>
          </Formular>
          <p className="mt-3 text-sm">
            <Link href="/berichte/vorlagen" className="text-teal-700 hover:underline" data-vorlagen-link>
              {t.vorlagen.titel}
            </Link>
          </p>
        </Karte>
      )}

      <Karte titel={tw.archiv}>
        <nav className="mb-3 flex flex-wrap gap-2 text-sm" data-art-filter aria-label={tw.art}>
          {[null, ...BERICHT_ARTEN.filter((a) => a !== "INVESTORENBERICHT")].map((a) => (
            <Link key={a ?? "alle"} href={a ? `/berichte?art=${a}` : "/berichte"} className={`rounded-full px-3 py-1 ring-1 ring-inset ${a === (artFilter ?? null) ? "bg-slate-800 text-white ring-slate-800" : "text-slate-700 ring-slate-300 hover:bg-slate-50"}`}>
              {a ? tw.arten[a] : tw.alleArten}
            </Link>
          ))}
          <Link href="/analysen" className="ml-auto text-teal-700 hover:underline">
            {t.analysen.fenster.erstellen}
          </Link>
        </nav>
        {archiv.length === 0 ? (
          <Leer>{tw.keine}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{tw.spalten.titel}</th>
                <th>{tw.spalten.art}</th>
                <th>{tw.spalten.stichtag}</th>
                <th>{tw.spalten.status}</th>
                <th className={rechts}>{tw.spalten.luecken}</th>
                <th>{tw.spalten.erstellt}</th>
                <th>{tw.spalten.freigabe}</th>
              </tr>
            </thead>
            <tbody>
              {archiv.map((b) => (
                <tr key={b.id} data-archiv={b.status}>
                  <td>
                    <Link href={`/berichte/archiv/${b.id}`} className="font-medium hover:underline">
                      {b.titel}
                    </Link>
                  </td>
                  <td>{tw.arten[b.art]}</td>
                  <td data-sortwert={b.stichtag.toISOString().slice(0, 10)}>{f.datum(b.stichtag)}</td>
                  <td>
                    <Marke ton={STATUS_TON[b.status]}>{tq.stati[b.status]}</Marke>
                  </td>
                  <td className={rechts}>{(b.inhalt as { luecken?: unknown[] } | null)?.luecken?.length ?? 0}</td>
                  <td className="text-sm" data-sortwert={b.erstelltAm.toISOString()}>{fuelle(tw.erstelltVon, { name: b.erstelltVonName, datum: f.datumZeit(b.erstelltAm) })}</td>
                  <td className="text-sm">{b.freigegebenAm ? fuelle(tw.erstelltVon, { name: b.freigegebenVonName ?? "", datum: f.datumZeit(b.freigegebenAm) }) : "–"}</td>
                </tr>
              ))}
            </tbody>
          </Tabelle>
        )}
      </Karte>

      {schreiben && (
        <Karte titel={tq.neu}>
          <p className="mb-3 text-sm text-slate-600">
            {tq.neuHinweis} <Begriff k="VierAugen" t={t} />
          </p>
          <Formular aktion={berichtErstellen} absenden={tq.erstellen} laeuftText={tq.laeuft}>
            <Felder>
              <Auswahl name="umfang" label={tq.umfang} wert="portfolio" pflicht optionen={[{ wert: "portfolio", text: tq.portfolio }, ...gesellschaften.map((g) => ({ wert: g.id, text: g.name }))]} />
              <Auswahl name="quartal" label={tq.quartal} wert={`${quartale[0].jahr}-${quartale[0].quartal}`} pflicht optionen={quartale.map((q) => ({ wert: `${q.jahr}-${q.quartal}`, text: fuelle(tq.quartalWert, q) }))} />
            </Felder>
          </Formular>
        </Karte>
      )}

      <Karte titel={tq.liste}>
        {berichte.length === 0 ? (
          <Leer>{tq.keine}</Leer>
        ) : (
          <Tabelle>
            <thead>
              <tr>
                <th>{tq.spalten.quartal}</th>
                <th>{tq.spalten.umfang}</th>
                <th>{tq.spalten.status}</th>
                <th>{tq.spalten.erstellt}</th>
                <th>{tq.spalten.freigabe}</th>
              </tr>
            </thead>
            <tbody>
              {berichte.map((b) => (
                <tr key={b.id} data-bericht={b.status}>
                  <td>
                    <Link href={`/berichte/${b.id}`} className="font-medium hover:underline">
                      {fuelle(tq.quartalWert, { jahr: b.jahr, quartal: b.quartal })}
                    </Link>
                  </td>
                  <td>{b.gesellschaft?.name ?? tq.portfolio}</td>
                  <td>
                    <Marke ton={STATUS_TON[b.status]}>{tq.stati[b.status]}</Marke>
                  </td>
                  <td className="text-sm">{fuelle(tq.erstelltVon, { name: b.erstelltVonName, datum: f.datumZeit(b.erstelltAm) })}</td>
                  <td className="text-sm">{b.freigegebenAm ? fuelle(tq.erstelltVon, { name: b.freigegebenVonName ?? "", datum: f.datumZeit(b.freigegebenAm) }) : "–"}</td>
                </tr>
              ))}
            </tbody>
          </Tabelle>
        )}
      </Karte>

      <Glossar begriffe={["VierAugen", "JNKM", "LTV", "DSCR", "ICR", "DebtYield", "Headroom"]} t={t} />
    </div>
  );
}
