import { describe, expect, it } from "vitest";
import { inhaltsRichtlinie, sicherheitsKopfzeilen } from "@/lib/sicherheit/kopfzeilen";
import { SPERRE, ipAusKopf, istDemoZugang, restMinuten, sperrzustand } from "@/lib/sicherheit/login-sperre";
import { kiErlaubt, pruefeUmgebung } from "@/lib/sicherheit/umgebung";

const jetzt = new Date("2026-11-30T12:00:00Z");
const vor = (minuten: number) => new Date(jetzt.getTime() - minuten * 60_000);

describe("Login-Sperre", () => {
  it("sperrt das Konto ab fünf Fehlversuchen in 15 Minuten, bis der fünftletzte herausfällt", () => {
    expect(sperrzustand([vor(1), vor(2), vor(3), vor(4)], [], jetzt).gesperrt).toBeNull();
    const z = sperrzustand([vor(1), vor(2), vor(3), vor(4), vor(10)], [], jetzt);
    expect(z.gesperrt).toBe("GESPERRT_KONTO");
    expect(z.bis).toEqual(new Date(vor(10).getTime() + 15 * 60_000));
    expect(restMinuten(z.bis!, jetzt)).toBe(5);
  });

  it("zählt Versuche außerhalb des Fensters nicht", () => {
    expect(sperrzustand([vor(1), vor(2), vor(3), vor(4), vor(16)], [], jetzt).gesperrt).toBeNull();
  });

  it("sperrt die IP-Adresse erst bei deutlich mehr Fehlversuchen", () => {
    const viele = (n: number) => Array.from({ length: n }, (_, i) => vor(i / 10));
    expect(sperrzustand([], viele(SPERRE.maxJeIp - 1), jetzt).gesperrt).toBeNull();
    expect(sperrzustand([], viele(SPERRE.maxJeIp), jetzt).gesperrt).toBe("GESPERRT_IP");
  });

  it("nimmt die IP-Adresse des eigenen Proxys (letzter Eintrag) und keine erfundenen Werte", () => {
    expect(ipAusKopf("1.2.3.4, 203.0.113.9")).toBe("203.0.113.9");
    expect(ipAusKopf("2001:DB8::1")).toBe("2001:db8::1");
    expect(ipAusKopf("<script>")).toBeNull();
    expect(ipAusKopf(null)).toBeNull();
  });

  it("erkennt Demo-Zugänge", () => {
    expect(istDemoZugang("Admin@demo.local")).toBe(true);
    expect(istDemoZugang("admin@cr-demo.local ")).toBe(true);
    expect(istDemoZugang("admin@demo.local.example.de")).toBe(false);
  });
});

describe("Umgebungsprüfung", () => {
  const gut = { AUTH_SECRET: "a".repeat(44), DATABASE_URL: "postgresql://immo:EinLangesPasswort1234@db:5432/immo", APP_URL: "https://app.example.de", PRODUKTION: "1" };

  it("verhindert den Start mit Platzhalter-Geheimnissen auch lokal", () => {
    expect(pruefeUmgebung({ AUTH_SECRET: "bitte-ersetzen", DATABASE_URL: gut.DATABASE_URL }).fehler).toHaveLength(1);
    expect(pruefeUmgebung({ AUTH_SECRET: gut.AUTH_SECRET, DATABASE_URL: "postgresql://immo:bitte-ersetzen@db:5432/immo" }).fehler).toHaveLength(1);
    expect(pruefeUmgebung({}).fehler).toHaveLength(2);
  });

  it("warnt lokal bei kurzen Geheimnissen und verweigert sie im Produktionsbetrieb", () => {
    const kurz = { AUTH_SECRET: "kurz-aber-kein-platzhalter", DATABASE_URL: "postgresql://immo:immo@db:5432/immo" };
    expect(pruefeUmgebung(kurz)).toMatchObject({ fehler: [], warnungen: [expect.any(String), expect.any(String)] });
    expect(pruefeUmgebung({ ...kurz, PRODUKTION: "1", APP_URL: "https://x.de" }).fehler).toHaveLength(2);
  });

  it("verlangt im Produktionsbetrieb https, keine Demo-Zugänge und einen langen Webhook-Schlüssel", () => {
    expect(pruefeUmgebung(gut)).toEqual({ fehler: [], warnungen: [] });
    expect(pruefeUmgebung({ ...gut, APP_URL: "http://app.example.de" }).fehler).toHaveLength(1);
    expect(pruefeUmgebung({ ...gut, SEED_PASSWORT: "irgendetwas" }).fehler).toHaveLength(1);
    expect(pruefeUmgebung({ ...gut, EINGANG_MAIL_DOMAIN: "eingang.example.de", EINGANG_MAIL_SCHLUESSEL: "kurz" }).fehler).toHaveLength(1);
  });

  it("gibt die KI im Produktionsbetrieb erst nach bestätigtem AVV frei", () => {
    expect(kiErlaubt({ ANTHROPIC_API_KEY: "sk-ant-x" })).toBe(true);
    expect(kiErlaubt({ ANTHROPIC_API_KEY: "sk-ant-x", PRODUKTION: "1" })).toBe(false);
    expect(kiErlaubt({ ANTHROPIC_API_KEY: "sk-ant-x", PRODUKTION: "1", KI_AVV_BESTAETIGT: "ja" })).toBe(true);
    expect(kiErlaubt({ PRODUKTION: "1", KI_AVV_BESTAETIGT: "ja" })).toBe(false);
    expect(pruefeUmgebung({ ...gut, ANTHROPIC_API_KEY: "sk-ant-x" }).warnungen).toHaveLength(1);
  });
});

describe("Sicherheits-Kopfzeilen", () => {
  it("erlauben nur eigene Quellen und kein Einbetten auf fremden Seiten", () => {
    const csp = inhaltsRichtlinie(false);
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).not.toMatch(/https?:|\*/);
  });

  it("setzen HSTS nur im Produktions-Build und immer nosniff", () => {
    const namen = (e: boolean) => sicherheitsKopfzeilen(e).map((k) => k.key);
    expect(namen(false)).toContain("Strict-Transport-Security");
    expect(namen(true)).not.toContain("Strict-Transport-Security");
    expect(namen(true)).toEqual(expect.arrayContaining(["Content-Security-Policy", "X-Content-Type-Options", "X-Frame-Options", "Referrer-Policy", "Permissions-Policy"]));
  });
});
