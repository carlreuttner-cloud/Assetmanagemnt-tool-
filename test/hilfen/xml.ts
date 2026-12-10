/** Prüft mit xmllint, ob XML wohlgeformt ist. Ohne xmllint: null (Test überspringt das Parsen). */
import { execFileSync } from "node:child_process";

export function hatXmllint(): boolean {
  try {
    execFileSync("xmllint", ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

/** Fehlermeldung von xmllint oder null, wenn das XML wohlgeformt ist. */
export function xmlFehler(xml: Uint8Array | string): string | null {
  try {
    execFileSync("xmllint", ["--noout", "--nonet", "-"], { input: typeof xml === "string" ? xml : Buffer.from(xml), stdio: ["pipe", "ignore", "pipe"] });
    return null;
  } catch (e) {
    return String((e as { stderr?: Buffer }).stderr ?? e).slice(0, 500);
  }
}
