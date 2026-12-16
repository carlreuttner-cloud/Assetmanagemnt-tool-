import type { IsoDatum } from "@/lib/datum";
import { heute } from "@/lib/datum";
import { bedingungInAuswahl, leseBedingung } from "./stand";
import "server-only";
import { istIntern, notizBedingung, type NotizLeser } from "@/lib/notizen";
import { basisDb } from "./client";
import { aktiveTransaktion } from "./transaktion";

/**
 * Mandantenfähiger Datenbankzugriff.
 *
 * `mandantDb({ mandantId, benutzerId })` liefert einen Prisma-Client, der
 *  1. bei jedem Lesen, Ändern und Löschen automatisch `mandantId` in die Bedingung setzt,
 *  2. bei jedem Anlegen `mandantId` setzt (abweichende Werte werden abgelehnt),
 *  3. prüft, dass verknüpfte Datensätze (hausId, kreditId, ...) zum selben Mandanten gehören,
 *  4. jede Änderung ins Änderungsprotokoll schreibt.
 *
 * Bekannte Grenze: Verschachtelte Schreibvorgänge (z. B. `create` mit `einheiten: { create: ... }`)
 * werden nicht durchgereicht. Sie scheitern an der Pflichtspalte `mandantId`, sind also nicht
 * unsicher, aber auch nicht nutzbar. Bitte Datensätze einzeln anlegen.
 */

export type DbKontext = {
  mandantId: string;
  /** Wer die Änderung auslöst; null für Systemvorgänge (z. B. Seed). */
  benutzerId: string | null;
  /**
   * Rechte, die schon beim Lesen durchgesetzt werden (zweite Sicherung neben den Seiten):
   * - `mieter`: ohne „Hausverwaltungsdetails“ werden Mieternamen und Kontaktdaten in allen
   *   Ergebnissen ersetzt und Dokumente zu Einheiten und Mietverhältnissen ausgeblendet.
   * - `dokumenttypen`: nur Dokumente dieser Kategorien (null = alle).
   */
  ausblenden?: { mieter: boolean; dokumenttypen: string[] | null };
  /**
   * Ausschnitt je Bereich, der schon beim Lesen gilt (überall, auch in Suche, Exporten, Berichten
   * und im KI-Assistenten): Bewertungen (Verkehrswerte, Gutachten, DCF- und Exit-Rechnungen) nur
   * für diese Häuser, Dokumente nur zu diesen Gesellschaften und Häusern. Fehlt = keine Einschränkung.
   */
  ausschnitt?: { bewertung?: DbUmfang; dokumente?: DbUmfang };
  /**
   * Leser von Notizen: Nicht interne Benutzer (Investor, Hausverwaltung, Extern) bekommen nur
   * Notizen, die für eine ihrer Gruppen freigegeben sind. Fehlt = interner Leser (keine Einschränkung).
   */
  notizen?: NotizLeser;
  /**
   * Stichtags-Ansicht „Stand zum“: gelesen wird nur, was bis zu diesem Tag gilt (src/lib/db/stand.ts).
   * Fehlt = heutiger Stand.
   */
  stand?: IsoDatum;
  /**
   * Verkaufte Häuser mitlesen (Reiter „Verkaufte Häuser“, Prüfungen vor dem Ändern). Fehlt = Häuser, die
   * zum Stichtag (`stand`, sonst heute) verkauft sind, samt Einheiten, Mietverträgen usw. ausblenden
   * (`bestandBedingung` in src/lib/db/stand.ts).
   */
  mitVerkauften?: boolean;
};

export type DbUmfang = { gesellschaftIds: string[] | "alle"; hausIds: string[] | "alle" };

/** Modelle des Bereichs „Bewertungen“; alle hängen über `hausId` an einem Haus. */
export const BEWERTUNG_MODELLE = ["Verkehrswert", "Gutachten", "DcfRechnung", "Exitrechnung"];
/** Modelle, die fest an einem Dokument hängen (Relation `dokument`). */
export const DOKUMENT_KINDER = ["DokumentSeite", "Vertragsauslese", "TransaktionsraumDokument", "Zahlauslese"];
/** Listen-Relationen auf eingeschränkte Modelle (für `include`/`select` verschachtelter Abfragen). */
const AUSSCHNITT_RELATIONEN: Record<string, "bewertung" | "dokumente" | "notizen"> = {
  notizen: "notizen",
  verkehrswerte: "bewertung",
  gutachten: "bewertung",
  dcfRechnungen: "bewertung",
  exitrechnungen: "bewertung",
  dokumente: "dokumente",
};

