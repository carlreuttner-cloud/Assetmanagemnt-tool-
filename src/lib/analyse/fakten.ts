/**
 * Faktenpaket der Analysen (Prompt 10, Abschnitt 7.2): Jeder Wert, den ein Text nennen darf, ist ein
 * Fakt mit Kennung (F1, F2 … für Werte, E1 … für Ereignisse, N1 … für Notizen, G1 … für Begriffe),
 * formatiertem Wert, Zeitraum bzw. Stichtag, Quelle und Herleitung. Vergleiche (Vorperiode, Δ, Δ %,
 * Plan, Abweichung) rechnet der Code und legt sie als eigene Fakten ab, damit die KI nie rechnet.
 *
 * Regeln: unbekannte Werte bleiben `roh: null` (nie 0); ein Vergleich mit unbekanntem Teil ist
 * unbekannt; Δ % bei Vorperiode 0 ist unbekannt. Beträge nur als Decimal. Reine Funktionen.
 */
import type { ZellTyp } from "../bericht";
import type { IsoDatum } from "../datum";
import type { Formatierer } from "../format";
import { dezimal, type Decimal } from "../geld";

export type FaktArt = "wert" | "ereignis" | "notiz" | "begriff";

export interface Fakt {
  /** Kennung im Bericht: F1 …, E1 …, N1 …, G1 … */
  id: string;
  art: FaktArt;
  /** Abschnitt, zu dem der Fakt gehört (ID aus arten.ts) */
  abschnitt: string;
  bezeichnung: string;
  /** Wert in der Schreibweise des Berichts; bei unbekannt der Text „unbekannt“ */
  text: string;
  /** Rohwert (Dezimal mit Punkt, Prozent in Prozentpunkten, Datum JJJJ-MM-TT); null = unbekannt */
  roh: string | null;
  typ: ZellTyp | "prozentpunkte";
  /** z. B. „Geschäftsjahr 2026“ oder „01.01.–30.06.2026“ */
  zeitraum?: string;
  stichtag?: IsoDatum;
  quelle?: string;
  herleitung?: string;
  /** Was fehlt, wenn der Wert unbekannt ist (für „[unbekannt: …]“ und die Datenlücken) */
  fehlt?: string;
  /** Link zum Nachtragen in der App */
  nachtragen?: string;
  /** Kennungen der vom Code gerechneten Vergleichsfakten */
  vergleich?: Partial<Record<VergleichsTeil, string>>;
}

export type VergleichsTeil = "vorperiode" | "delta" | "deltaProzent" | "plan" | "abweichung" | "abweichungProzent";

export interface FaktOptionen {
  zeitraum?: string;
  stichtag?: IsoDatum;
  quelle?: string;
  herleitung?: string;
  fehlt?: string;
  nachtragen?: string;
  /** Nachkommastellen bei Prozent und Faktor */
  stellen?: number;
}

/** Bezeichnungen für Vergleichsfakten (aus src/i18n, `analysen.fakten`). */
export interface FaktTexte {
  unbekannt: string;
  vorperiode: string;
  delta: string;
  deltaProzent: string;
  plan: string;
  abweichung: string;
  abweichungProzent: string;
  prozentpunkte: string;
  /** Herleitung „{a} − {b}“ */
  differenz: string;
  /** Herleitung „({a} − {b}) ÷ |{b}| × 100“ */
  veraenderung: string;
}

type Wert = Decimal | null | undefined;

/** Δ = a − b; unbekannt, sobald ein Teil fehlt. */
export function delta(a: Wert, b: Wert): Decimal | null {
  return a == null || b == null ? null : a.minus(b);
}

/** Δ % = (a − b) ÷ |b| × 100; unbekannt, wenn ein Teil fehlt oder b = 0. */
export function deltaProzent(a: Wert, b: Wert): Decimal | null {
  if (a == null || b == null || b.isZero()) return null;
  return a.minus(b).div(b.abs()).times(100);
}

/** Formatierter Text eines Werts je Typ; null → „unbekannt“. */
export function faktText(f: Formatierer, typ: Fakt["typ"], d: Wert, unbekannt: string, ppEinheit = "Pp.", stellen?: number): string {
  if (d == null) return unbekannt;
  switch (typ) {
    case "betrag":
      return f.betrag(d);
    case "prozent":
      return f.prozent(d, stellen ?? 1);
    case "prozentpunkte":
      return `${f.zahl(d, stellen ?? 1)} ${ppEinheit}`;
    case "faktor":
      return f.faktor(d, stellen ?? 2);
    case "flaeche":
      return f.flaeche(d);
    case "zahl":
      return f.zahl(d, stellen ?? 0);
    default:
      return d.toString();
  }
}

const mitVorzeichen = (text: string, d: Decimal) => (d.isPositive() && !d.isZero() && !text.startsWith("+") ? `+${text}` : text);

const rohText = (typ: Fakt["typ"], d: Decimal) => (typ === "betrag" ? d.toFixed(2) : typ === "prozent" || typ === "prozentpunkte" ? d.toFixed(4) : d.toString());

