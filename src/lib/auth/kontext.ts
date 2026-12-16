import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { basisDb } from "@/lib/db/client";
import { ausblendenAus, ausschnittAus, mandantDb, notizLeserAus } from "@/lib/db/mandant";
import type { Rolle } from "@/generated/prisma/enums";
import { reiterErlaubt, wirksameNavigation, type Navigationsart } from "@/lib/navigation";
import { alsDesign, alsFarbschema, wirksamesDesign, wirksamesFarbschema, type Design, type Farbschema } from "@/lib/farben";
import { ladeRechte, type Umfaenge } from "./lade-rechte";
import { darf, nurLesend, startseite, type Aktion, type Bereich, type Rechte } from "./rechte";
import type { Freigabe } from "./umfang";
import { heute, type IsoDatum } from "@/lib/datum";
import { gueltigerStand } from "@/lib/stand";

export const MANDANT_COOKIE = "aktiver_mandant";
/** „Ansicht als …“: Wert "<mandantId>|<mitgliedschaftId>", nur für Admins wirksam. */
export const ANSICHT_COOKIE = "ansicht_als";
/** Vom Proxy (src/proxy.ts) gesetzter Pfad der Anfrage, für die Prüfung der Reiter. */
/** Stichtags-Ansicht „Stand zum“: Wert "JJJJ-MM-TT"; nur Tage vor heute sind wirksam. */
export const STAND_COOKIE = "stand_zum";
export const PFAD_HEADER = "x-app-pfad";
/** Löscht eine ungültige Sitzung und leitet zur Anmeldung (siehe app/api/sitzung-beenden). */
export const SITZUNG_BEENDEN = "/api/sitzung-beenden";

export type Kontext = {
  /** Der angemeldete Benutzer (bei „Ansicht als …“ weiterhin der Admin, z. B. fürs Protokoll). */
  benutzer: { id: string; name: string; email: string };
  mandant: { id: string; name: string; waehrung: string; sprache: string };
  /** Grundrolle der wirksamen Mitgliedschaft */
  rolle: Rolle;
  /** Wirksame Mitgliedschaft (bei „Ansicht als …“ die des angesehenen Benutzers) */
  mitgliedschaftId: string;
  /** Wirksame Rechte aus Grundrolle, Gruppen und Einzelrechten */
  rechte: Rechte;
  /** Datenfreigaben und -sperren sowie der aufgelöste Umfang (Grundeinstellung, Ausschnitt je Bereich); siehe sichtbarkeit.ts */
  umfang: { freigaben: Freigabe[] } & Umfaenge;
  /** Bereich, den `pruefeZugriff` für diese Seite oder Aktion geprüft hat; bestimmt den Ausschnitt in `sichtbarkeit()` */
  bereich: Bereich | null;
  /** Gesetzt, wenn ein Admin die App als ein anderer Benutzer ansieht (nur lesen). */
  ansichtAls: { mitgliedschaftId: string; name: string; email: string } | null;
  /**
   * Stichtags-Ansicht „Stand zum“: gewählter Tag in der Vergangenheit, sonst null/fehlend (heute).
   * Ist er gesetzt, liest `db` nur Daten bis zu diesem Tag und alle Rechte sind nur lesend.
   * Den Stichtag einer Ansicht liefert `ansichtStichtag(kontext)`.
   */
  standZum?: IsoDatum | null;
  /** Datenbankzugriff zu einem anderen Stichtag (null = heute); siehe `kontextZum`. */
  dbZum?: (stand: IsoDatum | null, o?: { mitVerkauften?: boolean }) => ReturnType<typeof mandantDb>;
  /** Darstellung der Navigation: wirksame Art, eigene Wahl des Benutzers (null = Voreinstellung) und Voreinstellung des Mandanten. Fehlt außerhalb der Oberfläche (API, Tests) = „neu“. */
  navigation?: { art: Navigationsart; eigene: Navigationsart | null; voreinstellung: Navigationsart };
  /** Design der Oberfläche (nur Aussehen): wirksames Design, eigene Wahl (null = Voreinstellung) und Voreinstellung des Mandanten. Fehlt außerhalb der Oberfläche = „klassisch“. */
  design?: { art: Design; eigene: Design | null; voreinstellung: Design };
  /** Farbschema (hell, dunkel, automatisch; unabhängig vom Design): wirksam, eigene Wahl (null = Voreinstellung), Voreinstellung des Mandanten. Fehlt außerhalb der Oberfläche = „hell“. */
  farbschema?: { art: Farbschema; eigene: Farbschema | null; voreinstellung: Farbschema };
  /** Alle Mandanten des Benutzers, für den Mandantenwechsel. */
  mandanten: Array<{ id: string; name: string; rolle: Rolle }>;
  /** Datenbankzugriff, fest auf den aktiven Mandanten beschränkt (blendet gesperrte Details aus). */
  db: ReturnType<typeof mandantDb>;
};

/**
 * Liefert angemeldeten Benutzer, aktiven Mandanten, Rolle und wirksame Rechte.
 * Leitet zur Anmeldung um, wenn niemand angemeldet ist.
 * Wird pro Anfrage nur einmal ausgeführt (React `cache`).
 */
