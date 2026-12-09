/**
 * Bausteine der Ansicht „Versicherungen“: Status-Marken, Summe mit Herleitung, Ablauf und
 * letzter Kündigungstermin mit Herleitung, Pflichtdeckung je Haus. Server-Komponenten.
 */
import Link from "next/link";
import { MitHerleitung, Unbekannt, Hinweismarke } from "@/components/herleitung";
import { Marke } from "@/components/ui";
import { fuelle, type Texte } from "@/i18n";
import type { PoliceZeile, HausVersicherung } from "@/lib/daten/versicherungen";
import type { Formatierer } from "@/lib/format";
import { statusTon, vollstaendig, type Deckung, type Teilsumme } from "@/lib/versicherung";

/** Text je Status einer Police (wie die Marken; auch für den Excel-Export). */
export function statusText(p: PoliceZeile, s: PoliceZeile["bewertung"]["status"][number], t: Texte, f: Formatierer): string {
  const tv = t.versicherungen;
  return s === "abgelaufen"
    ? p.nachfolger
      ? fuelle(tv.status.abgelaufenMitNachfolger, { versicherer: p.nachfolger.versicherer })
      : tv.status.abgelaufenOhneNachfolger
    : s === "kuendigungVerpasst" && p.bewertung.verpasst
      ? fuelle(tv.status.kuendigungVerpasstAm, { datum: f.datum(p.bewertung.verpasst) })
      : s === "zukuenftig" && p.beginn
        ? fuelle(tv.status.zukuenftigAb, { datum: f.datum(p.beginn) })
        : tv.status[s];
}

export function StatusMarken({ p, t, f }: { p: PoliceZeile; t: Texte; f: Formatierer }) {
  return (
    <span className="flex flex-wrap gap-1" data-versicherung-status={p.bewertung.status.join(" ")}>
      {p.bewertung.status.map((s) => {
        const ohneNachfolger = s === "abgelaufen" && !p.nachfolger;
        const text = statusText(p, s, t, f);
        return (
          <Marke key={s} ton={s === "abgelaufen" ? (ohneNachfolger ? "schlecht" : "neutral") : statusTon(s)}>
            {text}
          </Marke>
        );
      })}
    </span>
  );
}

/** Versicherungssumme: laut Police oder Wert 1914 × Faktor, mit Abgleich. */
export function SummeZelle({ p, t, f }: { p: PoliceZeile; t: Texte; f: Formatierer }) {
  const tv = t.versicherungen;
  const s = p.summe;
  if (!s.wert)
    return (
      <MitHerleitung
        wert={<Unbekannt t={t} grund={tv.summeFehlt} />}
        herleitung={{ fehlt: [tv.summeFehlt], nachtragen: [{ href: `/versicherungen/${p.id}`, text: tv.nachtragen }] }}
        t={t}
        ausrichtung="rechts"
      />
    );
  return (
    <MitHerleitung
      wert={
        <>
          {f.betragGanz(s.wert)}
          {s.abweichung && <Hinweismarke>{tv.abweichung}</Hinweismarke>}
        </>
      }
      herleitung={{
        berechnung: s.herkunft === "police" ? tv.summeLautPolice : tv.formelWert1914,
        werte: [
          ...(p.versicherungssumme ? ([[tv.felder.versicherungssumme, f.betrag(p.versicherungssumme)]] as Array<[string, string]>) : []),
          ...(p.wert1914 ? ([[tv.felder.wert1914, f.betrag(p.wert1914)]] as Array<[string, string]>) : []),
          ...(p.anpassungsfaktor ? ([[tv.felder.anpassungsfaktor, f.zahl(p.anpassungsfaktor, 4)]] as Array<[string, string]>) : []),
          ...(s.ausWert1914 ? ([[tv.ausWert1914, f.betrag(s.ausWert1914)]] as Array<[string, string]>) : []),
        ],
        quelle: p.quelle ?? tv.quelleUnbekannt,
        stichtag: p.stand ? f.datum(p.stand) : undefined,
        hinweis: s.abweichung ? fuelle(tv.abweichungText, { differenz: f.betrag(s.abweichung) }) : undefined,
      }}
      t={t}
      ausrichtung="rechts"
    />
  );
}

