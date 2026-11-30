/**
 * Prüfung für „Demo zurücksetzen“ (reine Logik, getestet in test/demo-reset.test.ts).
 * Zurücksetzen darf nur ein Admin, nur einen als Demo gekennzeichneten Mandanten mit hinterlegtem
 * Demo-Datensatz, nicht in „Ansicht als …“ und nur, wenn der Mandantenname exakt eingetippt wurde.
 */

/** Slugs der Mandanten, für die ein Demo-Datensatz zum Neuaufbau hinterlegt ist. */
export const DEMO_DATENSAETZE = ["cr-demo"] as const;

export type DemoResetAblehnung = "keinAdmin" | "ansichtAls" | "keinDemo" | "keinDatensatz" | "nameFalsch";

export function pruefeDemoReset(
  mandant: { name: string; slug: string; istDemo: boolean },
  wer: { rolle: string; ansichtAls: boolean },
  eingabe: string,
): DemoResetAblehnung | null {
  if (wer.ansichtAls) return "ansichtAls";
  if (wer.rolle !== "ADMIN") return "keinAdmin";
  if (!mandant.istDemo) return "keinDemo";
  if (!(DEMO_DATENSAETZE as readonly string[]).includes(mandant.slug)) return "keinDatensatz";
  if (eingabe.trim() !== mandant.name) return "nameFalsch";
  return null;
}
