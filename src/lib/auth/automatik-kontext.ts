import "server-only";
import { texte } from "@/i18n";
import { basisDb } from "@/lib/db/client";
import { ausblendenAus, ausschnittAus, mandantDb } from "@/lib/db/mandant";
import type { Kontext } from "./kontext";
import { ladeRechte } from "./lade-rechte";

/**
 * Kontext ohne Benutzer für Import-Adresse und Team-Postfach: Die Pipeline läuft mit dem ganzen Datenbestand des
 * Mandanten, schreibt aber nur über dieselben Wege wie das Fenster (ein Importvorgang, rückgängig machbar).
 * Im Protokoll steht kein Benutzer; der Importvorgang ist als „automatisch“ bzw. mit seiner Quelle gekennzeichnet.
 * Wird nie für eine Anfrage aus der Oberfläche benutzt (dort gilt immer `pruefeZugriff`).
 */
export async function automatikKontext(mandantId: string): Promise<Kontext> {
  const mandant = await basisDb.mandant.findUniqueOrThrow({ where: { id: mandantId }, select: { id: true, name: true, waehrung: true, sprache: true } });
  // Keine Mitgliedschaft: Es gelten die Rechte der Grundrolle ohne Einzelrechte und ohne Datenfreigaben.
  const { rechte, freigaben, umfang } = await ladeRechte(mandant.id, "automatik", "ADMIN");
  const t = texte(mandant.sprache);
  return {
    // Bewusst ohne Benutzer-ID: Fremdschlüssel auf den Benutzer bleiben leer.
    benutzer: { id: null as unknown as string, name: t.importAdresse.automatikName, email: "" },
    mandant,
    rolle: "ADMIN",
    mitgliedschaftId: "automatik",
    rechte,
    umfang: { freigaben, ...umfang },
    bereich: "einspielen",
    ansichtAls: null,
    mandanten: [],
    db: mandantDb({ mandantId: mandant.id, benutzerId: null, ausblenden: ausblendenAus(rechte), ausschnitt: ausschnittAus(umfang) }),
  };
}