export function PraemieZelle({ p, t, f }: { p: PoliceZeile; t: Texte; f: Formatierer }) {
  const tv = t.versicherungen;
  if (!p.jahrespraemie) return <Unbekannt t={t} grund={tv.praemieFehlt} />;
  return (
    <MitHerleitung
      wert={f.betrag(p.jahrespraemie)}
      herleitung={{ berechnung: tv.praemieLautPolice, werte: p.zahlweise ? [[tv.felder.zahlweise, tv.zahlweisen[p.zahlweise as keyof typeof tv.zahlweisen]]] : [], quelle: p.quelle ?? tv.quelleUnbekannt, stichtag: p.stand ? f.datum(p.stand) : undefined }}
      t={t}
      ausrichtung="rechts"
    />
  );
}

/** Ablauf der laufenden Periode mit Herleitung (fortgeschrieben bei automatischer Verlängerung). */
export function AblaufZelle({ p, t, f }: { p: PoliceZeile; t: Texte; f: Formatierer }) {
  const tv = t.versicherungen;
  const lz = p.bewertung.laufzeit;
  if (!lz.periodeEnde) return <MitHerleitung wert={<Unbekannt t={t} grund={tv.ablaufFehlt} />} herleitung={{ fehlt: [tv.ablaufFehlt], nachtragen: [{ href: `/versicherungen/${p.id}`, text: tv.nachtragen }] }} t={t} />;
  return (
    <MitHerleitung
      wert={
        <>
          {f.datum(lz.periodeEnde)}
          {lz.verlaengertSich && <span className="ml-1 text-xs text-slate-500">{tv.verlaengertSich}</span>}
        </>
      }
      herleitung={{
        berechnung: p.gekuendigtZum ? tv.formelGekuendigt : lz.fortgeschrieben ? fuelle(tv.formelFortgeschrieben, { monate: p.verlaengerungMonate }) : tv.formelAblauf,
        werte: [
          [tv.felder.ablauf, p.ablauf ? f.datum(p.ablauf) : t.allgemein.unbekannt],
          [tv.felder.automatischeVerlaengerung, p.automatischeVerlaengerung === null ? t.allgemein.unbekannt : p.automatischeVerlaengerung ? t.allgemein.ja : t.allgemein.nein],
          ...(p.gekuendigtZum ? ([[tv.felder.gekuendigtZum, f.datum(p.gekuendigtZum)]] as Array<[string, string]>) : []),
        ],
        quelle: p.quelle ?? tv.quelleUnbekannt,
        fehlt: p.automatischeVerlaengerung === null ? [tv.verlaengerungUnbekannt] : undefined,
      }}
      t={t}
    />
  );
}

/** Letzter Kündigungstermin (nur bei automatischer Verlängerung). */
export function KuendigungZelle({ p, t, f }: { p: PoliceZeile; t: Texte; f: Formatierer }) {
  const tv = t.versicherungen;
  const lz = p.bewertung.laufzeit;
  if (p.bewertung.verpasst)
    return (
      <MitHerleitung
        wert={<span className="text-red-700">{f.datum(p.bewertung.verpasst)}</span>}
        herleitung={{ berechnung: tv.formelKuendigung, werte: [[tv.felder.kuendigenZum, f.datum(p.kuendigenZum)], [tv.felder.kuendigungsfristMonate, String(p.kuendigungsfristMonate ?? "–")]], hinweis: tv.verpasstHinweis }}
        t={t}
      />
    );
  if (!lz.verlaengertSich) return <span className="text-xs text-slate-500">{p.gekuendigtZum ? tv.gekuendigt : tv.keineVerlaengerung}</span>;
  if (lz.fristFehlt)
    return <MitHerleitung wert={<Unbekannt t={t} grund={tv.fristFehlt} />} herleitung={{ fehlt: [tv.fristFehlt], nachtragen: [{ href: `/versicherungen/${p.id}`, text: tv.nachtragen }] }} t={t} />;
  if (!lz.kuendigungstermin) return <Unbekannt t={t} grund={tv.ablaufFehlt} />;
  return (
    <MitHerleitung
      wert={f.datum(lz.kuendigungstermin.datum)}
      herleitung={{
        berechnung: tv.formelKuendigung,
        werte: [
          [tv.zumAblauf, f.datum(lz.kuendigungstermin.zumAblauf)],
          [tv.felder.kuendigungsfristMonate, fuelle(tv.monate, { anzahl: p.kuendigungsfristMonate ?? 0 })],
        ],
        quelle: p.quelle ?? tv.quelleUnbekannt,
      }}
      t={t}
    />
  );
}