const inOderGesetzt = (ids: string[] | "alle") => (ids === "alle" ? { not: null } : { in: ids });

/** Bedingung für Bewertungen im Ausschnitt (undefined = keine Einschränkung). */
export function bewertungBedingung(u: DbUmfang | undefined): Daten | undefined {
  return !u || u.hausIds === "alle" ? undefined : { hausId: { in: u.hausIds } };
}

/**
 * Bedingung für Dokumente im Ausschnitt: Maßgeblich ist der engste Bezug des Dokuments (Haus, sonst
 * Einheit, Mietverhältnis, Kredit, Gesellschaft). Dokumente ohne Bezug sind im Ausschnitt nicht sichtbar.
 */
export function dokumentAusschnitt(u: DbUmfang | undefined): Daten | undefined {
  if (!u || (u.hausIds === "alle" && u.gesellschaftIds === "alle")) return undefined;
  const h = inOderGesetzt(u.hausIds);
  const g = inOderGesetzt(u.gesellschaftIds);
  return {
    OR: [
      { hausId: h },
      { hausId: null, einheit: { hausId: h } },
      { hausId: null, einheitId: null, mietverhaeltnis: { einheit: { hausId: h } } },
      { hausId: null, einheitId: null, mietverhaeltnisId: null, kredit: { gesellschaftId: g } },
      { hausId: null, einheitId: null, mietverhaeltnisId: null, kreditId: null, gesellschaftId: g },
    ],
  };
}

const und = (where: Daten, zusatz: Daten): Daten => {
  const bisher = where.AND === undefined ? [] : Array.isArray(where.AND) ? where.AND : [where.AND];
  // Eindeutige Felder (id) bleiben oben stehen, damit findUnique weiter funktioniert.
  return { ...where, AND: [...bisher, zusatz] };
};

/** Relationen, die auf ein Haus führen (dort ist `gutachten` eine Liste; an Verkehrswert, Vertragsauslese und Vertragsangabe ein einzelner Bezug). */
const HAUS_RELATIONEN = ["haus", "haeuser"];

/**
 * Setzt die Ausschnitt-Bedingungen in verschachtelte Listen-Relationen (`include`/`select`, auch
 * `_count`), damit z. B. `haus.findMany({ include: { verkehrswerte: true } })` nichts außerhalb liefert.
 * `modell` ist das Modell der Abfrage; `gutachten` wird nur unter einem Haus gefiltert.
 */
export function ausschnittInAuswahl(args: Daten, bedingungen: { bewertung?: Daten; dokumente?: Daten; notizen?: Daten }, modell?: string): Daten {
  if (!bedingungen.bewertung && !bedingungen.dokumente && !bedingungen.notizen) return args;
  const ebene = (auswahl: unknown, eltern: string | undefined): unknown => {
    if (!auswahl || typeof auswahl !== "object") return auswahl;
    const aus: Daten = {};
    for (const [k, v] of Object.entries(auswahl as Daten)) {
      const liste = AUSSCHNITT_RELATIONEN[k] && (k !== "gutachten" || eltern === "Haus");
      const bedingung = liste ? bedingungen[AUSSCHNITT_RELATIONEN[k]] : undefined;
      const kind = HAUS_RELATIONEN.includes(k) ? "Haus" : undefined;
      if (k === "_count" && v && typeof v === "object") aus[k] = { ...(v as Daten), select: ebene((v as Daten).select, eltern) };
      else if (v === false || v === undefined || v === null) aus[k] = v;
      else if (bedingung) {
        const o = v === true ? {} : gehe(v as Daten, kind);
        aus[k] = { ...o, where: o.where ? { AND: [o.where, bedingung] } : bedingung };
      } else aus[k] = typeof v === "object" ? gehe(v as Daten, kind) : v;
    }
    return aus;
  };
  const gehe = (a: Daten, m: string | undefined): Daten => ({ ...a, ...(a.include ? { include: ebene(a.include, m) } : {}), ...(a.select ? { select: ebene(a.select, m) } : {}) });
  return gehe(args, modell);
}

/** Ersatz für ausgeblendete Mieternamen. */
export const MIETER_AUSGEBLENDET = "Mieter (ausgeblendet)";

const MIETER_FELDER = ["email", "telefon", "notiz"];

