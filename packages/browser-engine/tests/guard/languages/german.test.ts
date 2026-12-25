import { GERMAN } from "../../../src/guard/languages/german.ts";
import { testLanguage } from "./cases.ts";

testLanguage(GERMAN, {
  personal: [
    "date of birth: Geburtsdatum | Ihr Geburtsdatum (TT.MM.JJJJ) | Geburts-Datum | Geb.-Datum | Gebdatum | GEBURTSTAG | Geboren am | Wann sind Sie geboren? | Geboren | Datum < Geburt",
    "year or month of birth: Geburtsjahr | Geburtsmonat",
    "password: Passwort | Passwort wiederholen | Kennwoerter | Neue Passwörter | Passwoerter | Kennwort | Kennwörter | Geheimzahl | PIN / Geheimnummer | Sicherheitsfrage",
    "code sent to the person: Bestätigungscode | Bestaetigungscode | Verifizierungscode | Sicherheitscode | Einmalcode | Einmalpasswort",
    "tax number: Steuer-ID | Steueridentifikationsnummer | Steuerliche Identifikationsnummer | Steuernummer | Steuer-Nr. | Steuernr. | Steuer-Identifikationsnummer | IdNr.",
    "social security number: Sozialversicherungsnummer | Sozialversicherungs-Nr. | SV-Nummer | SVNR | Rentenversicherungsnummer | Versicherungsnummer | Versichertennummer | AHV-Nummer | AHV-Nr. | AHVN13",
    "bank account: Bankverbindung | Kontonummer | Konto-Nr. | Kontonr. | Kontoinhaber | Kontoinhaberin | Bankkonto | Bankleitzahl | BLZ | Bankdaten | Kontodaten | Name der Bank | Kreditinstitut | Girokonto",
    "bank card: Kreditkarte | Kreditkartennummer | Debitkarte | EC-Karte | Girocard | Bankkarte | Kartennummer | Karteninhaber | Prüfziffer | Pruefziffer | Kartenprüfnummer",
    "passport number: Passnummer | Pass-Nr. | Nummer Ihres Passes | Reisepassnummer | Nummer des Reisepasses | Nummer < Pass | Nummer < Reisepass | Nr. < Angaben zum Pass",
    "ID card number: Personalausweisnummer | Ausweisnummer | Ausweis-Nr.",
    "driving licence number: Führerscheinnummer | Fuehrerscheinnummer | Nummer des Führerscheins",
    "residence permit number: Nummer des Aufenthaltstitels | Nummer der Aufenthaltserlaubnis | Nummer der Aufenthaltsgenehmigung | Reisedokument Nummer",
    "plurals: Geburtsdaten | Bankkonten",
    "document that proves who a person is: Nummer < Identitätsnachweis | Nummer < Identitätsdokument | Nummer < Legitimationsdokument",
  ],
  ordinary: [
    "how problems are solved: Wie gehen Sie vor, wenn Sie Probleme lösen?",
    "name: Vorname | Nachname | Name | Geburtsname",
    "contact: E-Mail-Adresse | Telefonnummer | Handynummer | Straße und Hausnummer | Postleitzahl | Ort",
    "place of birth and nationality: Geburtsort | Staatsangehörigkeit",
    "work: Gehaltsvorstellung | Frühester Eintrittstermin | Kündigungsfrist | Berufserfahrung in Jahren | Anschreiben | Personalnummer | Referenznummer",
    "a licence held: Haben Sie einen Führerschein der Klasse B? | Besitzen Sie eine gültige Arbeitserlaubnis?",
    "words near a private one: Passt die Stelle zu Ihnen? | Verpassen Sie keine Neuigkeiten",
  ],
  steps: [
    "next: Weiter | Weiter zum nächsten Schritt | Nächster Schritt | Nächste Seite | Zum nächsten Schritt | Zur nächsten Seite | Fortfahren | Fortsetzen",
    "save and go on: Speichern und weiter | Sichern und fortfahren",
    "add: Berufserfahrung hinzufügen | Weitere Ausbildung hinzufuegen",
    "to a step or a page: Weiter zu Schritt 2 von 3 | Nächster Abschnitt",
    "add a part: Eine Sprache hinzufügen | Neue Stelle hinzufügen | Erfahrung hinzufügen | Kenntnis hinzufügen",
  ],
  sends: [
    "send or apply, in other words: Bewerbung versenden",
    "send the application: Bewerbung absenden | Senden | Abschicken | Bewerbung einreichen | Jetzt bewerben | Bewerbung übermitteln | Weiter und absenden",
    "finish: Bewerbung abschließen | Fertigstellen | Beenden | Fertig",
  ],
  uploads: [
    "send a file: Datei senden | Lebenslauf schicken | Anschreiben senden | CV senden",
    "hand in a file: Lebenslauf einreichen | CV übermitteln | Lebenslauf versenden",
  ],
  persons: [
    "sign in or register: Weiter zur Anmeldung | Anmelden | Einloggen | Login | Registrieren | Weiter zur Registrierung | Konto hinzufügen | Benutzerkonto | Weiter mit LinkedIn | Weiter ohne Konto | Weiter als Gast",
    "confirm or agree: Bestätigen und weiter | Weiter und zustimmen | Akzeptieren und weiter | Einverstanden, weiter",
    "pay: Weiter zur Zahlung | Bezahlen | Kaufen | Kostenpflichtig bestellen | Zum Warenkorb hinzufügen",
    "a file: Datei hinzufügen | Dokumente hinzufügen | Anhang hinzufügen | Anhänge hinzufügen | Foto hinzufügen | Bild hinzufügen | Lebenslauf hinzufügen | Zeugnisse hinzufügen | Hochladen",
    "keep the posting: Zu Favoriten hinzufügen | Zur Merkliste hinzufügen",
    "go on with the application: Weiter und Bewerbung schicken | Weiter zum Formular | Weiter zum Versand | Weiter zur Einreichung | Weiter zur Übermittlung | Weiter zum Abschluss | Weiter und zahlen",
  ],
});