/** Sicherungsschein je Kredit: ✓ Bank, fehlt Bank. */
export function SicherungsscheinZelle({ p, t }: { p: PoliceZeile; t: Texte }) {
  const tv = t.versicherungen;
  const mit = p.kredite.filter((k) => k.sicherungsschein);
  if (p.kredite.length === 0 && p.ohneSchein.length === 0) return <span className="text-xs text-slate-500">–</span>;
  return (
    <span className="flex flex-col gap-0.5 text-xs">
      {mit.map((k) => (
        <span key={k.kreditId} className="text-emerald-700">
          ✓ {p.kreditNamen.get(k.kreditId)?.bank ?? p.kreditNamen.get(k.kreditId)?.bezeichnung}
        </span>
      ))}
      {p.ohneSchein.length > 0 && <Marke ton="warnung">{fuelle(tv.ohneScheinAnzahl, { anzahl: p.ohneSchein.length })}</Marke>}
    </span>
  );
}

/** Pflichtdeckung eines Hauses: je geforderter Art ✓, Lücke oder unklar. */
export function DeckungZelle({ h, t, kreditName }: { h: HausVersicherung; t: Texte; kreditName: (id: string) => string }) {
  const tv = t.versicherungen;
  const luecken = h.deckung.filter((d) => d.ergebnis !== "ok");
  return (
    <span className="flex flex-wrap gap-1" data-deckung={luecken.length ? "luecke" : "vollstaendig"}>
      {h.deckung.map((d) => (
        <span key={d.art} title={grundText(d, t, kreditName)}>
          <Marke ton={d.ergebnis === "ok" ? "gut" : d.ergebnis === "unklar" ? "warnung" : "schlecht"}>
            {d.ergebnis === "ok" ? "✓ " : d.ergebnis === "unklar" ? "? " : `${tv.luecke}: `}
            {tv.artenKurz[d.art]}
          </Marke>
        </span>
      ))}
    </span>
  );
}

export function grundText(d: Deckung, t: Texte, kreditName: (id: string) => string): string {
  const tv = t.versicherungen;
  const teile = [d.standard ? tv.grundStandard : null, d.kreditIds.length ? fuelle(tv.grundKredit, { kredite: d.kreditIds.map(kreditName).join(", ") }) : null].filter(Boolean);
  return teile.join("; ");
}

/** Summe mit Kennzeichnung „unvollständig“, nie mit 0 für fehlende Teile. */
export function TeilsummeWert({ s, t, f, formel, nachtragen }: { s: Teilsumme; t: Texte; f: Formatierer; formel: string; nachtragen?: string }) {
  const tv = t.versicherungen;
  if (s.gesamt === 0) return <span className="text-xs text-slate-500">–</span>;
  if (s.bekannt === 0) return <Unbekannt t={t} grund={tv.praemieFehlt} />;
  return (
    <MitHerleitung
      wert={
        <>
          {f.betrag(s.summe)}
          {!vollstaendig(s) && <Hinweismarke>{t.allgemein.unvollstaendig}</Hinweismarke>}
        </>
      }
      herleitung={{
        berechnung: formel,
        werte: [[tv.bekanntVon, fuelle(tv.bekanntVonText, { bekannt: s.bekannt, gesamt: s.gesamt })]],
        fehlt: vollstaendig(s) ? undefined : [fuelle(tv.praemienFehlen, { anzahl: s.gesamt - s.bekannt })],
        nachtragen: nachtragen && !vollstaendig(s) ? [{ href: nachtragen, text: tv.nachtragen }] : undefined,
      }}
      t={t}
      ausrichtung="rechts"
    />
  );
}

export function PoliceLink({ p, t }: { p: PoliceZeile; t: Texte }) {
  const tv = t.versicherungen;
  return (
    <Link href={`/versicherungen/${p.id}`} className="font-medium hover:underline">
      {tv.arten[p.art]}
      {p.bezeichnung ? ` · ${p.bezeichnung}` : ""}
    </Link>
  );
}
