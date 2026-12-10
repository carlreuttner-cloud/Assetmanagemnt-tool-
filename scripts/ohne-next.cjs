/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * Für Dienste ohne Webserver (Hintergrunddienst, Test-Mailserver): Module der App laden Hilfen aus Next.js
 * (`notFound`, `redirect`, `refresh` …), die außerhalb des Webservers nicht ladbar sind. Hier werden sie durch
 * `next-ersatz.cjs` ersetzt. Aufruf: `tsx --require ./scripts/ohne-next.cjs …`.
 */
const Module = require("node:module");
const ersatz = require.resolve("./next-ersatz.cjs");
const original = Module._resolveFilename;
Module._resolveFilename = function (anfrage, ...rest) {
  if (anfrage === "next/navigation" || anfrage === "next/cache" || anfrage === "next/headers") return ersatz;
  return original.call(this, anfrage, ...rest);
};
