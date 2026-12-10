import "server-only";
import { fuelle, type Texte } from "@/i18n";
import { FELDER as VERTRAG_FELDER, type VertragsArt } from "@/lib/vertragsauslese";
import { ladeAbgeloeste } from "./wertfassung";
import { datumFormat } from "@/lib/intl";
import type { Kontext } from "@/lib/auth/kontext";
import { darf } from "@/lib/auth/rechte";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { fundFeld, ibanLesbar, type SuchArt, type Suchbegriff, type Treffer } from "@/lib/suche";
import { erlaubt } from "./portfolio";

export type SuchErgebnis = Array<{ art: SuchArt; treffer: Treffer[]; mehr: boolean }>;

const ci = (wert: string) => ({ contains: wert, mode: "insensitive" as const });

/**
 * Globale Suche über die Daten des Tools (nicht über Dokumentinhalte). Berücksichtigt Rechte
 * und Sichtbarkeit, aber bewusst nicht die Portfolio-Auswahl: gesucht wird immer im ganzen Bestand.
 */
export async function suche(kontext: Kontext, s: Suchbegriff, t: Texte, proArt = 5): Promise<SuchErgebnis> {
  const { db, rechte } = kontext;
  const sicht = await sichtbarkeit(kontext);
  const take = proArt + 1;
  const tf = t.suche.felder;
  const ergebnis: SuchErgebnis = [];
  const fuege = (art: SuchArt, liste: Treffer[]) => {
    if (liste.length > 0) ergebnis.push({ art, treffer: liste.slice(0, proArt), mehr: liste.length > proArt });
  };

  const aufgaben: Array<Promise<void>> = [];

  if (darf(rechte, "gesellschaften")) {
    aufgaben.push(
      db.gesellschaft
        .findMany({
          where: {
            id: erlaubt(sicht.gesellschaftIds),
            OR: [{ name: ci(s.text) }, { registernummer: ci(s.text) }, { steuernummer: ci(s.text) }, { rechtsform: ci(s.text) }],
          },
          orderBy: { name: "asc" },
          take,
          select: { id: true, name: true, rechtsform: true, registernummer: true, steuernummer: true, portfolio: { select: { name: true } } },
        })
        .then((liste) =>
          fuege(
            "gesellschaft",
            liste.map((g) => ({
              art: "gesellschaft",
              id: g.id,
              titel: g.name,
              unter: [g.rechtsform, g.portfolio?.name].filter(Boolean).join(" · ") || null,
              href: `/gesellschaften/${g.id}`,
              ...fundFeld(g.name, [[tf.registernummer, g.registernummer], [tf.steuernummer, g.steuernummer]], s),
            })),
          ),
        ),
    );
    aufgaben.push(
      db.kredit
        .findMany({
          where: {
            gesellschaftId: erlaubt(sicht.gesellschaftIds),
            OR: [
              { bezeichnung: ci(s.text) },
              { bank: ci(s.text) },
              { kreditnummer: ci(s.text) },
              { kreditnummer: ci(s.kompakt) },
              { iban: ci(s.kompakt) },
            ],
          },
          orderBy: { bezeichnung: "asc" },
          take,
          select: { id: true, bezeichnung: true, bank: true, kreditnummer: true, iban: true, gesellschaft: { select: { name: true } } },
        })
        .then((liste) =>
          fuege(
            "kredit",
            liste.map((k) => {
              const fund = fundFeld(k.bezeichnung, [[tf.iban, k.iban], [tf.kreditnummer, k.kreditnummer], [tf.bank, k.bank]], s);
              return {
                art: "kredit",
                id: k.id,
                titel: k.bezeichnung,
                unter: [k.bank, k.gesellschaft.name].filter(Boolean).join(" · "),
                href: `/gesellschaften/kredite/${k.id}`,
                feld: fund.feld,
                fundstelle: fund.feld === tf.iban && fund.fundstelle ? ibanLesbar(fund.fundstelle) : fund.fundstelle,
              };
            }),
          ),
        ),
    );
  }

  if (darf(rechte, "haeuser")) {
    aufgaben.push(
      db.haus
        .findMany({
          where: { id: erlaubt(sicht.hausIds), OR: [{ bezeichnung: ci(s.text) }, { strasse: ci(s.text) }, { ort: ci(s.text) }, { plz: { startsWith: s.kompakt } }] },
          orderBy: { bezeichnung: "asc" },
          take,
          select: { id: true, bezeichnung: true, strasse: true, plz: true, ort: true, gesellschaft: { select: { name: true } } },
        })
        .then((liste) =>
          fuege(
            "haus",
            liste.map((h) => ({
              art: "haus",
              id: h.id,
              titel: h.bezeichnung,
              unter: [[h.plz, h.ort].filter(Boolean).join(" "), h.gesellschaft.name].filter(Boolean).join(" · "),
              href: `/haeuser/${h.id}`,
              ...fundFeld(h.bezeichnung, [[tf.strasse, h.strasse], [tf.ort, [h.plz, h.ort].filter(Boolean).join(" ")]], s),
            })),
          ),
        ),
    );
    aufgaben.push(
      db.einheit
        .findMany({
          where: { hausId: erlaubt(sicht.hausIds), OR: [{ bezeichnung: ci(s.text) }, { lage: ci(s.text) }] },
          orderBy: [{ haus: { bezeichnung: "asc" } }, { bezeichnung: "asc" }],
          take,
          select: { id: true, bezeichnung: true, lage: true, haus: { select: { id: true, bezeichnung: true } } },
        })
        .then((liste) =>
          fuege(
            "einheit",
            liste.map((e) => ({
              art: "einheit",
              id: e.id,
              titel: `${e.bezeichnung} · ${e.haus.bezeichnung}`,
              unter: e.lage,
              href: `/haeuser/${e.haus.id}#einheit-${e.id}`,
              ...fundFeld(e.bezeichnung, [[tf.lage, e.lage]], s),
            })),
          ),
        ),
    );
  }

  if (darf(rechte, "mieter")) {
    const hausFilter = erlaubt(sicht.hausIds);
    aufgaben.push(
      db.mieter
        .findMany({
          where: {
            OR: [{ name: ci(s.text) }, { email: ci(s.text) }, { telefon: ci(s.kompakt) }],
            ...(hausFilter ? { mietverhaeltnisse: { some: { einheit: { hausId: hausFilter } } } } : {}),
          },
          orderBy: { name: "asc" },
          take,
          select: {
            id: true,
            name: true,
            email: true,
            telefon: true,
            mietverhaeltnisse: {
              where: hausFilter ? { einheit: { hausId: hausFilter } } : undefined,
              orderBy: { beginn: "desc" },
              take: 1,
              select: { einheit: { select: { bezeichnung: true, haus: { select: { bezeichnung: true } } } } },
            },
          },
        })
        .then((liste) =>
          fuege(
            "mieter",
            liste.map((m) => {
              const mv = m.mietverhaeltnisse[0];
              return {
                art: "mieter",
                id: m.id,
                titel: m.name,
                unter: mv ? `${mv.einheit.haus.bezeichnung} · ${mv.einheit.bezeichnung}` : null,
                href: `/mieter/personen/${m.id}`,
                ...fundFeld(m.name, [[tf.email, m.email], [tf.telefon, m.telefon]], s),
              };
            }),
          ),
        ),
    );
  }

  // Abgelöste Fassungen (frühere Stände aus „Daten einspielen“): nur hier und im ⓘ auffindbar, nie in Listen.
  aufgaben.push(
    (async () => {
      const liste = (await ladeAbgeloeste(db, { suche: s.text }, 40)) as Array<Awaited<ReturnType<typeof ladeAbgeloeste>>[number] & { tabelle?: string }>;
      if (liste.length === 0) return;
      const ids = (tabelle: string) => [...new Set(liste.filter((x) => x.tabelle === tabelle).map((x) => x.datensatzId))];
      const hausFilter = erlaubt(sicht.hausIds);
      const [kredite, mv, policen] = await Promise.all([
        darf(rechte, "gesellschaften") && ids("Kredit").length ? db.kredit.findMany({ where: { id: { in: ids("Kredit") }, gesellschaftId: erlaubt(sicht.gesellschaftIds) }, select: { id: true, bezeichnung: true } }) : [],
        darf(rechte, "mieter") && ids("Mietverhaeltnis").length
          ? db.mietverhaeltnis.findMany({ where: { id: { in: ids("Mietverhaeltnis") }, ...(hausFilter ? { einheit: { hausId: hausFilter } } : {}) }, select: { id: true, mieter: { select: { name: true } }, einheit: { select: { bezeichnung: true } } } })
          : [],
        darf(rechte, "haeuser") && ids("Versicherung").length
          ? db.versicherung.findMany({ where: { id: { in: ids("Versicherung") }, gesellschaftId: erlaubt(sicht.gesellschaftIds), ...(hausFilter ? { OR: [{ hausId: null }, { hausId: hausFilter }] } : {}) }, select: { id: true, versicherer: true, policennummer: true } })
          : [],
      ]);
      const vf = t.vertragsauslese.felder as Record<string, string>;
      const feldName = (art: VertragsArt, feld: string) => vf[VERTRAG_FELDER[art].find((d) => (d.spalte ?? d.feld) === feld)?.feld ?? feld] ?? feld;
      const ziel = (x: (typeof liste)[number]): { titel: string; href: string; art: VertragsArt } | null => {
        if (x.tabelle === "Kredit") {
          const k = kredite.find((y) => y.id === x.datensatzId);
          return k ? { titel: k.bezeichnung, href: `/gesellschaften/kredite/${k.id}`, art: "KREDITVERTRAG" } : null;
        }
        if (x.tabelle === "Mietverhaeltnis") {
          const m = mv.find((y) => y.id === x.datensatzId);
          return m ? { titel: `${m.mieter.name} · ${m.einheit.bezeichnung}`, href: `/mieter/vertraege/${m.id}`, art: "MIETVERTRAG" } : null;
        }
        if (x.tabelle === "Versicherung") {
          const v = policen.find((y) => y.id === x.datensatzId);
          return v ? { titel: [v.versicherer, v.policennummer].filter(Boolean).join(" "), href: `/versicherungen/${v.id}`, art: "VERSICHERUNG" } : null;
        }
        return null;
      };
      fuege(
        "fassung",
        liste.flatMap((x): Treffer[] => {
          const z = ziel(x);
          if (!z) return [];
          const feld = feldName(z.art, x.feld);
          const unter = x.abgeloestAm ? fuelle(t.suche.fassungUnter, { feld, datum: datumFormat(kontext.mandant.sprache, { dateStyle: "medium", timeZone: "Europe/Berlin" }).format(x.abgeloestAm) }) : fuelle(t.suche.fassungOhneDatum, { feld });
          return [{ art: "fassung", id: x.id, titel: z.titel, unter, href: z.href, feld: tf.frueherWert, fundstelle: (x.wert ?? "").slice(0, 120) || null }];
        }),
      );
    })(),
  );

  await Promise.all(aufgaben);
  const reihenfolge: SuchArt[] = ["gesellschaft", "haus", "einheit", "mieter", "kredit", "fassung"];
  return ergebnis.sort((a, b) => reihenfolge.indexOf(a.art) - reihenfolge.indexOf(b.art));
}