function maskiereMieterObjekt(m: Daten): Daten {
  const kopie: Daten = { ...m };
  if ("name" in kopie) kopie.name = MIETER_AUSGEBLENDET;
  for (const f of MIETER_FELDER) if (f in kopie) kopie[f] = null;
  return kopie;
}

/**
 * Ersetzt Mieternamen in einem Abfrageergebnis (auch verschachtelt): Datensätze des Modells
 * Mieter, jede Relation `mieter` und Textfelder `mieter` (z. B. MieterstandZeile).
 */
export function maskiereMieter(wert: unknown, istMieter = false): unknown {
  if (Array.isArray(wert)) return wert.map((x) => maskiereMieter(x, istMieter));
  if (wert === null || typeof wert !== "object" || wert instanceof Date || !(Object.getPrototypeOf(wert) === Object.prototype)) return wert;
  const aus: Daten = {};
  for (const [k, v] of Object.entries(wert as Daten)) {
    if (k === "mieter" && typeof v === "string") aus[k] = MIETER_AUSGEBLENDET;
    else if (k === "mieter" && v && typeof v === "object") aus[k] = maskiereMieter(v, true);
    else aus[k] = maskiereMieter(v);
  }
  return istMieter ? maskiereMieterObjekt(aus) : aus;
}

/** Bedingung für sichtbare Dokumente bei eingeschränkten Rechten (undefined = keine Einschränkung). */
export function dokumentBedingung(ausblenden: DbKontext["ausblenden"]): Daten | undefined {
  if (!ausblenden) return undefined;
  const teile: Daten[] = [];
  if (ausblenden.dokumenttypen) teile.push({ kategorie: { in: ausblenden.dokumenttypen } });
  if (ausblenden.mieter) teile.push({ einheitId: null, mietverhaeltnisId: null });
  return teile.length === 0 ? undefined : { AND: teile };
}

/** Modelle ohne eigene Spalte `mandantId`. */
const OHNE_MANDANT = new Set(["Mandant", "Benutzer"]);
/** Modelle, deren Änderungen nicht protokolliert werden. */
const OHNE_PROTOKOLL = new Set(["Aenderungsprotokoll", "Wertquelle", "Mandant", "Benutzer", "KiAnalyse", "KiVorschlag", "KiFrage", "Lesezeichen", "DokumentSeite", "Einspielsitzung", "Einspielnachricht", "KiVerbrauch"]);

/** Fremdschlüssel, deren Ziel zum selben Mandanten gehören muss. */
const FREMDSCHLUESSEL: Record<string, string> = {
  gesellschaftId: "gesellschaft",
  hausId: "haus",
  einheitId: "einheit",
  mieterId: "mieter",
  mietverhaeltnisId: "mietverhaeltnis",
  kreditId: "kredit",
  tilgungsplanId: "tilgungsplan",
  mitgliedschaftId: "mitgliedschaft",
  bauteilId: "bauteil",
  briefvorlageId: "briefvorlage",
  briefserieId: "briefserie",
  verkehrswertId: "verkehrswert",
  vorgabeId: "dokumentvorgabe",
  gesellschafterId: "gesellschafter",
  portfolioId: "portfolio",
  dokumentId: "dokument",
  massnahmeId: "massnahme",
  uploadLinkId: "uploadLink",
  eingangMailId: "eingangMail",
  sicherheitId: "sicherheit",
  abrufId: "kapitalabruf",
  abrufPositionId: "kapitalabrufPosition",
  planjahrId: "planjahr",
  standId: "mieterstand",
  hausverwaltungId: "hausverwaltung",
  importvorgangId: "importvorgang",
  gruppeId: "benutzergruppe",
  ausleseId: "vertragsauslese",
  hvAusleseId: "hvBerichtAuslese",
  hvKontoId: "hvKonto",
  eingangId: "eingang",
  vorlageId: "berichtsvorlage",
  vorgaengerId: "berichtsvorlage",
  aufgabeId: "aufgabe",
  versicherungId: "versicherung",
  berichtId: "bericht",
};
/** Gleiche Prüfung für die Relationsschreibweise `haus: { connect: { id } }`. */
const RELATIONEN: Record<string, string> = Object.fromEntries(
  Object.values(FREMDSCHLUESSEL).map((m) => [m, m]),
);

type Daten = Record<string, unknown>;
type Delegate = {
  findUnique(args: unknown): Promise<Daten | null>;
  findMany(args: unknown): Promise<Daten[]>;
  count(args: unknown): Promise<number>;
};

