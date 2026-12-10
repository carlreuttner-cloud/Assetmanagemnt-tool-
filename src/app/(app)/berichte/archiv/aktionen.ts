"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { fuelle, texte } from "@/i18n";
import { pruefeBezug, pruefeSichtbar } from "@/lib/auth/datensatz";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { sichtbarkeit } from "@/lib/auth/sichtbarkeit";
import { freigabeMoeglich, pruefstellen, type Abschnitt, type BerichtInhalt } from "@/lib/bericht";
import { offeneTextpunkte } from "@/lib/analyse/inhalt";
import { ladeMitTexten } from "@/lib/daten/analyse";
import { TEXT_ARTEN, pruefeBerichtstext, berichtstextNachricht, demoBerichtstext, type GeprueftesTextErgebnis } from "@/lib/berichtstext";
import { baueBankbericht } from "@/lib/daten/bankbericht";
import { baueJahresabschluss } from "@/lib/daten/jahresabschluss";
import { formatierer } from "@/lib/format";
import { fremdeZahlen, KONTENRAHMEN } from "@/lib/jahresabschluss";
import { fuehreBerichtstextDurch, KiFehler, kiModus } from "@/lib/ki-claude";
import { nachVorlage, type VorlagenStruktur, type Zuordnung } from "@/lib/vorlagen";
import { bauePruefungsunterlagen } from "@/lib/daten/pruefungsunterlagen";
import { alsDbDatum, heute } from "@/lib/datum";
import { EingabeFehler, formularLeser, fuehreAus, type AktionsErgebnis } from "@/lib/formular";

async function schreibKontext() {
  const kontext = await pruefeZugriff("berichte", "schreiben");
  await sichtbarkeit(kontext);
  return { kontext, db: kontext.db, t: texte(kontext.mandant.sprache) };
}

async function entwurf(id: string) {
  const { kontext, db, t } = await schreibKontext();
  const bericht = await db.bericht.findFirst({ where: { id }, select: { id: true, art: true, status: true, erstelltVonId: true, inhalt: true, textVorschlag: true, textModell: true } });
  if (!bericht) throw new EingabeFehler(t.berichtswesen.nichtGefunden);
  await pruefeSichtbar(kontext, "bericht", id);
  if (bericht.status !== "ENTWURF") throw new EingabeFehler(t.berichtswesen.nurEntwurf);
  return { kontext, db, t, bericht };
}

/**
 * Rechnet einen Bericht zum gewählten Stichtag, friert ihn als Entwurf ein und öffnet ihn.
 * Umfang: „g:<id>“ (Gesellschaft) oder „k:<id>“ (Kredit).
 */