/**
 * Sammelt die Fakten eines Berichts. Die Kennungen laufen über den ganzen Bericht, damit ein Text
 * auch auf Fakten anderer Abschnitte verweisen kann („Auf einen Blick“).
 */
export function faktenSammler(f: Formatierer, t: FaktTexte, start: Partial<Record<"F" | "E" | "N" | "G", number>> = {}) {
  const liste: Fakt[] = [];
  const zaehler = { F: 0, E: 0, N: 0, G: 0, ...start };
  const naechste = (k: keyof typeof zaehler) => `${k}${++zaehler[k]}`;

  function wert(abschnitt: string, bezeichnung: string, d: Wert, typ: Fakt["typ"], o: FaktOptionen = {}): Fakt {
    const { stellen, ...rest } = o;
    const fakt: Fakt = {
      id: naechste("F"),
      art: "wert",
      abschnitt,
      bezeichnung,
      text: faktText(f, typ, d, t.unbekannt, t.prozentpunkte, stellen),
      roh: d == null ? null : rohText(typ, d),
      typ,
      ...rest,
    };
    if (d != null) delete fakt.fehlt;
    liste.push(fakt);
    return fakt;
  }

  /** Text- oder Datumsfakt (z. B. Rechtsform, Zinsbindungsende) */
  function angabe(abschnitt: string, bezeichnung: string, text: string | null | undefined, o: FaktOptionen & { datum?: boolean } = {}): Fakt {
    const { datum, stellen: _s, ...rest } = o;
    void _s;
    const fakt: Fakt = {
      id: naechste("F"),
      art: "wert",
      abschnitt,
      bezeichnung,
      text: text == null || text === "" ? t.unbekannt : datum ? f.datum(text) : text,
      roh: text == null || text === "" ? null : text,
      typ: datum ? "datum" : "text",
      ...rest,
    };
    if (fakt.roh != null) delete fakt.fehlt;
    liste.push(fakt);
    return fakt;
  }

  /**
   * Wert mit Vergleichen: Vorperiode, Δ, Δ %, Plan, Abweichung zum Plan (absolut und %). Jeder Teil
   * ist ein eigener Fakt mit Herleitung; ein Teil mit unbekanntem Wert bleibt unbekannt.
   */
  function vergleich(
    abschnitt: string,
    bezeichnung: string,
    werte: { ist: Wert; vorperiode?: Wert; plan?: Wert },
    typ: Fakt["typ"],
    o: FaktOptionen & { vorperiodeZeitraum?: string; vorperiodeStichtag?: IsoDatum; planQuelle?: string } = {},
  ) {
    const { vorperiodeZeitraum, vorperiodeStichtag, planQuelle, ...basis } = o;
    const ist = wert(abschnitt, bezeichnung, werte.ist, typ, basis);
    const teile: Partial<Record<VergleichsTeil, Fakt>> = {};
    // Δ bei Prozentwerten in Prozentpunkten
    const deltaTyp: Fakt["typ"] = typ === "prozent" ? "prozentpunkte" : typ;
    const gemeinsam = { zeitraum: basis.zeitraum, stichtag: basis.stichtag, stellen: basis.stellen };
    if ("vorperiode" in werte) {
      const vor = wert(abschnitt, `${bezeichnung} – ${t.vorperiode}`, werte.vorperiode, typ, {
        zeitraum: vorperiodeZeitraum,
        stichtag: vorperiodeStichtag,
        quelle: basis.quelle,
        herleitung: basis.herleitung,
        fehlt: basis.fehlt,
        stellen: basis.stellen,
      });
      teile.vorperiode = vor;
      const d = delta(werte.ist, werte.vorperiode);
      const dz = wert(abschnitt, `${bezeichnung} – ${t.delta}`, d, deltaTyp, { ...gemeinsam, herleitung: t.differenz.replace("{a}", ist.id).replace("{b}", vor.id) });
      if (d != null) dz.text = mitVorzeichen(dz.text, d);
      teile.delta = dz;
      if (typ !== "prozent") {
        const p = deltaProzent(werte.ist, werte.vorperiode);
        const pz = wert(abschnitt, `${bezeichnung} – ${t.deltaProzent}`, p, "prozent", { ...gemeinsam, stellen: 1, herleitung: t.veraenderung.replace("{a}", ist.id).replace(/\{b\}/g, vor.id) });
        if (p != null) pz.text = mitVorzeichen(pz.text, p);
        teile.deltaProzent = pz;
      }
    }
    if ("plan" in werte) {
      const plan = wert(abschnitt, `${bezeichnung} – ${t.plan}`, werte.plan, typ, { ...gemeinsam, quelle: planQuelle, stellen: basis.stellen });
      teile.plan = plan;
      const a = delta(werte.ist, werte.plan);
      const az = wert(abschnitt, `${bezeichnung} – ${t.abweichung}`, a, deltaTyp, { ...gemeinsam, herleitung: t.differenz.replace("{a}", ist.id).replace("{b}", plan.id) });
      if (a != null) az.text = mitVorzeichen(az.text, a);
      teile.abweichung = az;
      if (typ !== "prozent") {
        const p = deltaProzent(werte.ist, werte.plan);
        const pz = wert(abschnitt, `${bezeichnung} – ${t.abweichungProzent}`, p, "prozent", { ...gemeinsam, stellen: 1, herleitung: t.veraenderung.replace("{a}", ist.id).replace(/\{b\}/g, plan.id) });
        if (p != null) pz.text = mitVorzeichen(pz.text, p);
        teile.abweichungProzent = pz;
      }
    }
    ist.vergleich = Object.fromEntries(Object.entries(teile).map(([k, v]) => [k, v!.id]));
    return { ist, ...teile };
  }

  /** Ereignis im Zeitraum (Zinsanpassung, Neuvermietung …); nur angehakte gehen an die KI. */
  function ereignis(abschnitt: string, text: string, datum: IsoDatum | null, quelle?: string): Fakt {
    const fakt: Fakt = { id: naechste("E"), art: "ereignis", abschnitt, bezeichnung: text, text, roh: datum, typ: "datum", ...(datum ? { stichtag: datum } : {}), ...(quelle ? { quelle } : {}) };
    liste.push(fakt);
    return fakt;
  }

  /** Notiz „für Berichte“: Erklärung der Geschäftsführung, als Fakt mit Quelle „Notiz von … am …“ */
  function notiz(abschnitt: string, text: string, quelle: string, datum: IsoDatum | null): Fakt {
    const fakt: Fakt = { id: naechste("N"), art: "notiz", abschnitt, bezeichnung: text, text, roh: text, typ: "text", quelle, ...(datum ? { stichtag: datum } : {}) };
    liste.push(fakt);
    return fakt;
  }

  /** Begriffserklärung aus dem Glossar (für Empfänger Gesellschafter) */
  function begriff(abschnitt: string, kurz: string, erklaerung: string): Fakt {
    const fakt: Fakt = { id: naechste("G"), art: "begriff", abschnitt, bezeichnung: kurz, text: erklaerung, roh: erklaerung, typ: "text" };
    liste.push(fakt);
    return fakt;
  }

  return { liste, wert, angabe, vergleich, ereignis, notiz, begriff, stand: () => ({ ...zaehler }) };
}

