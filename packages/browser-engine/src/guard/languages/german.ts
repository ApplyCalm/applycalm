import type { LanguageWords } from "./shape.ts";

export const GERMAN: LanguageWords = {
  language: "German",
  personal: [
    "pass nr",
    "geburtsdatum*, geburtstag*, geburtsdaten, geburtsjahr*, geburtsmonat*, geb datum, gebdatum, geboren am, sie geboren, =geboren, =geburt",
    "passwort*, passwoerter, kennwort*, kennwoerter, geheimzahl*, sicherheitsfrage*, *geheimnummer",
    "bestätigungscode*, bestaetigungscode*, verifizierungscode*, sicherheitscode*, einmalcode*, einmalpasswort*",
    "steuer id, steueridentifikationsnummer*, steuerliche identifikationsnummer, steuernummer*, steuer nr, steuernr, steuer identifikationsnummer, idnr",
    "sozialversicherungsnummer*, sozialversicherungs nr, sv nummer, svnr, rentenversicherungsnummer*, versicherungsnummer*, versichertennummer*, ahv nummer, ahv nr, ahvn13",
    "bankverbindung*, kontonummer*, konto nr, kontonr, kontoinhaber*, bankkonto*, bankkonten, bankleitzahl*, blz, bankdaten, kontodaten, name der bank, kreditinstitut*, girokonto*",
    "kreditkarte*, debitkarte*, ec karte, girocard, bankkarte*, kartennummer*, karteninhaber*, prüfziffer*, pruefziffer*, kartenprüfnummer*",
    "passnummer*",
  ],
  documents:
    "=pass, zum pass, passes, reisepass*, personalausweis*, ausweis*, führerschein*, fuehrerschein*, aufenthaltstitel*, aufenthaltserlaubnis*, aufenthaltsgenehmigung*, reisedokument*, identitätsnachweis*, identitätsdokument*, legitimationsdokument*",
  accounts: "konto, kontos, karte",
  numbers: "nummer*, nr",
  endings: ["s, es, e, en, n, em, er, ern"],
  asking:
    "bitte, ihr, ihre, ihren, ihrer, ihres, dein, deine, der, die, das, des, eingeben, geben, sie, ein, an, angeben",
  next: "weiter, nächster, nächste, nächsten, fortfahren, fortsetzen",
  addLast: "hinzufügen, hinzufuegen",
  saves: "speichern, sichern",
  before: "und, zum, zur",
  parts: "schritt, seite, abschnitt, von, zu",
  things: "berufserfahrung, erfahrung, ausbildung, sprache, kenntnis, stelle, eine, weitere, neue",
  sends:
    "absenden, senden, abschicken, einreichen, bewerben, bewerbung abschließen, abschließen, fertigstellen, beenden, jetzt bewerben, übermitteln, fertig, versenden, schicken",
  refuses:
    "bestätigen, anmelden, anmeldung, einloggen, login, registrieren, registrierung, konto, benutzerkonto, zustimmen, akzeptieren, einverstanden, bezahlen, zahlung, kaufen, kostenpflichtig, bestellen, hochladen, mit, ohne, als gast, favoriten, merkliste, warenkorb, zahlen",
  files: "datei*, dokument*, anhang, anhänge, foto*, bild*, lebenslauf*, zeugnis*, cv, anschreiben",
  gives: "senden, schicken, einreichen, übermitteln, versenden",
  applications: "bewerbung*, formular*, versand*, einreichung*, übermittlung*, abschluss*",
  and: "und",
};
