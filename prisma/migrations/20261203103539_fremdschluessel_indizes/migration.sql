-- CreateIndex
CREATE INDEX "Aenderungsprotokoll_benutzerId_idx" ON "Aenderungsprotokoll"("benutzerId");

-- CreateIndex
CREATE INDEX "Aufgabe_gesellschaftId_idx" ON "Aufgabe"("gesellschaftId");

-- CreateIndex
CREATE INDEX "Aufgabe_hausId_idx" ON "Aufgabe"("hausId");

-- CreateIndex
CREATE INDEX "Aufgabe_zustaendigId_idx" ON "Aufgabe"("zustaendigId");

-- CreateIndex
CREATE INDEX "Bankangebot_gesellschaftId_idx" ON "Bankangebot"("gesellschaftId");

-- CreateIndex
CREATE INDEX "Bankangebot_kreditId_idx" ON "Bankangebot"("kreditId");

-- CreateIndex
CREATE INDEX "Bankangebot_dokumentId_idx" ON "Bankangebot"("dokumentId");

-- CreateIndex
CREATE INDEX "Bericht_kreditId_idx" ON "Bericht"("kreditId");

-- CreateIndex
CREATE INDEX "Bericht_vorlageId_idx" ON "Bericht"("vorlageId");

-- CreateIndex
CREATE INDEX "Berichtsvorlage_vorgaengerId_idx" ON "Berichtsvorlage"("vorgaengerId");

-- CreateIndex
CREATE INDEX "Briefserie_briefvorlageId_idx" ON "Briefserie"("briefvorlageId");

-- CreateIndex
CREATE INDEX "Datenfreigabe_portfolioId_idx" ON "Datenfreigabe"("portfolioId");

-- CreateIndex
CREATE INDEX "Datenfreigabe_gesellschaftId_idx" ON "Datenfreigabe"("gesellschaftId");

-- CreateIndex
CREATE INDEX "Datenfreigabe_hausId_idx" ON "Datenfreigabe"("hausId");

-- CreateIndex
CREATE INDEX "Datenfreigabe_hausverwaltungId_idx" ON "Datenfreigabe"("hausverwaltungId");

-- CreateIndex
CREATE INDEX "Dokument_hochgeladenVonId_idx" ON "Dokument"("hochgeladenVonId");

-- CreateIndex
CREATE INDEX "Dokument_gesellschaftId_idx" ON "Dokument"("gesellschaftId");

-- CreateIndex
CREATE INDEX "Dokument_hausId_idx" ON "Dokument"("hausId");

-- CreateIndex
CREATE INDEX "Dokument_briefserieId_idx" ON "Dokument"("briefserieId");

-- CreateIndex
CREATE INDEX "Dokument_einheitId_idx" ON "Dokument"("einheitId");

-- CreateIndex
CREATE INDEX "Dokument_mietverhaeltnisId_idx" ON "Dokument"("mietverhaeltnisId");

-- CreateIndex
CREATE INDEX "Dokument_kreditId_idx" ON "Dokument"("kreditId");

-- CreateIndex
CREATE INDEX "Dokument_versicherungId_idx" ON "Dokument"("versicherungId");

-- CreateIndex
CREATE INDEX "Dokumentnachweis_gesellschaftId_idx" ON "Dokumentnachweis"("gesellschaftId");

-- CreateIndex
CREATE INDEX "Dokumentnachweis_hausId_idx" ON "Dokumentnachweis"("hausId");

-- CreateIndex
CREATE INDEX "Dokumentnachweis_kreditId_idx" ON "Dokumentnachweis"("kreditId");

-- CreateIndex
CREATE INDEX "Eingang_uploadLinkId_idx" ON "Eingang"("uploadLinkId");

-- CreateIndex
CREATE INDEX "Eingang_eingangMailId_idx" ON "Eingang"("eingangMailId");

-- CreateIndex
CREATE INDEX "GesellschaftZuweisung_gesellschaftId_idx" ON "GesellschaftZuweisung"("gesellschaftId");

-- CreateIndex
CREATE INDEX "Gesellschafter_investorId_idx" ON "Gesellschafter"("investorId");

-- CreateIndex
CREATE INDEX "Gesellschafter_mitgliedschaftId_idx" ON "Gesellschafter"("mitgliedschaftId");

-- CreateIndex
CREATE INDEX "HausZuweisung_hausId_idx" ON "HausZuweisung"("hausId");

-- CreateIndex
CREATE INDEX "HvKonto_hausverwaltungId_idx" ON "HvKonto"("hausverwaltungId");

-- CreateIndex
CREATE INDEX "HvKontostand_dokumentId_idx" ON "HvKontostand"("dokumentId");

-- CreateIndex
CREATE INDEX "HvKontostand_hvAusleseId_idx" ON "HvKontostand"("hvAusleseId");

-- CreateIndex
CREATE INDEX "HvUeberweisung_dokumentId_idx" ON "HvUeberweisung"("dokumentId");

-- CreateIndex
CREATE INDEX "HvUeberweisung_hvAusleseId_idx" ON "HvUeberweisung"("hvAusleseId");

-- CreateIndex
CREATE INDEX "Importvorgang_benutzerId_idx" ON "Importvorgang"("benutzerId");

-- CreateIndex
CREATE INDEX "Importvorgang_hausId_idx" ON "Importvorgang"("hausId");

