// Erzeugt src/lib/db/relationen.ts aus prisma/schema.prisma: je Modell die Relationsfelder mit Zielmodell.
// Wird von der Stichtags-Ansicht gebraucht, um verschachtelte Abfragen zu filtern (src/lib/db/stand.ts).
// Aufruf nach Schemaänderungen: node scripts/relationen-erzeugen.mjs (test/relationen.test.ts prüft den Stand).
import { readFileSync, writeFileSync } from "node:fs";

export function relationenAusSchema(schema) {
  const modelle = [...schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)].map((m) => ({ name: m[1], rumpf: m[2] }));
  const namen = new Set(modelle.map((m) => m.name));
  const graph = {};
  for (const m of modelle) {
    const felder = {};
    for (const zeile of m.rumpf.split("\n")) {
      const f = zeile.match(/^\s+(\w+)\s+(\w+)(\[\]|\?)?(\s|$)/);
      if (f && namen.has(f[2])) felder[f[1]] = f[2] + (f[3] === "[]" ? "[]" : "");
    }
    graph[m.name] = felder;
  }
  return graph;
}

/** Je Modell die Felder vom Typ Json (für „Rückgängig“: leere Json-Felder brauchen DbNull statt null). */
export function jsonFelderAusSchema(schema) {
  const aus = {};
  for (const m of schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)) {
    const felder = [...m[2].matchAll(/^\s+(\w+)\s+Json\??(\s|$)/gm)].map((f) => f[1]);
    if (felder.length) aus[m[1]] = felder;
  }
  return aus;
}

export function relationenDatei(schema) {
  const graph = relationenAusSchema(schema);
  const zeilen = Object.entries(graph).map(([m, f]) => `  ${m}: ${JSON.stringify(f)},`);
  const json = Object.entries(jsonFelderAusSchema(schema)).map(([m, f]) => `  ${m}: ${JSON.stringify(f)},`);
  return `// Erzeugt von scripts/relationen-erzeugen.mjs aus prisma/schema.prisma. Nicht von Hand ändern.\n// Je Modell: Relationsfeld → Zielmodell ("[]" = Liste).\nexport const RELATIONEN_GRAPH: Record<string, Record<string, string>> = {\n${zeilen.join("\n")}\n};\n\n// Je Modell: Felder vom Typ Json.\nexport const JSON_FELDER: Record<string, string[]> = {\n${json.join("\n")}\n};\n`;
}

if (process.argv[1]?.endsWith("relationen-erzeugen.mjs")) {
  writeFileSync("src/lib/db/relationen.ts", relationenDatei(readFileSync("prisma/schema.prisma", "utf8")));
  console.log("src/lib/db/relationen.ts geschrieben");
}
