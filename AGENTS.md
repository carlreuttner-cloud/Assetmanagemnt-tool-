<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Funktionsübersicht aktuell halten

- Jede neue oder geänderte Funktion gehört in `docs/funktionsuebersicht.md`: Name, ein Satz was sie tut, ein Satz Nutzen, Klickpfad, Status (fertig, teilweise, geplant). Neue Kennzahlen, Importe, Berichte und Rollen in die jeweilige Tabelle.
- „fertig“ nur, wenn die Funktion im Browser mit dem Demo-Mandanten geprüft ist. Einschränkungen ehrlich nennen.
- Danach das PDF neu erzeugen: `node scripts/funktionsuebersicht-pdf.mjs` (schreibt `docs/Funktionsuebersicht.pdf`, in der App unter Analyse → Hilfe).