export async function berichtArchivieren(_v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  let neu: string | null = null;
  const ergebnis = await fuehreAus(async () => {
    const { kontext, db, t } = await schreibKontext();
    const tw = t.berichtswesen;
    const f = formularLeser(fd, kontext.mandant.sprache);
    const art = f.auswahl("art", tw.art, ["BANKBERICHT", "PRUEFUNGSUNTERLAGEN", "JAHRESABSCHLUSS"] as const);
    const umfang = f.pflicht("umfang", tw.umfang);
    const [typ, id] = [umfang.slice(0, 2), umfang.slice(2)];
    if ((typ !== "g:" && typ !== "k:") || !id) throw new EingabeFehler(t.fehler.unbekannt);
    if (art !== "BANKBERICHT" && typ !== "g:") throw new EingabeFehler(t.pruefungsunterlagen.nurGesellschaft);
    const jahr = art === "BANKBERICHT" ? null : Number(f.pflicht("geschaeftsjahr", t.pruefungsunterlagen.geschaeftsjahr));
    if (jahr !== null && (!Number.isInteger(jahr) || jahr < 1990 || jahr > Number(heute().slice(0, 4)))) throw new EingabeFehler(fuelle(t.fehler.zahl, { feld: t.pruefungsunterlagen.geschaeftsjahr }));
    const stichtag = art === "BANKBERICHT" ? f.datum("stichtag", tw.stichtag) : null;
    if (stichtag && stichtag > heute()) throw new EingabeFehler(tw.stichtagZukunft);

    let gesellschaftId: string;
    let kreditId: string | null = null;
    if (typ === "k:") {
      const kredit = await db.kredit.findFirst({ where: { id }, select: { id: true, gesellschaftId: true } });
      if (!kredit) throw new EingabeFehler(t.fehler.unbekannt);
      gesellschaftId = kredit.gesellschaftId;
      kreditId = kredit.id;
    } else gesellschaftId = id;
    await pruefeBezug(kontext, { gesellschaftId, kreditId });

    const berechnet = stichtag
      ? await baueBankbericht(kontext, kreditId ? { kreditId } : { gesellschaftId }, stichtag)
      : art === "JAHRESABSCHLUSS"
        ? await baueJahresabschluss(kontext, gesellschaftId, jahr!, f.auswahl("kontenrahmen", t.jahresabschluss.kontenrahmen, KONTENRAHMEN))
        : await bauePruefungsunterlagen(kontext, gesellschaftId, jahr!);
    if (!berechnet) throw new EingabeFehler(t.fehler.unbekannt);
    // Eigene Vorlage: nur aktive Versionen passender Art; Gliederung nach Vorlage, Werte aus dem berechneten Bericht.
    const vorlageId = f.text("vorlageId");
    let inhalt = berechnet;
    if (vorlageId) {
      const v = await db.berichtsvorlage.findFirst({ where: { id: vorlageId }, select: { id: true, name: true, version: true, format: true, status: true, berichtArt: true, gesellschaftId: true, struktur: true, zuordnungen: true } });
      if (!v) throw new EingabeFehler(t.vorlagen.fehler.nichtGefunden);
      await pruefeSichtbar(kontext, "berichtsvorlage", v.id);
      if (v.status !== "AKTIV" || !v.struktur || !v.zuordnungen) throw new EingabeFehler(t.vorlagen.fehler.nichtAktiv);
      if (v.berichtArt !== art || (v.gesellschaftId && v.gesellschaftId !== gesellschaftId)) throw new EingabeFehler(t.vorlagen.fehler.passtNicht);
      inhalt = nachVorlage(berechnet, { id: v.id, name: v.name, version: v.version, format: v.format, struktur: v.struktur as unknown as VorlagenStruktur, zuordnungen: v.zuordnungen as unknown as Zuordnung[] }, t, formatierer(kontext.mandant));
    }
    const b = await db.bericht.create({
      data: {
        art,
        gesellschaftId,
        kreditId,
        geschaeftsjahr: inhalt.geschaeftsjahr,
        stichtag: alsDbDatum(inhalt.stichtag),
        titel: `${inhalt.titel} ${inhalt.umfang}`,
        inhalt: inhalt as never,
        vorlageId: inhalt.vorlage?.id ?? null,
        erstelltVonId: kontext.benutzer.id,
        erstelltVonName: kontext.benutzer.name,
      } as never,
      select: { id: true },
    });
    neu = b.id;
  });
  if (neu) redirect(`/berichte/archiv/${neu}`);
  return ergebnis;
}

/**
 * Vier-Augen-Freigabe: nur eine andere Person als der Ersteller; danach unveränderlich und exportierbar.
 * Analysen (Version 2) erst, wenn fremde Zahlen bestätigt oder entfernt und unbekannte Verweise
 * korrigiert sind und die Person bestätigt, Lücken und Prüfstellen gesehen zu haben.
 */
export async function archivFreigeben(id: string, _v?: AktionsErgebnis, fd?: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db, t, bericht } = await entwurf(id);
    if (freigabeMoeglich(bericht, kontext.benutzer.id) === "selbst") throw new EingabeFehler(t.berichtswesen.selbstFreigabe);
    const inhalt = bericht.inhalt as unknown as BerichtInhalt;
    if (inhalt.version === 2 && inhalt.analyse) {
      const mitTexten = await ladeMitTexten(kontext, id, inhalt);
      const offen = offeneTextpunkte(mitTexten);
      if (offen.fremd > 0 || offen.verweise > 0) throw new EingabeFehler(t.analysen.vorschau.freigabeGesperrt);
      const zuSehen = inhalt.luecken.length + pruefstellen(inhalt).length;
      if (zuSehen > 0 && fd?.get("gesehen") !== "ja") throw new EingabeFehler(t.analysen.vorschau.gesehenPflicht);
    }
    const { count } = await db.bericht.updateMany({
      where: { id, status: "ENTWURF", erstelltVonId: { not: kontext.benutzer.id } },
      data: { status: "FREIGEGEBEN", freigegebenVonId: kontext.benutzer.id, freigegebenVonName: kontext.benutzer.name, freigegebenAm: new Date() },
    });
    if (count === 0) throw new EingabeFehler(t.berichtswesen.nurEntwurf);
    refresh();
    return { ok: t.allgemein.gespeichert };
  });
}

