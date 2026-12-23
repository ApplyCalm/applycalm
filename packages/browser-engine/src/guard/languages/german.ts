import type { LanguageWords } from "./shape.ts";

export const GERMAN: LanguageWords = {
  language: "German",
  personal: [
    "pass nr",
    "geburtsdatum*, geburtstag*, geburtsjahr*, geburtsmonat*, geb datum, gebdatum, geboren am, sie geboren, =geboren, =geburt",
    "passwort*, passwoerter, kennwort*, kennwoerter, geheimzahl*, sicherheitsfrage*, *geheimnummer",
    "bestätigungscode*, bestaetigungscode*, verifizierungscode*, sicherheitscode*, einmalcode*, einmalpasswort*",
    "steuer id, steueridentifikationsnummer*, steuerliche identifikationsnummer, steuernummer*, steuer nr, steuernr, steuer identifikationsnummer, idnr",
    "sozialversicherungsnummer*, sozialversicherungs nr, sv nummer, svnr, rentenversicherungsnummer*, versicherungsnummer*, versichertennummer*, ahv nummer, ahv nr, ahvn13",
    "bankverbindung*, kontonummer*, konto nr, kontonr, kontoinhaber*, bankkonto*, bankleitzahl*, blz, bankdaten, kontodaten, name der bank, kreditinstitut*, girokonto*",
    "kreditkarte*, debitkarte*, ec karte, girocard, bankkarte*, kartennummer*, karteninhaber*, prüfziffer*, pruefziffer*, kartenprüfnummer*",
    "passnummer*",
  ],
  documents:
    "=pass, zum pass, passes, reisepass*, personalausweis*, ausweis*, führerschein*, fuehrerschein*, aufenthaltstitel*, aufenthaltserlaubnis*, aufenthaltsgenehmigung*, reisedokument*",
  accounts: "konto, kontos, karte",
  numbers: "nummer*, nr",
  parts: "tag, monat, jahr, datum, nummer, nr, tt, jjjj, ablaufdatum, gültig bis",
  asking:
    "bitte, ihr, ihre, ihren, ihrer, ihres, dein, deine, der, die, das, des, eingeben, geben, sie, ein, an, angeben",
  answering:
    "auswählen, bitte auswählen, bitte wählen, wählen, ihre antwort, antwort, pflichtfeld, optional, erforderlich",
  next: "weiter, nächster, nächste, nächsten, fortfahren, fortsetzen",
  addLast: "hinzufügen, hinzufuegen",
  before: "speichern, und, zum, zur, sichern",
  sends:
    "absenden, senden, abschicken, einreichen, bewerben, bewerbung abschließen, abschließen, fertigstellen, beenden, jetzt bewerben, übermitteln, fertig",
  refuses:
    "bestätigen, anmelden, anmeldung, einloggen, login, registrieren, registrierung, konto, benutzerkonto, zustimmen, akzeptieren, einverstanden, bezahlen, zahlung, kaufen, kostenpflichtig, bestellen, datei*, dokument*, anhang, anhänge, foto*, bild*, lebenslauf*, zeugnis*, hochladen, mit, ohne, als gast, favoriten, merkliste, warenkorb",
  and: "und",
};