/** Prisma-Zugriff eines Modells auf dem Basis-Client bzw. in der laufenden Transaktion. */
function delegate(name: string, client: unknown = basisDb): Delegate {
  const schluessel = name.charAt(0).toLowerCase() + name.slice(1);
  return (client as Record<string, Delegate>)[schluessel];
}

function alsJson(wert: unknown) {
  // Decimal und Date werden dabei zu Text; genau so soll es im Protokoll stehen.
  return wert == null ? undefined : JSON.parse(JSON.stringify(wert));
}

function istRelationsObjekt(wert: unknown): wert is Daten {
  return (
    typeof wert === "object" &&
    wert !== null &&
    ("connect" in wert || "create" in wert || "connectOrCreate" in wert)
  );
}

/** Leser-Angabe für Notizen aus Grundrolle und Gruppen (intern = keine Einschränkung). */
export function notizLeserAus(rolle: string, gruppen: Array<{ id: string }>): NotizLeser | undefined {
  return istIntern(rolle) ? undefined : { intern: false, gruppenIds: gruppen.map((g) => g.id) };
}

/** Ausschnitte der Bereiche, die in der Datenbankschicht gelten (Bewertungen, Dokumente). */
export function ausschnittAus(umfang: { bereiche: { bewertung?: DbUmfang; dokumente?: DbUmfang } }): DbKontext["ausschnitt"] {
  const { bewertung, dokumente } = umfang.bereiche;
  return bewertung || dokumente ? { bewertung, dokumente } : undefined;
}

/** Ausblendungen aus den Rechten eines Benutzers (Hausverwaltungsdetails, Dokumenttypen); gleich für Anmeldung und API-Schlüssel. */
export function ausblendenAus(rechte: { hausverwaltungsdetails: boolean; dokumenttypen: string[] | "alle" }): NonNullable<DbKontext["ausblenden"]> {
  return { mieter: !rechte.hausverwaltungsdetails, dokumenttypen: rechte.dokumenttypen === "alle" ? null : rechte.dokumenttypen };
}