export async function archivVerwerfen(id: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db, t } = await entwurf(id);
    const grund = formularLeser(fd, kontext.mandant.sprache).text("grund");
    if (!grund) throw new EingabeFehler(t.berichtswesen.verwerfenGrundPflicht);
    await db.bericht.updateMany({ where: { id, status: "ENTWURF" }, data: { status: "VERWORFEN", verworfenGrund: grund } });
    refresh();
    return { ok: t.allgemein.gespeichert };
  });
}

async function textEntwurf(id: string) {
  const k = await entwurf(id);
  const inhalt = k.bericht.inhalt as unknown as BerichtInhalt;
  if (k.bericht.art !== "JAHRESABSCHLUSS" && !inhalt.vorlage) throw new EingabeFehler(k.t.jahresabschluss.text.nurJahresabschluss);
  return { ...k, inhalt };
}

/** KI-Textentwurf auf Knopfdruck: nur aus den Werten des eingefrorenen Berichts; wird erst nach Prüfung übernommen. */
export async function textVorschlagen(id: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db, t, inhalt } = await textEntwurf(id);
    const tt = t.jahresabschluss.text;
    const art = formularLeser(fd, kontext.mandant.sprache).auswahl("textArt", tt.art, TEXT_ARTEN);
    const modus = kiModus();
    if (modus === "aus") throw new EingabeFehler(tt.kiAus);
    let ergebnis: GeprueftesTextErgebnis;
    let modell = tt.demoModell;
    try {
      if (modus === "claude") {
        const r = await fuehreBerichtstextDurch(art, inhalt, t);
        ergebnis = r.ergebnis;
        modell = r.modell;
      } else ergebnis = pruefeBerichtstext(demoBerichtstext(art, inhalt), art, berichtstextNachricht(art, inhalt).fakten);
    } catch (e) {
      throw new EingabeFehler(e instanceof KiFehler ? e.message : t.ki.fehlerFormat);
    }
    await db.bericht.updateMany({ where: { id, status: "ENTWURF" }, data: { textVorschlag: ergebnis as never, textModell: modell } });
    refresh();
  });
}

/** Übernimmt den geprüften (ggf. bearbeiteten) Text als Abschnitt in den Entwurf; ein früherer Text wird ersetzt. */
export async function textUebernehmen(id: string, _v: AktionsErgebnis, fd: FormData): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { kontext, db, t, bericht, inhalt } = await textEntwurf(id);
    const tt = t.jahresabschluss.text;
    const vorschlag = bericht.textVorschlag as unknown as GeprueftesTextErgebnis | null;
    if (!vorschlag) throw new EingabeFehler(t.fehler.unbekannt);
    const text = (formularLeser(fd, kontext.mandant.sprache).text("text") ?? "").replace(/\r\n/g, "\n").trim().slice(0, 12_000);
    if (!text) throw new EingabeFehler(tt.leer);
    const fakten = berichtstextNachricht(vorschlag.art, inhalt).fakten;
    const fremd = fremdeZahlen(text, fakten);
    const herkunft = fuelle(tt.herkunft, { modell: bericht.textModell ?? "–", name: kontext.benutzer.name, datum: formatierer(kontext.mandant).datumZeit(new Date()) });
    const abschnitt: Abschnitt = {
      id: "text",
      titel: fuelle(tt.abschnittTitel, { art: tt.arten[vorschlag.art] }),
      bloecke: [
        ...text.split(/\n\s*\n/).map((x) => ({ art: "text" as const, text: x.trim() })),
        { art: "angaben", zeilen: [{ label: tt.titel, wert: { text: herkunft, typ: "text", pruefen: fremd.length ? fuelle(tt.fremdeZahlen, { zahlen: fremd.join(", ") }) : tt.pruefen, ...(fremd.length ? { ton: "warnung" as const } : {}) } }] },
      ],
    };
    const neu: BerichtInhalt = { ...inhalt, abschnitte: [abschnitt, ...inhalt.abschnitte.filter((a) => a.id !== "text")] };
    const { count } = await db.bericht.updateMany({ where: { id, status: "ENTWURF" }, data: { inhalt: neu as never, textVorschlag: null as never } });
    if (count === 0) throw new EingabeFehler(t.berichtswesen.nurEntwurf);
    refresh();
    return { ok: t.allgemein.gespeichert };
  });
}

export async function textVerwerfen(id: string): Promise<AktionsErgebnis> {
  return fuehreAus(async () => {
    const { db } = await textEntwurf(id);
    await db.bericht.updateMany({ where: { id, status: "ENTWURF" }, data: { textVorschlag: null as never, textModell: null } });
    refresh();
  });
}