export type FaktenSammler = ReturnType<typeof faktenSammler>;

/** Fakten der gewählten Abschnitte samt allen Fakten, auf die deren Herleitungen verweisen. */
export function mitBezuegen(liste: readonly Fakt[], abschnitte: ReadonlySet<string>): Fakt[] {
  const nachId = new Map(liste.map((x) => [x.id, x]));
  const behalten = new Set(liste.filter((x) => abschnitte.has(x.abschnitt)).map((x) => x.id));
  const offen = [...behalten];
  while (offen.length) {
    const x = nachId.get(offen.pop()!);
    const bezuege = [...(x?.herleitung?.match(/\b[FENG]\d+\b/g) ?? []), ...Object.values(x?.vergleich ?? {})];
    for (const v of bezuege)
      if (v && nachId.has(v) && !behalten.has(v)) {
        behalten.add(v);
        offen.push(v);
      }
  }
  return liste.filter((x) => behalten.has(x.id));
}

/** Rohwert eines Fakts als Decimal (für Prüfungen und Tests); null bei unbekannt oder Text. */
export function faktWert(fakt: Fakt): Decimal | null {
  if (fakt.roh == null || fakt.typ === "text" || fakt.typ === "datum") return null;
  return dezimal(fakt.roh);
}

/**
 * Fakten als Text für die Nachricht an die KI, eine Zeile je Fakt:
 * „F12 | JNKM Gesamt | 1.284.300,00 € | Geschäftsjahr 2026 | Quelle … | Vorperiode F13 1.231.000,00 € | Δ F14 +53.300,00 €“.
 */
export function faktenAlsText(fakten: readonly Fakt[], t: Pick<FaktTexte, "vorperiode" | "delta" | "deltaProzent" | "plan" | "abweichung" | "abweichungProzent">): string {
  const jeId = new Map(fakten.map((x) => [x.id, x]));
  const bezeichnung: Record<VergleichsTeil, string> = { vorperiode: t.vorperiode, delta: t.delta, deltaProzent: t.deltaProzent, plan: t.plan, abweichung: t.abweichung, abweichungProzent: t.abweichungProzent };
  const inVergleich = new Set(fakten.flatMap((x) => Object.values(x.vergleich ?? {})));
  return fakten
    .filter((x) => !inVergleich.has(x.id))
    .map((x) => {
      const teile = [x.id, x.bezeichnung.replace(/\s*\|\s*/g, " / "), x.art === "wert" ? x.text : "", x.zeitraum ?? (x.stichtag ? x.stichtag : ""), x.quelle ? `Quelle ${x.quelle}` : ""];
      for (const [k, id] of Object.entries(x.vergleich ?? {})) {
        const v = jeId.get(id);
        if (v) teile.push(`${bezeichnung[k as VergleichsTeil]} ${v.id} ${v.text}`);
      }
      if (x.roh == null && x.fehlt) teile.push(`fehlt: ${x.fehlt}`);
      return teile.filter(Boolean).join(" | ");
    })
    .join("\n");
}
