// Hilfsskript für einrichten.sh (ohne zusätzliche Werkzeuge im Container):
//   node .devcontainer/db-pruefen.mjs warten   → wartet, bis die Datenbank Verbindungen annimmt
//   node .devcontainer/db-pruefen.mjs mandanten → gibt die Zahl der Mandanten aus (0 = leere Datenbank)
import pg from "pg";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL fehlt (.env prüfen).");
  process.exit(1);
}

async function einmal(sql) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return sql ? await client.query(sql) : null;
  } finally {
    await client.end();
  }
}

const befehl = process.argv[2];
if (befehl === "warten") {
  for (let i = 0; i < 90; i++) {
    try {
      await einmal("SELECT 1");
      process.exit(0);
    } catch {
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  console.error("Die Datenbank ist nach 3 Minuten nicht erreichbar.");
  process.exit(1);
} else if (befehl === "mandanten") {
  const ergebnis = await einmal('SELECT count(*)::int AS anzahl FROM "Mandant"');
  console.log(ergebnis.rows[0].anzahl);
} else {
  console.error("Aufruf: db-pruefen.mjs warten|mandanten");
  process.exit(1);
}