-- CreateIndex
CREATE INDEX "Importvorgang_kreditId_idx" ON "Importvorgang"("kreditId");

-- CreateIndex
CREATE INDEX "Investition_einheitId_idx" ON "Investition"("einheitId");

-- CreateIndex
CREATE INDEX "KapitalabrufPosition_gesellschafterId_idx" ON "KapitalabrufPosition"("gesellschafterId");

-- CreateIndex
CREATE INDEX "Kapitalbewegung_abrufPositionId_idx" ON "Kapitalbewegung"("abrufPositionId");

-- CreateIndex
CREATE INDEX "KiAnalyse_benutzerId_idx" ON "KiAnalyse"("benutzerId");

-- CreateIndex
CREATE INDEX "KiVorschlag_benutzerId_idx" ON "KiVorschlag"("benutzerId");

-- CreateIndex
CREATE INDEX "Kontobewegung_dokumentId_idx" ON "Kontobewegung"("dokumentId");

-- CreateIndex
CREATE INDEX "Kredit_gesellschafterId_idx" ON "Kredit"("gesellschafterId");

-- CreateIndex
CREATE INDEX "Kreditsaldo_importvorgangId_idx" ON "Kreditsaldo"("importvorgangId");

-- CreateIndex
CREATE INDEX "Leerstandsmeldung_dokumentId_idx" ON "Leerstandsmeldung"("dokumentId");

-- CreateIndex
CREATE INDEX "Leerstandsmeldung_hvAusleseId_idx" ON "Leerstandsmeldung"("hvAusleseId");

-- CreateIndex
CREATE INDEX "Mailversand_hausverwaltungId_idx" ON "Mailversand"("hausverwaltungId");

-- CreateIndex
CREATE INDEX "Massnahme_einheitId_idx" ON "Massnahme"("einheitId");

-- CreateIndex
CREATE INDEX "Mieterstand_importvorgangId_idx" ON "Mieterstand"("importvorgangId");

-- CreateIndex
CREATE INDEX "Notiz_kreditId_idx" ON "Notiz"("kreditId");

-- CreateIndex
CREATE INDEX "Notiz_mieterId_idx" ON "Notiz"("mieterId");

-- CreateIndex
CREATE INDEX "Notiz_dokumentId_idx" ON "Notiz"("dokumentId");

-- CreateIndex
CREATE INDEX "Notiz_erwaehntId_idx" ON "Notiz"("erwaehntId");

-- CreateIndex
CREATE INDEX "Notiz_erstelltVonId_idx" ON "Notiz"("erstelltVonId");

-- CreateIndex
CREATE INDEX "Notiz_aufgabeId_idx" ON "Notiz"("aufgabeId");

-- CreateIndex
CREATE INDEX "NotizGruppe_gruppeId_idx" ON "NotizGruppe"("gruppeId");

-- CreateIndex
CREATE INDEX "Sicherheit_gesellschaftId_idx" ON "Sicherheit"("gesellschaftId");

-- CreateIndex
CREATE INDEX "Sicherheit_dokumentId_idx" ON "Sicherheit"("dokumentId");

-- CreateIndex
CREATE INDEX "SicherheitHaus_hausId_idx" ON "SicherheitHaus"("hausId");

-- CreateIndex
CREATE INDEX "SicherheitKredit_kreditId_idx" ON "SicherheitKredit"("kreditId");

-- CreateIndex
CREATE INDEX "Szenario_gesellschaftId_idx" ON "Szenario"("gesellschaftId");

-- CreateIndex
CREATE INDEX "Szenario_benutzerId_idx" ON "Szenario"("benutzerId");

-- CreateIndex
CREATE INDEX "Transaktionsraum_gesellschaftId_idx" ON "Transaktionsraum"("gesellschaftId");

-- CreateIndex
CREATE INDEX "Transaktionsraum_hausId_idx" ON "Transaktionsraum"("hausId");

-- CreateIndex
CREATE INDEX "TransaktionsraumDokument_dokumentId_idx" ON "TransaktionsraumDokument"("dokumentId");

-- CreateIndex
CREATE INDEX "Vertragsangabe_dokumentId_idx" ON "Vertragsangabe"("dokumentId");

-- CreateIndex
CREATE INDEX "Vertragsangabe_ausleseId_idx" ON "Vertragsangabe"("ausleseId");

-- CreateIndex
CREATE INDEX "Vertragsangabe_bestaetigtVonId_idx" ON "Vertragsangabe"("bestaetigtVonId");

-- CreateIndex
CREATE INDEX "Vertragsauslese_benutzerId_idx" ON "Vertragsauslese"("benutzerId");

-- CreateIndex
CREATE INDEX "Zahlauslese_hausId_idx" ON "Zahlauslese"("hausId");

-- CreateIndex
CREATE INDEX "Zahlauslese_kreditId_idx" ON "Zahlauslese"("kreditId");

-- CreateIndex
CREATE INDEX "Zahlauslese_einheitId_idx" ON "Zahlauslese"("einheitId");

-- CreateIndex
CREATE INDEX "Zuordnungsregel_gesellschaftId_idx" ON "Zuordnungsregel"("gesellschaftId");

-- CreateIndex
CREATE INDEX "Zuordnungsregel_hausId_idx" ON "Zuordnungsregel"("hausId");

-- CreateIndex
CREATE INDEX "Zuordnungsregel_kreditId_idx" ON "Zuordnungsregel"("kreditId");
