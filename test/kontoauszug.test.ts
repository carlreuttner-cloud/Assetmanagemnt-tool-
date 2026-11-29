import { describe, expect, it } from "vitest";
import { ibanTeile, leseKontoauszuege, ordneZu, saldoArt } from "@/lib/import/kontoauszug";

const CAMT = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08">
 <BkToCstmrStmt>
  <GrpHdr><MsgId>M1</MsgId><CreDtTm>2027-01-02T08:00:00</CreDtTm></GrpHdr>
  <Stmt>
   <Id>STMT-2026-12</Id>
   <ElctrncSeqNb>12</ElctrncSeqNb>
   <CreDtTm>2027-01-02T08:00:00</CreDtTm>
   <Acct><Id><IBAN>DE12 5005 0000 0012 3456 78</IBAN></Id><Ccy>EUR</Ccy></Acct>
   <Bal><Tp><CdOrPrtry><Cd>OPBD</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">1250000.00</Amt><CdtDbtInd>DBIT</CdtDbtInd><Dt><Dt>2026-11-30</Dt></Dt></Bal>
   <Bal><Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">1245312.47</Amt><CdtDbtInd>DBIT</CdtDbtInd><Dt><Dt>2026-12-31</Dt></Dt></Bal>
   <Ntry><Amt Ccy="EUR">4687.53</Amt><CdtDbtInd>CRDT</CdtDbtInd></Ntry>
   <Ntry><Amt Ccy="EUR">3900.00</Amt><CdtDbtInd>DBIT</CdtDbtInd></Ntry>
  </Stmt>
  <Stmt>
   <Id>STMT-2</Id>
   <Acct><Id><Othr><Id>9988776655</Id></Othr></Id><Ccy>EUR</Ccy></Acct>
   <Bal><Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">5000.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><Dt><DtTm>2026-12-31T23:59:59</DtTm></Dt></Bal>
  </Stmt>
 </BkToCstmrStmt>
</Document>`;

const MT940 = `:20:STARTUMSE
:25:50050000/0012345678
:28C:00012/001
:60F:D261130EUR1250000,00
:61:2612301230C4687,53NTRFNONREF
:86:166?00TILGUNG
:62F:D261231EUR1245312,47
-
:20:STARTUMSE
:25:DE89370400440532013000
:28C:00001/001
:60F:C261130EUR100,
:62F:C261231EUR100,
-`;

describe("Kontoauszüge lesen", () => {
  it("liest CAMT.053 mit Schlusssaldo, Stichtag und Richtung", () => {
    const r = leseKontoauszuege(CAMT);
    expect(r.fehler).toBeNull();
    expect(r.auszuege).toHaveLength(2);
    const [a, b] = r.auszuege;
    expect(a.iban).toBe("DE12500500000012345678");
    expect(a.auszugNummer).toBe("12");
    expect(a.erstelltAm).toBe("2027-01-02");
    expect(a.schlusssaldo?.datum).toBe("2026-12-31");
    expect(a.schlusssaldo?.betrag.toFixed(2)).toBe("1245312.47");
    expect(a.schlusssaldo?.richtung).toBe("SOLL");
    expect(a.anfangssaldo?.betrag.toFixed(2)).toBe("1250000.00");
    expect(a.umsaetze).toBe(2);
    expect(a.waehrung).toBe("EUR");
    expect(b.kontonummer).toBe("9988776655");
    expect(b.schlusssaldo?.richtung).toBe("HABEN");
    expect(b.schlusssaldo?.datum).toBe("2026-12-31");
    expect(b.auszugNummer).toBe("STMT-2");
  });

  it("lehnt CAMT.052 (Tagesreport, kein Auszug) ab", () => {
    const r = leseKontoauszuege(CAMT.replace(/camt\.053/g, "camt.052").replace(/BkToCstmrStmt/g, "BkToCstmrAcctRpt"));
    expect(r.fehler).toBe("camt052");
  });

  it("liest MT940 mit BLZ/Kontonummer und IBAN", () => {
    const r = leseKontoauszuege(MT940);
    expect(r.format).toBe("MT940");
    expect(r.auszuege).toHaveLength(2);
    const [a, b] = r.auszuege;
    expect(a.blz).toBe("50050000");
    expect(a.kontonummer).toBe("0012345678");
    expect(a.auszugNummer).toBe("00012/001");
    expect(a.schlusssaldo).toMatchObject({ datum: "2026-12-31", richtung: "SOLL" });
    expect(a.schlusssaldo?.betrag.toFixed(2)).toBe("1245312.47");
    expect(a.umsaetze).toBe(1);
    expect(b.iban).toBe("DE89370400440532013000");
    expect(b.schlusssaldo?.betrag.toFixed(2)).toBe("100.00");
    expect(saldoArt(b.schlusssaldo!.richtung)).toBe("GUTHABEN");
  });

  it("erkennt unbekannte Dateien", () => {
    expect(leseKontoauszuege("Datum;Betrag\n01.01.2026;5").fehler).toBe("unbekanntesFormat");
  });

  it("ordnet über IBAN, BLZ+Kontonummer oder Kreditnummer zu", () => {
    const kredite = [
      { id: "k1", iban: "DE12 5005 0000 0012 3456 78", kreditnummer: null },
      { id: "k2", iban: null, kreditnummer: "9988776655" },
    ];
    const camt = leseKontoauszuege(CAMT).auszuege;
    expect(ordneZu(camt[0], kredite)).toEqual({ kreditId: "k1", ueber: "iban" });
    expect(ordneZu(camt[1], kredite)).toEqual({ kreditId: "k2", ueber: "kreditnummer" });
    const mt = leseKontoauszuege(MT940).auszuege;
    expect(ordneZu(mt[0], kredite)).toEqual({ kreditId: "k1", ueber: "kontonummer" });
    expect(ordneZu(mt[1], kredite)).toBeNull();
    expect(ibanTeile("DE12500500000012345678")).toEqual({ blz: "50050000", kontonummer: "12345678" });
  });
});

describe("Beispiel-Kontoauszüge der Testdaten", () => {
  it("passen zu den Krediten und Restschulden am Stichtag", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { erzeugePortfolio, STICHTAG } = await import("../prisma/testdaten/portfolio");
    const p = erzeugePortfolio();
    const kredite = p.kredite.map((k) => ({ id: k.schluessel, iban: k.iban, kreditnummer: k.kreditnummer }));
    const ordner = join(__dirname, "..", "testdaten", "kontoauszuege");
    const camt = leseKontoauszuege(readFileSync(join(ordner, "camt053-2026-10.xml"), "utf8"));
    const mt = leseKontoauszuege(readFileSync(join(ordner, "mt940-musterland-volksbank-2026-10.sta"), "latin1"));
    const alle = [...camt.auszuege, ...mt.auszuege];
    expect(alle).toHaveLength(p.kredite.length + 1);
    let ohne = 0;
    for (const a of alle) {
      const z = ordneZu(a, kredite);
      if (!z) {
        ohne++;
        continue;
      }
      const k = p.kredite.find((x) => x.schluessel === z.kreditId)!;
      expect(a.schlusssaldo?.datum).toBe(STICHTAG);
      expect(a.schlusssaldo?.betrag.toFixed(2)).toBe(k.restschuldStichtag.toFixed(2));
      expect(a.anfangssaldo!.betrag.greaterThanOrEqualTo(a.schlusssaldo!.betrag)).toBe(true);
    }
    expect(ohne).toBe(1);
  });
});
