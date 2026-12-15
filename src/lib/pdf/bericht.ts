/**
 * PDF eines Berichts aus dem eingefrorenen `BerichtInhalt`: Deckblatt mit Branding,
 * Inhaltsverzeichnis mit Seitenzahlen, Abschnitte, Datenlücken, Quellen und Stichtage.
 * Nicht freigegebene Berichte tragen „ENTWURF“ quer über jeder Seite.
 */
import "server-only";
import { rgb } from "pdf-lib";
import { fuelle, type Texte } from "@/i18n";
import { berichtForm, ohneDiagramme, type BerichtInhalt, type BerichtStatusAngabe, type EinfacherBlock, type Zelle, type ZellTyp } from "@/lib/bericht";
import type { Marke } from "@/lib/daten/branding";
import type { Formatierer } from "@/lib/format";
import { kompaktPdf } from "./jahresbericht-kompakt";
import { A4, DUNKEL, GRAU, GRUEN, RAND, ROT, fusszeilen, markenKopf, neuesPdf, pdfText, type Schreiber, type Spalte } from "./schreiber";

const GELB = rgb(0.65, 0.4, 0);
const BREITE: Record<ZellTyp, number> = { text: 2, betrag: 1.9, prozent: 1.1, faktor: 1, flaeche: 1.45, datum: 1.25, zahl: 0.9 };
const rechts = (typ?: ZellTyp) => !!typ && typ !== "text" && typ !== "datum";

function farbe(z: Zelle) {
  if (z.unbekannt) return ROT;
  return z.ton === "schlecht" ? ROT : z.ton === "gut" ? GRUEN : z.ton === "warnung" ? GELB : undefined;
}

function block(s: Schreiber, b: Exclude<EinfacherBlock, { art: "diagramm" }>, tw: Texte["berichtswesen"], f: Formatierer) {
  if (b.art === "text") {
    s.text(b.text, { groesse: 8.5, farbe: b.ton === "warnung" ? GELB : GRAU, abstand: 4 });
    return;
  }
  if (b.art === "angaben") {
    s.tabelle(
      [
        { titel: "", breite: 2.4 },
        { titel: "", breite: 1.6, rechts: true },
        { titel: tw.quelleStand, breite: 3.4 },
      ],
      b.zeilen.map((z) => [
        { text: z.label },
        { text: z.wert.text, farbe: farbe(z.wert), fett: z.wert.fett },
        { text: [z.wert.stichtag ? fuelle(tw.stand, { datum: f.datum(z.wert.stichtag) }) : null, z.wert.quelle, z.wert.hinweis].filter(Boolean).join(" · "), farbe: GRAU },
      ]),
    );
    return;
  }
  if (b.titel) s.text(b.titel, { groesse: 9.5, fett: true, abstand: 2 });
  const spalten: Spalte[] = b.spalten.map((c) => ({ titel: c.titel, breite: BREITE[c.typ ?? "text"], rechts: rechts(c.typ) }));
  const zeilen = b.zeilen.map((zeile) => zeile.map((z) => ({ text: z.text, farbe: farbe(z), fett: z.fett })));
  if (b.summe) zeilen.push(b.summe.map((z) => ({ text: z.text, farbe: farbe(z), fett: true })));
  s.tabelle(spalten, zeilen, { groesse: spalten.length > 10 ? 6 : spalten.length > 7 ? 7 : 8.5 });
}

