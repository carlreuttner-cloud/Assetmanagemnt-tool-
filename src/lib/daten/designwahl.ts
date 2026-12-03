import "server-only";
import { basisDb } from "@/lib/db/client";
import type { Kontext } from "@/lib/auth/kontext";
import { DESIGN_STANDARD, FARBSCHEMA_STANDARD, type Design, type Farbschema } from "@/lib/farben";

/**
 * Eigene Wahl des Designs (Klassisch, Modern, Warm) des angemeldeten Benutzers im aktiven Mandanten.
 * Reine Anzeige-Einstellung: ändert keine fachlichen Daten und steht deshalb nicht im Änderungsprotokoll.
 * Bei „Ansicht als …“ wird die Wahl des Admins gespeichert, nicht die des angesehenen Benutzers.
 */
export async function speichereDesignwahl(kontext: Kontext, design: Design): Promise<void> {
  await basisDb.mitgliedschaft.updateMany({ where: { mandantId: kontext.mandant.id, benutzerId: kontext.benutzer.id }, data: { design } });
}

/** Voreinstellung des Designs für den Mandanten ändern (mit Eintrag im Änderungsprotokoll). Die eigene Wahl einzelner Benutzer bleibt. */
export async function speichereDesignVoreinstellung(kontext: Kontext, design: Design): Promise<void> {
  const vorher = kontext.design?.voreinstellung ?? DESIGN_STANDARD;
  if (vorher === design) return;
  await basisDb.$transaction([
    basisDb.mandant.update({ where: { id: kontext.mandant.id }, data: { design } }),
    basisDb.aenderungsprotokoll.create({
      data: {
        mandantId: kontext.mandant.id,
        benutzerId: kontext.benutzer.id,
        tabelle: "Mandant",
        datensatzId: kontext.mandant.id,
        aktion: "GEAENDERT",
        alteWerte: { design: vorher },
        neueWerte: { design },
      },
    }),
  ]);
}

/** Wie viele Benutzer des Mandanten ein eigenes Design gewählt haben. */
export async function zaehleDesignwahl(kontext: Kontext): Promise<{ anzahl: number; gesamt: number }> {
  const [anzahl, gesamt] = await Promise.all([
    basisDb.mitgliedschaft.count({ where: { mandantId: kontext.mandant.id, design: { not: null } } }),
    basisDb.mitgliedschaft.count({ where: { mandantId: kontext.mandant.id } }),
  ]);
  return { anzahl, gesamt };
}

/**
 * Eigene Wahl des Farbschemas (hell, dunkel, automatisch) des angemeldeten Benutzers im aktiven Mandanten.
 * Reine Anzeige-Einstellung wie das Design: ändert keine fachlichen Daten, kein Eintrag im Änderungsprotokoll.
 */
export async function speichereFarbschemawahl(kontext: Kontext, farbschema: Farbschema): Promise<void> {
  await basisDb.mitgliedschaft.updateMany({ where: { mandantId: kontext.mandant.id, benutzerId: kontext.benutzer.id }, data: { farbschema } });
}

/** Voreinstellung des Farbschemas für den Mandanten ändern (mit Eintrag im Änderungsprotokoll). Die eigene Wahl einzelner Benutzer bleibt. */
export async function speichereFarbschemaVoreinstellung(kontext: Kontext, farbschema: Farbschema): Promise<void> {
  const vorher = kontext.farbschema?.voreinstellung ?? FARBSCHEMA_STANDARD;
  if (vorher === farbschema) return;
  await basisDb.$transaction([
    basisDb.mandant.update({ where: { id: kontext.mandant.id }, data: { farbschema } }),
    basisDb.aenderungsprotokoll.create({
      data: {
        mandantId: kontext.mandant.id,
        benutzerId: kontext.benutzer.id,
        tabelle: "Mandant",
        datensatzId: kontext.mandant.id,
        aktion: "GEAENDERT",
        alteWerte: { farbschema: vorher },
        neueWerte: { farbschema },
      },
    }),
  ]);
}

/** Wie viele Benutzer des Mandanten ein eigenes Farbschema gewählt haben. */
export async function zaehleFarbschemawahl(kontext: Kontext): Promise<{ anzahl: number; gesamt: number }> {
  const [anzahl, gesamt] = await Promise.all([
    basisDb.mitgliedschaft.count({ where: { mandantId: kontext.mandant.id, farbschema: { not: null } } }),
    basisDb.mitgliedschaft.count({ where: { mandantId: kontext.mandant.id } }),
  ]);
  return { anzahl, gesamt };
}
