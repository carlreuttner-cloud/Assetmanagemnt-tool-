import type { IsoDatum } from "../datum";
import { dezimal } from "../geld";
import type { BuchungsArt } from "../kredit";
import { buchungsSchluessel } from "./kreditbuchungen";

export type Bankbuchung = { datum: IsoDatum; art: BuchungsArt; betrag: string; saldoNach: string | null; text: string };
type Beleg = { saldo: string | null; zweck: string | null };
type Vorkommen = Beleg & { datei: number; zeile: number };

function beleg(b: Bankbuchung): Beleg {
  // Die Importnotiz enthält optional die Bankbezeichnung der Buchungsart vor dem Zweck.
  const text = b.text.slice(0, 500).trim().toLowerCase().replace(/\s+/g, " ");
  const zweck = text.includes(" · ") ? text.slice(text.indexOf(" · ") + 3) : text;
  const nurArt = /^(gebühr|gebuehr|entgelt|fee|tilgung|principal|repayment|zins(en)?|interest|sondertilgung|auszahlung|sonstiges)$/i.test(zweck);
  return { saldo: b.saldoNach, zweck: nurArt || !zweck ? null : zweck };
}

function rang(a: Beleg, b: Beleg) {
  if (a.saldo && b.saldo && a.saldo !== b.saldo) return -1;
  if (a.zweck && b.zweck && a.zweck !== b.zweck) return -1;
  return (a.saldo && b.saldo ? 2 : 0) + (a.zweck && b.zweck ? 1 : 0);
}

/** Eindeutige Zuordnungen zuerst. Jeder Bestandsbeleg erklärt höchstens eine Zeile. */
function ordneBelegeZu(zeilen: Beleg[], bestand: Beleg[]): number[] {
  const partner = zeilen.map(() => -1);
  const belegtVon = bestand.map(() => -1);
  const frei = new Set(bestand.keys());
  for (const prioritaet of [3, 2, 1, 0]) {
    if (!frei.size) break;
    for (const [i, z] of zeilen.entries()) {
      if (partner[i] !== -1) continue;
      for (const j of frei) {
        if (rang(z, bestand[j]) !== prioritaet) continue;
        partner[i] = j;
        belegtVon[j] = i;
        frei.delete(j);
        break;
      }
    }
  }

  // Bei lückenhaften Belegen kann eine andere zulässige Paarung alle Vorkommen erklären.
  // Nur wenn dabei ein weiterer Beleg zugeordnet wird, bestehende Paarungen umhängen.
  for (const [start, j] of partner.entries()) {
    if (!frei.size) break;
    if (j !== -1) continue;
    const wartend = [start];
    const vonZeile = new Map<number, number>();
    for (let pos = 0; pos < wartend.length && partner[start] === -1; pos++) {
      const i = wartend[pos];
      for (const [k, b] of bestand.entries()) {
        if (vonZeile.has(k) || rang(zeilen[i], b) < 0) continue;
        vonZeile.set(k, i);
        if (belegtVon[k] !== -1) {
          wartend.push(belegtVon[k]);
          continue;
        }
        frei.delete(k);
        let ziel = k;
        while (ziel !== -1) {
          const zeile = vonZeile.get(ziel)!;
          const vorher = partner[zeile];
          partner[zeile] = ziel;
          belegtVon[ziel] = zeile;
          ziel = vorher;
        }
        break;
      }
    }
  }
  return partner;
}

const schluessel = (b: Bankbuchung) => buchungsSchluessel({ ...b, betrag: dezimal(b.betrag) });

function gruppe<T>(gruppen: Map<string, T[]>, key: string) {
  let liste = gruppen.get(key);
  if (!liste) {
    liste = [];
    gruppen.set(key, liste);
  }
  return liste;
}

/** Erst den belegten Umfang der Dateien ermitteln, dann einmal mit dem gespeicherten Kredit vergleichen. */
export function gleicheStapelAb(bestand: Bankbuchung[], dateien: Bankbuchung[][]): boolean[][] {
  const neu = dateien.map((datei) => datei.map(() => false));
  const stapel = new Map<string, Vorkommen[]>();
  for (const [datei, buchungen] of dateien.entries()) {
    const gruppen = new Map<string, Vorkommen[]>();
    for (const [zeile, b] of buchungen.entries()) {
      gruppe(gruppen, schluessel(b)).push({ ...beleg(b), datei, zeile });
    }
    for (const [key, zeilen] of gruppen) {
      const bekannt = gruppe(stapel, key);
      const partner = ordneBelegeZu(zeilen, bekannt);
      for (const [i, z] of zeilen.entries()) {
        const j = partner[i];
        if (j === -1) bekannt.push(z);
        else {
          bekannt[j].saldo ??= z.saldo;
          bekannt[j].zweck ??= z.zweck;
        }
      }
    }
  }
  const gespeichert = new Map<string, Beleg[]>();
  for (const b of bestand) {
    const key = schluessel(b);
    if (stapel.has(key)) gruppe(gespeichert, key).push(beleg(b));
  }
  for (const [key, zeilen] of stapel) {
    const partner = ordneBelegeZu(zeilen, gespeichert.get(key) ?? []);
    for (const [i, z] of zeilen.entries()) neu[z.datei][z.zeile] = partner[i] === -1;
  }
  return neu;
}