export async function berichtPdf(inhalt: BerichtInhalt, status: BerichtStatusAngabe, t: Texte, f: Formatierer, marke?: Marke | null): Promise<Uint8Array> {
  // Kompaktform (Prompt 11): eigener Renderer im Seitenplan von Word
  if (berichtForm(inhalt.analyse) === "KOMPAKT") return kompaktPdf(inhalt, status, t, f, marke);
  const tw = t.berichtswesen;
  const { doc, s, normal } = await neuesPdf(`${inhalt.titel} ${inhalt.umfang} ${f.datum(inhalt.stichtag)}`, new Date(inhalt.erstelltAm));

  // Deckblatt
  await markenKopf(doc, s, marke);
  s.y -= 120;
  s.text(inhalt.mandant, { groesse: 11, farbe: GRAU });
  s.text(inhalt.titel, { groesse: 26, titel: true, farbe: s.akzent, abstand: 6 });
  s.text(inhalt.untertitel, { groesse: 13, abstand: 10 });
  if (inhalt.kennzeichnung) s.text(inhalt.kennzeichnung, { groesse: 11, fett: true, farbe: ROT, abstand: 10 });
  s.y -= 20;
  s.tabelle(
    [
      { titel: "", breite: 1.4 },
      { titel: "", breite: 4 },
    ],
    [
      [{ text: tw.deckblatt.mandant }, { text: inhalt.mandant }],
      [{ text: tw.deckblatt.umfang }, { text: inhalt.umfang }],
      [{ text: tw.deckblatt.stichtag }, { text: f.datum(inhalt.stichtag) }],
      [{ text: tw.deckblatt.erstellt }, { text: fuelle(tw.erstelltText, { datum: f.datumZeit(new Date(inhalt.erstelltAm)), name: inhalt.erstelltVon }) }],
      [
        { text: tw.deckblatt.freigabe },
        status.status === "FREIGEGEBEN" && status.freigegebenAm
          ? { text: fuelle(tw.freigabeText, { datum: f.datumZeit(status.freigegebenAm), name: status.freigegebenVon ?? "" }), farbe: GRUEN }
          : { text: tw.entwurfHinweis, farbe: ROT },
      ],
    ],
    { groesse: 10 },
  );
  s.text(fuelle(tw.eingefroren, { datum: f.datumZeit(new Date(inhalt.erstelltAm)) }), { groesse: 8.5, farbe: GRAU });

  // Inhaltsverzeichnis: Seite reservieren, Seitenzahlen nach dem Satz eintragen
  s.neueSeite();
  const tocSeite = s.seite;
  const eintraege: Array<{ titel: string; seite: number }> = [];
  s.neueSeite();

  for (const a of inhalt.abschnitte) {
    s.platz(120);
    eintraege.push({ titel: a.titel, seite: s.seiten.length });
    s.ueberschrift(`${eintraege.length}. ${a.titel}`);
    for (const b of ohneDiagramme(a.bloecke, f, tw.unbekanntWert)) block(s, b, tw, f);
  }

  s.platz(80);
  eintraege.push({ titel: tw.datenluecken, seite: s.seiten.length });
  s.ueberschrift(`${eintraege.length}. ${tw.datenluecken}`);
  if (inhalt.luecken.length === 0) s.text(tw.keineLuecken);
  else {
    s.text(tw.lueckenHinweis, { groesse: 8.5, farbe: GRAU, abstand: 4 });
    s.tabelle(
      [
        { titel: tw.spalten.titel, breite: 1.5 },
        { titel: "", breite: 4 },
      ],
      inhalt.luecken.map((l) => [{ text: l.abschnitt }, { text: l.text, farbe: ROT }]),
    );
  }

  s.platz(80);
  eintraege.push({ titel: tw.quellen, seite: s.seiten.length });
  s.ueberschrift(`${eintraege.length}. ${tw.quellen}`);
  for (const q of inhalt.quellen) s.text(`• ${q}`, { groesse: 8.5 });

  // Inhaltsverzeichnis schreiben
  let y = A4.hoehe - RAND;
  tocSeite.drawText(pdfText(tw.inhaltsverzeichnis), { x: RAND, y: y - 16, size: 16, font: normal, color: s.akzent });
  y -= 44;
  eintraege.forEach((e, i) => {
    const zahl = String(e.seite);
    tocSeite.drawText(pdfText(`${i + 1}. ${e.titel}`), { x: RAND, y, size: 10.5, font: normal, color: DUNKEL });
    tocSeite.drawText(zahl, { x: A4.breite - RAND - normal.widthOfTextAtSize(zahl, 10.5), y, size: 10.5, font: normal, color: DUNKEL });
    y -= 20;
  });

  fusszeilen(
    s,
    normal,
    (seite, seiten) => `${inhalt.kennzeichnung ?? `${inhalt.titel} · ${inhalt.umfang} · ${f.datum(inhalt.stichtag)}`}    ${fuelle(tw.seite, { seite, seiten })}`,
    status.status === "FREIGEGEBEN" ? undefined : tw.entwurf,
    marke,
  );
  return doc.save();
}