export const getKontext = cache(async (): Promise<Kontext> => {
  const session = await auth();
  const benutzerId = session?.user?.id;
  if (!benutzerId) redirect("/login");

  const benutzer = await basisDb.benutzer.findUnique({
    where: { id: benutzerId },
    include: {
      mitgliedschaften: {
        include: { mandant: true },
        orderBy: { mandant: { name: "asc" } },
      },
    },
  });
  // Sitzung zeigt auf einen gelöschten oder deaktivierten Benutzer (z. B. nach neuem Seed):
  // Cookies löschen, sonst leitet /login wegen der „Sitzung“ zurück (Endlosschleife).
  if (!benutzer || !benutzer.aktiv) redirect(SITZUNG_BEENDEN);
  if (benutzer.mitgliedschaften.length === 0) redirect("/kein-mandant");

  const keks = await cookies();
  const gewuenscht = keks.get(MANDANT_COOKIE)?.value;
  const mitgliedschaft =
    benutzer.mitgliedschaften.find((m) => m.mandantId === gewuenscht) ??
    // ohne Auswahl: der zuerst zugeordnete Mandant (die Liste selbst ist nach Namen sortiert)
    [...benutzer.mitgliedschaften].sort((a, b) => a.erstelltAm.getTime() - b.erstelltAm.getTime())[0];
  const mandant = mitgliedschaft.mandant;

  // „Ansicht als …“: nur ein Admin, nur innerhalb des aktiven Mandanten, nie als er selbst.
  let wirksam: { id: string; rolle: Rolle } = { id: mitgliedschaft.id, rolle: mitgliedschaft.rolle };
  let ansichtAls: Kontext["ansichtAls"] = null;
  const [ansichtMandant, ansichtId] = (keks.get(ANSICHT_COOKIE)?.value ?? "").split("|");
  if (mitgliedschaft.rolle === "ADMIN" && ansichtMandant === mandant.id && ansichtId && ansichtId !== mitgliedschaft.id) {
    const ziel = await basisDb.mitgliedschaft.findFirst({
      where: { id: ansichtId, mandantId: mandant.id },
      select: { id: true, rolle: true, benutzer: { select: { name: true, email: true } } },
    });
    if (ziel) {
      wirksam = { id: ziel.id, rolle: ziel.rolle };
      ansichtAls = { mitgliedschaftId: ziel.id, name: ziel.benutzer.name, email: ziel.benutzer.email };
    }
  }
  const standZum = gueltigerStand(keks.get(STAND_COOKIE)?.value, heute());
  // In der Stichtags-Ansicht ist nichts änderbar (wie bei „Ansicht als …“).
  const geladen = await ladeRechte(mandant.id, wirksam.id, wirksam.rolle, ansichtAls !== null);
  const { freigaben, umfang, gruppen } = geladen;
  const rechte = standZum ? nurLesend(geladen.rechte) : geladen.rechte;
  const dbZum = (stand: IsoDatum | null, o?: { mitVerkauften?: boolean }) =>
    mandantDb({
      mitVerkauften: o?.mitVerkauften,
      mandantId: mandant.id,
      benutzerId: benutzer.id,
      ausblenden: ausblendenAus(rechte),
      ausschnitt: ausschnittAus(umfang),
      notizen: notizLeserAus(wirksam.rolle, gruppen),
      stand: stand ?? undefined,
    });

  const kontext: Kontext = {
    benutzer: { id: benutzer.id, name: benutzer.name, email: benutzer.email },
    mandant: {
      id: mandant.id,
      name: mandant.name,
      waehrung: mandant.waehrung,
      sprache: benutzer.sprache ?? mandant.sprache,
    },
    rolle: wirksam.rolle,
    mitgliedschaftId: wirksam.id,
    rechte,
    umfang: { freigaben, ...umfang },
    bereich: null,
    ansichtAls,
    navigation: { art: wirksameNavigation(mitgliedschaft.navigation, mandant.navigation), eigene: mitgliedschaft.navigation, voreinstellung: mandant.navigation },
    design: { art: wirksamesDesign(mitgliedschaft.design, mandant.design), eigene: alsDesign(mitgliedschaft.design), voreinstellung: wirksamesDesign(null, mandant.design) },
    farbschema: { art: wirksamesFarbschema(mitgliedschaft.farbschema, mandant.farbschema), eigene: alsFarbschema(mitgliedschaft.farbschema), voreinstellung: wirksamesFarbschema(null, mandant.farbschema) },
    mandanten: benutzer.mitgliedschaften.map((m) => ({
      id: m.mandantId,
      name: m.mandant.name,
      rolle: m.rolle,
    })),
    standZum,
    dbZum,
    db: dbZum(standZum),
  };
  return kontext;
});

/** Derselbe Kontext lesend zu einem anderen Stichtag (null = heute), z. B. für den Vergleich zweier Stichtage. */
export function kontextZum(kontext: Kontext, stand: IsoDatum | null): Kontext {
  if (!kontext.dbZum) throw new Error("kontextZum: Kontext ohne dbZum");
  return { ...kontext, standZum: stand, db: kontext.dbZum(stand), rechte: nurLesend(kontext.rechte) };
}

export { ansichtStichtag } from "@/lib/stand";

export { dbMitVerkauften } from "./verkaufte";

/** Derselbe Kontext mit gemerktem Bereich (je Anfrage und Bereich ein Objekt). */
const mitBereich = cache((kontext: Kontext, bereich: Bereich): Kontext => ({ ...kontext, bereich }));

/**
 * Für Seiten und Server-Aktionen: bricht ab, wenn die Rechte den Bereich nicht erlauben oder
 * der Reiter der aufgerufenen Seite ausgeblendet ist (Pfad vom Proxy, auch bei Server-Aktionen).
 */
export async function pruefeZugriff(bereich: Bereich, aktion: Aktion = "lesen"): Promise<Kontext> {
  const kontext = await getKontext();
  const pfad = (await headers()).get(PFAD_HEADER);
  if (!darf(kontext.rechte, bereich, aktion) || (pfad && !reiterErlaubt(kontext.rechte, pfad))) {
    const start = startseite(kontext.rolle);
    redirect(pfad === start ? "/kein-zugriff" : start);
  }
  return mitBereich(kontext, bereich);
}
