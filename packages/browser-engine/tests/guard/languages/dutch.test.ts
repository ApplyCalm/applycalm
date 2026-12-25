import { DUTCH } from "../../../src/guard/languages/dutch.ts";
import { testLanguage } from "./cases.ts";

testLanguage(DUTCH, {
  personal: [
    "date of birth: Geboortedatum | Uw geboortedatum (dd-mm-jjjj) | Geboortedag | Geb. datum | Datum van geboorte | Wanneer bent u geboren? | Wanneer ben je geboren? | Geboren op | Geboren | Datum < Geboorte",
    "year or month of birth: Geboortejaar | Geboortemaand",
    "password: Wachtwoord | Herhaal wachtwoord | Toegangscode | Pincode | PIN | Beveiligingsvraag",
    "code sent to the person: Verificatiecode | Bevestigingscode | Beveiligingscode | Eenmalige code",
    "citizen number: Burgerservicenummer | BSN | BSN-nummer | Sofinummer | Sofi-nummer | Rijksregisternummer | INSZ | Nationaal nummer | Identificatienummer",
    "tax or social security number: Belastingnummer | Fiscaal nummer | Btw-identificatienummer | Sociale zekerheidsnummer | Socialezekerheidsnummer",
    "bank account: Rekeningnummer | Bankrekening | Bankrekeningnummer | Bankgegevens | Naam van de bank | Naam bank | Rekeninghouder | Tenaamstelling",
    "bank card: Creditcard | Creditcardnummer | Kredietkaart | Betaalkaart | Bankpas | Kaartnummer | Kaarthouder | Pasnummer",
    "passport number: Paspoortnummer | Paspoort nr. | Nummer van uw paspoort | Nummer < Paspoort",
    "ID card number: Nummer identiteitskaart | Nummer identiteitsbewijs | ID-kaart nummer | Legitimatienummer",
    "driving licence number: Rijbewijsnummer | Nummer van het rijbewijs",
    "residence permit number: Nummer verblijfsvergunning | Nummer verblijfsdocument | Reisdocumentnummer",
    "dates of birth: Geboortedata",
    "document that proves who a person is: Nummer < Identiteitsdocument",
  ],
  ordinary: [
    "name: Voornaam | Achternaam | Naam | Tussenvoegsel | Meisjesnaam",
    "contact: E-mailadres | Telefoonnummer | Mobiel nummer | Straat en huisnummer | Postcode | Woonplaats",
    "place of birth and nationality: Geboorteplaats | Nationaliteit",
    "work: Salarisindicatie | Beschikbaar vanaf | Opzegtermijn | Aantal jaren ervaring | Motivatie | Personeelsnummer | Vacaturenummer",
    "a licence held: Heb je een rijbewijs B? | Bent u bevoegd om in Nederland te werken?",
  ],
  steps: [
    "next: Volgende | Volgende stap | Verder | Doorgaan | Ga verder | Ga door naar stap 2 | Naar volgende stap",
    "save and go on: Opslaan en verder | Bewaren en doorgaan",
    "add: Voeg werkervaring toe | Opleiding toevoegen",
    "to a step or a page: Naar de volgende pagina | Verder naar stap 2 van 3 | Naar het volgende onderdeel",
    "add a part: Voeg een taal toe | Voeg nog een ervaring toe | Nieuwe baan toevoegen | Vaardigheid toevoegen",
  ],
  sends: [
    "send or apply, in other words: Verzend sollicitatie | Sollicitatie insturen",
    "send the application: Sollicitatie verzenden | Versturen | Verstuur | Indienen | Solliciteer nu | Solliciteren | Stuur sollicitatie",
    "finish: Afronden | Voltooien | Voltooi sollicitatie | Klaar",
  ],
  uploads: [
    "send a file: Bestand verzenden | CV versturen | Verstuur bestand | Stuur je motivatiebrief | Verzend een brief",
    "hand in a file: CV indienen | CV insturen",
  ],
  persons: [
    "sign in or register: Verder met inloggen | Aanmelden | Registreren | Registreer en ga verder | Account toevoegen | Verder zonder account | Verder met LinkedIn | Doorgaan als gast",
    "confirm or agree: Bevestigen en verder | Akkoord en verder | Accepteren en doorgaan",
    "pay: Doorgaan naar betaling | Verder en betalen | Kopen | Bestellen | Voeg toe aan winkelwagen",
    "a file: Bestand toevoegen | Document toevoegen | Bijlage toevoegen | Foto toevoegen | Afbeelding toevoegen | CV toevoegen",
    "keep the posting: Toevoegen aan favorieten",
    "go on with the application: Verder met sollicitatie | Verder naar het formulier | Verder naar verzending | Doorgaan naar indiening",
  ],
});
