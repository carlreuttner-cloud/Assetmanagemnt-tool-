/**
 * Sicherheits-Kopfzeilen für alle Antworten (Produktionsreife). Reine Funktion, verwendet in
 * next.config.ts. Die Content-Security-Policy erlaubt nur eigene Quellen; es gibt keine fremden
 * Skripte, Schriften oder Kartendienste. 'unsafe-inline' für Skripte ist nötig, weil Next.js
 * kleine Inline-Skripte ausliefert (ein Nonce je Anfrage wäre der nächste Härtungsschritt).
 */
export function inhaltsRichtlinie(entwicklung: boolean): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${entwicklung ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self'${entwicklung ? " ws: wss:" : ""}`,
    // Dokumentvorschau (PDF) aus der eigenen App im Rahmen
    "frame-src 'self' blob:",
    "frame-ancestors 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

export function sicherheitsKopfzeilen(entwicklung: boolean): Array<{ key: string; value: string }> {
  return [
    { key: "Content-Security-Policy", value: inhaltsRichtlinie(entwicklung) },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "SAMEORIGIN" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    // HSTS wirkt nur über HTTPS; über HTTP (lokal) ignoriert der Browser die Kopfzeile.
    ...(entwicklung ? [] : [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }]),
  ];
}
