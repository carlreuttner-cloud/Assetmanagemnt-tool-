import { describe, expect, it } from "vitest";
import { domainErlaubt, konfigurierteAnbieter, ssoEmail } from "@/lib/auth/sso";

describe("Anmeldung über Firmenkonto", () => {
  it("Anbieter nur mit allen Zugangsdaten aktiv", () => {
    expect(konfigurierteAnbieter({})).toEqual([]);
    expect(konfigurierteAnbieter({ AUTH_GOOGLE_ID: "x", AUTH_GOOGLE_SECRET: "y" }).map((a) => a.id)).toEqual(["google"]);
    expect(konfigurierteAnbieter({ AUTH_MICROSOFT_ENTRA_ID_ID: "x", AUTH_MICROSOFT_ENTRA_ID_SECRET: "y" })).toEqual([]);
    expect(konfigurierteAnbieter({ AUTH_MICROSOFT_ENTRA_ID_ID: "x", AUTH_MICROSOFT_ENTRA_ID_SECRET: "y", AUTH_MICROSOFT_ENTRA_ID_ISSUER: "https://login.microsoftonline.com/t/v2.0/" }).map((a) => a.id)).toEqual(["microsoft-entra-id"]);
  });

  it("Domain-Einschränkung", () => {
    expect(domainErlaubt("a@firma.de", {})).toBe(true);
    expect(domainErlaubt("a@Firma.de", { SSO_DOMAINS: "firma.de, @tochter.de" })).toBe(true);
    expect(domainErlaubt("a@tochter.de", { SSO_DOMAINS: "firma.de, @tochter.de" })).toBe(true);
    expect(domainErlaubt("a@fremd.de", { SSO_DOMAINS: "firma.de" })).toBe(false);
  });

  it("E-Mail aus dem Profil: Google nur bestätigt, Microsoft auch über preferred_username", () => {
    expect(ssoEmail("google", { email: "A@Firma.de", email_verified: true }, null, {})).toBe("a@firma.de");
    expect(ssoEmail("google", { email: "a@firma.de", email_verified: false }, null, {})).toBeNull();
    expect(ssoEmail("microsoft-entra-id", { preferred_username: "b@firma.de" }, null, {})).toBe("b@firma.de");
    expect(ssoEmail("microsoft-entra-id", { email: "c@fremd.de" }, null, { SSO_DOMAINS: "firma.de" })).toBeNull();
    expect(ssoEmail("microsoft-entra-id", {}, null, {})).toBeNull();
  });
});
