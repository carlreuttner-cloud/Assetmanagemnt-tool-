"use server";

import { refresh } from "next/cache";
import { fuelle, texte } from "@/i18n";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { MAX_LOGO_KB, MIN_KONTRAST, kontrast, logoTyp, normalisiereFarbe } from "@/lib/branding";
import { entferne, speichere } from "@/lib/dateispeicher";
import { EingabeFehler, fuehreAus, type AktionsErgebnis } from "@/lib/formular";

/** Branding speichern: Name, Farbe (mit Kontrastprüfung), Fußzeile und optional ein neues Logo. */
export async function markeSpeichern(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const kontext = await pruefeZugriff("benutzerverwaltung", "schreiben");
    const t = texte(kontext.mandant.sprache);
    const tb = t.branding;
    const db = kontext.db;
    const text = (k: string, max: number) => {
      const w = String(fd.get(k) ?? "").trim();
      return w ? w.slice(0, max) : null;
    };
    const anzeigename = text("anzeigename", 120);
    const fusszeile = text("fusszeile", 160);
    let farbe: string | null = null;
    if (fd.get("eigeneFarbe") === "on") {
      farbe = normalisiereFarbe(String(fd.get("farbe") ?? ""));
      if (!farbe) throw new EingabeFehler(tb.farbeUngueltig);
      const k = kontrast(farbe, "#ffffff");
      if (k < MIN_KONTRAST) throw new EingabeFehler(fuelle(tb.kontrastZuGering, { wert: k.toFixed(1).replace(".", ","), min: String(MIN_KONTRAST).replace(".", ",") }));
    }
    const vorher = await db.mandantmarke.findFirst({ select: { id: true, logoPfad: true } });
    let logo: { logoPfad: string | null; logoMime: string | null; logoName: string | null } | null = null;
    const datei = fd.get("logo");
    if (datei instanceof File && datei.size > 0) {
      if (datei.size > MAX_LOGO_KB * 1024) throw new EingabeFehler(fuelle(tb.logoZuGross, { kb: MAX_LOGO_KB }));
      const daten = new Uint8Array(await datei.arrayBuffer());
      const mime = logoTyp(daten);
      if (!mime) throw new EingabeFehler(tb.logoTyp);
      const pfad = await speichere(kontext.mandant.id, "branding", mime === "image/png" ? "png" : "jpg", daten);
      logo = { logoPfad: pfad, logoMime: mime, logoName: datei.name.slice(0, 200) };
    } else if (fd.get("logoEntfernen") === "on") logo = { logoPfad: null, logoMime: null, logoName: null };
    const daten = { anzeigename, farbe, fusszeile, ...(logo ?? {}) };
    if (vorher) await db.mandantmarke.update({ where: { id: vorher.id }, data: daten });
    else await db.mandantmarke.create({ data: daten as never });
    if (logo && vorher?.logoPfad) await entferne(vorher.logoPfad).catch(() => undefined);
    refresh();
    return { ok: tb.gespeichert };
  });
}