export function mandantDb(ctx: DbKontext) {
  const { mandantId, benutzerId, ausblenden, ausschnitt } = ctx;
  const notizFilter = notizBedingung(ctx.notizen);
  if (!mandantId) throw new Error("mandantDb ohne mandantId aufgerufen");
  /** Laufende Transaktion (src/lib/db/transaktion.ts): dann geht alles, auch Prüfungen und Protokoll, über sie. */
  const roh = () => aktiveTransaktion(mandantId)?.client ?? basisDb;
  const typBedingung = dokumentBedingung(ausblenden);
  const dokAusschnitt = dokumentAusschnitt(ausschnitt?.dokumente);
  const bewBedingung = bewertungBedingung(ausschnitt?.bewertung);
  // Dokumente: Typen (Rechte) und Ausschnitt gelten zusammen.
  const dokBedingung = typBedingung && dokAusschnitt ? { AND: [typBedingung, dokAusschnitt] } : (typBedingung ?? dokAusschnitt);
  const auswahlBedingungen = { bewertung: bewBedingung, dokumente: dokBedingung, notizen: notizFilter };

  /** Leseabfragen: Dokumente nach Rechten filtern. */
  function mitRechten(model: string, where: Daten): Daten {
    // Vertragsauslesen und -angaben zu Mietverträgen enthalten Zitate mit Mieterdaten.
    if (ausblenden?.mieter && (model === "Vertragsauslese" || model === "Vertragsangabe")) {
      const bisher = where.AND === undefined ? [] : Array.isArray(where.AND) ? where.AND : [where.AND];
      where = { ...where, AND: [...bisher, { mietverhaeltnisId: null }] };
    }
    // Notizen: interne nie für nicht interne Leser; Notizen an Dokumenten folgen deren Sichtbarkeit.
    if (model === "Notiz") {
      if (notizFilter) where = und(where, notizFilter);
      if (dokBedingung) where = und(where, { OR: [{ dokumentId: null }, { dokument: dokBedingung }] });
      return where;
    }
    if (model === "NotizGruppe") return notizFilter ? und(where, { notiz: notizFilter }) : where;
    if (bewBedingung && BEWERTUNG_MODELLE.includes(model)) where = und(where, bewBedingung);
    // Auslesen und Angaben aus Gutachten hängen am Gutachten und folgen dessen Ausschnitt.
    if (bewBedingung && (model === "Vertragsauslese" || model === "Vertragsangabe")) where = und(where, { OR: [{ gutachtenId: null }, { gutachten: bewBedingung }] });
    if (!dokBedingung) return where;
    if (model === "Dokument") return und(where, dokBedingung);
    if (DOKUMENT_KINDER.includes(model)) return und(where, { dokument: dokBedingung });
    return where;
  }

  function mitMandant(where: unknown): Daten {
    const w = (where ?? {}) as Daten;
    if (w.mandantId !== undefined && w.mandantId !== mandantId) {
      throw new Error("Zugriff auf fremden Mandanten verweigert");
    }
    return { ...w, mandantId };
  }

  function datenMitMandant(daten: unknown): Daten {
    const d = { ...((daten ?? {}) as Daten) };
    if (d.mandantId !== undefined && d.mandantId !== mandantId) {
      throw new Error("Anlegen für fremden Mandanten verweigert");
    }
    if ("mandant" in d) throw new Error("Relation `mandant` wird automatisch gesetzt");
    // Prisma erlaubt keine Mischung aus Skalar-FK und Relationsobjekten.
    if (Object.values(d).some(istRelationsObjekt)) {
      delete d.mandantId;
      d.mandant = { connect: { id: mandantId } };
    } else {
      d.mandantId = mandantId;
    }
    return d;
  }

  async function pruefeVerknuepfungen(daten: unknown) {
    if (!daten || typeof daten !== "object") return;
    const d = daten as Daten;
    const pruefungen: Array<[string, string]> = [];
    for (const [feld, modell] of Object.entries(FREMDSCHLUESSEL)) {
      const id = d[feld];
      if (typeof id === "string") pruefungen.push([modell, id]);
    }
    for (const [feld, modell] of Object.entries(RELATIONEN)) {
      const rel = d[feld] as Daten | undefined;
      const id = (rel?.connect as Daten | undefined)?.id;
      if (typeof id === "string") pruefungen.push([modell, id]);
    }
    for (const [modell, id] of pruefungen) {
      const anzahl = await delegate(modell, roh()).count({ where: { id, mandantId } });
      if (anzahl === 0) {
        throw new Error(`Verknüpfter Datensatz ${modell}/${id} gehört nicht zu diesem Mandanten`);
      }
    }
  }

  async function protokolliere(
    tabelle: string,
    eintraege: Array<{ id: string; aktion: "ERSTELLT" | "GEAENDERT" | "GELOESCHT"; alt?: unknown; neu?: unknown }>,
  ) {
    if (OHNE_PROTOKOLL.has(tabelle) || eintraege.length === 0) return;
    const t = aktiveTransaktion(mandantId);
    // Innerhalb eines Imports wird jede Änderung mit ihm verknüpft (für Importprotokoll und Rückgängig).
    const imImport = t?.importvorgangId ? t : null;
    await (t?.client ?? basisDb).aenderungsprotokoll.createMany({
      data: eintraege.map((e) => ({
        mandantId,
        benutzerId,
        tabelle,
        datensatzId: e.id,
        aktion: e.aktion,
        alteWerte: alsJson(e.alt),
        neueWerte: alsJson(e.neu),
        importvorgangId: imImport?.importvorgangId ?? null,
        importReihenfolge: imImport ? ++imImport.reihenfolge : null,
        fundstelle: imImport?.fundstelle?.slice(0, 300) ?? null,
      })),
    });
  }

  return basisDb.$extends({
    name: "mandant",
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query: direkt }) {
          if (!model || OHNE_MANDANT.has(model)) return direkt(args);
          const a = { ...(args as Daten) };
          const t = aktiveTransaktion(mandantId);
          const tabelle = delegate(model, t?.client ?? basisDb);
          // In einer Transaktion läuft die Abfrage selbst über deren Verbindung (sonst sähe sie z. B. eben angelegte Datensätze nicht).
          const query = (x: unknown): Promise<unknown> =>
            t ? (delegate(model, t.client) as unknown as Record<string, (y: unknown) => Promise<unknown>>)[operation](x) : direkt(x as typeof args);

          switch (operation) {
            case "findUnique":
            case "findUniqueOrThrow":
            case "findFirst":
            case "findFirstOrThrow":
            case "findMany":
            case "count":
            case "aggregate":
            case "groupBy": {
              a.where = mitRechten(model, mitMandant(a.where));
              const lesen = { stand: ctx.stand, bestandAm: ctx.mitVerkauften ? undefined : (ctx.stand ?? heute()) };
              const zumStand = leseBedingung(model, lesen);
              if (zumStand) a.where = und(a.where as Daten, zumStand);
              const auswahl = ausschnittInAuswahl(a, auswahlBedingungen, model);
              const ergebnis = await query(bedingungInAuswahl(auswahl, model, (kind) => leseBedingung(kind, lesen)) as typeof args);
              return ausblenden?.mieter && operation !== "count" && operation !== "aggregate" ? maskiereMieter(ergebnis, model === "Mieter") : ergebnis;
            }

            case "create": {
              a.data = datenMitMandant(a.data);
              await pruefeVerknuepfungen(a.data);
              const neu = (await query(a as typeof args)) as Daten;
              await protokolliere(model, [{ id: neu.id as string, aktion: "ERSTELLT", neu }]);
              return neu;
            }

            case "createMany":
            case "createManyAndReturn": {
              const liste = Array.isArray(a.data) ? a.data : [a.data];
              a.data = liste.map((d) => datenMitMandant(d));
              for (const d of a.data as Daten[]) await pruefeVerknuepfungen(d);
              if (operation === "createMany" && !OHNE_PROTOKOLL.has(model)) {
                // Für das Protokoll werden die IDs gebraucht.
                const neu = (await (roh() as unknown as Record<string, { createManyAndReturn(x: unknown): Promise<Daten[]> }>)[
                  model.charAt(0).toLowerCase() + model.slice(1)
                ].createManyAndReturn(a)) as Daten[];
                await protokolliere(model, neu.map((n) => ({ id: n.id as string, aktion: "ERSTELLT" as const, neu: n })));
                return { count: neu.length };
              }
              const ergebnis = await query(a as typeof args);
              if (Array.isArray(ergebnis)) {
                await protokolliere(model, (ergebnis as Daten[]).map((n) => ({ id: n.id as string, aktion: "ERSTELLT" as const, neu: n })));
              }
              return ergebnis;
            }

            case "update": {
              a.where = mitMandant(a.where);
              await pruefeVerknuepfungen(a.data);
              const alt = await tabelle.findUnique({ where: a.where });
              const neu = (await query(a as typeof args)) as Daten;
              await protokolliere(model, [{ id: neu.id as string, aktion: "GEAENDERT", alt, neu }]);
              return neu;
            }

            case "upsert": {
              a.where = mitMandant(a.where);
              a.create = datenMitMandant(a.create);
              await pruefeVerknuepfungen(a.create);
              await pruefeVerknuepfungen(a.update);
              const alt = await tabelle.findUnique({ where: a.where });
              const neu = (await query(a as typeof args)) as Daten;
              await protokolliere(model, [
                { id: neu.id as string, aktion: alt ? "GEAENDERT" : "ERSTELLT", alt, neu },
              ]);
              return neu;
            }

            case "delete": {
              a.where = mitMandant(a.where);
              const alt = (await query(a as typeof args)) as Daten;
              await protokolliere(model, [{ id: alt.id as string, aktion: "GELOESCHT", alt }]);
              return alt;
            }

            case "updateMany":
            case "updateManyAndReturn": {
              a.where = mitMandant(a.where);
              await pruefeVerknuepfungen(a.data);
              const alte = await tabelle.findMany({ where: a.where });
              const ergebnis = await query(a as typeof args);
              const neue = await tabelle.findMany({
                where: { id: { in: alte.map((x) => x.id) }, mandantId },
              });
              const neuNachId = new Map(neue.map((n) => [n.id, n]));
              await protokolliere(
                model,
                alte.map((x) => ({ id: x.id as string, aktion: "GEAENDERT" as const, alt: x, neu: neuNachId.get(x.id) })),
              );
              return ergebnis;
            }

            case "deleteMany": {
              a.where = mitMandant(a.where);
              const alte = await tabelle.findMany({ where: a.where });
              const ergebnis = await query(a as typeof args);
              await protokolliere(model, alte.map((x) => ({ id: x.id as string, aktion: "GELOESCHT" as const, alt: x })));
              return ergebnis;
            }

            default:
              // Unbekannte Operation lieber ablehnen als ungefiltert durchlassen.
              throw new Error(`Operation ${operation} ist im Mandantenzugriff nicht freigegeben`);
          }
        },
      },
    },
  });
}

export type MandantDb = ReturnType<typeof mandantDb>;
