import { DANISH } from "../../../src/guard/languages/danish.ts";
import { testLanguage } from "./cases.ts";

testLanguage(DANISH, {
  personal: [
    "date of birth: Fødselsdato | Angiv din fødselsdato | Fødselsdag | Hvornår er du født? | Født | Dato < Fødsel",
    "year or month of birth: Fødselsår | Fødselsmåned",
    "password: Adgangskode | Gentag adgangskode | Kodeord | Sikkerhedsspørgsmål | Pinkode",
    "code sent to the person: Engangskode | Bekræftelseskode | Verifikationskode | Sikkerhedskode",
    "personal identity number: CPR-nummer | CPR-nummer (DDMMÅÅ-XXXX) | CPR-nr. | CPR | Personnummer",
    "tax number: Skattenummer",
    "bank account: Kontonummer | Konto-nr. | Registreringsnummer | Reg.nr. | Bankkonto | Bankens navn | Navn på bank | Bankoplysninger | Kontooplysninger | Kontohaver | Kontoindehaver | NemKonto",
    "bank card: Kreditkort | Kreditkortnummer | Betalingskort | Dankort | Bankkort | Kortnummer | Kortholder",
    "passport number: Pasnummer | Pas nr. | Nummer på passet | Nummer < Pas",
    "ID card number: ID-kortnummer | Identitetskortets nummer | Legitimationsnummer",
    "driving licence number: Kørekortnummer",
    "residence permit number: Nummer på opholdstilladelse | Opholdskortnummer | Rejsedokumentnummer",
    "document that proves who a person is: Nummer < Identitetsbevis | Nummer < Identitetsdokument | Nummer < ID bevis",
  ],
  ordinary: [
    "name: Fornavn | Efternavn | Navn",
    "contact: E-mailadresse | Telefonnummer | Mobilnummer | Vejnavn og husnummer | Postnummer | By",
    "place of birth and nationality: Fødested | Statsborgerskab | Nationalitet",
    "work: Lønforventning | Tiltrædelsesdato | Opsigelsesvarsel | Antal års erfaring | Motiveret ansøgning | Referencenummer | Medarbejdernummer",
    "a licence held: Har du kørekort B? | Har du arbejdstilladelse i Danmark?",
  ],
  steps: [
    "next: Næste | Næste trin | Fortsæt | Videre | Gå videre | Gå til næste side | Til næste trin",
    "save and go on: Gem og fortsæt",
    "add: Tilføj erhvervserfaring",
    "to a step or a page: Videre til trin 2 af 3 | Næste afsnit",
    "add a part: Tilføj en uddannelse | Tilføj et nyt sprog | Tilføj ny erfaring | Tilføj kompetence | Tilføj et job",
  ],
  sends: [
    "send or apply, in other words: Søg jobbet",
    "send the application: Send | Send ansøgning | Indsend ansøgning | Ansøg nu | Søg stillingen | Søg nu",
    "finish: Fuldfør | Afslut | Færdig",
  ],
  uploads: ["send a file: Send fil | Send et brev", "hand in a file: Indsend CV"],
  persons: [
    "sign in or register: Log ind og fortsæt | Log på | Registrer dig | Tilmeld dig | Tilføj konto | Fortsæt med LinkedIn | Fortsæt uden konto | Fortsæt som gæst",
    "confirm or agree: Bekræft og fortsæt | Accepter og fortsæt | Godkend og fortsæt | Samtykke og fortsæt",
    "pay: Fortsæt til betaling | Køb | Bestil | Tilføj til kurv",
    "a file: Tilføj fil | Tilføj filer | Tilføj dokument | Tilføj bilag | Vedhæft | Tilføj foto | Tilføj billede | Tilføj CV",
    "keep the posting: Tilføj til favoritter",
    "go on with the application: Fortsæt ansøgningen | Fortsæt til formularen | Fortsæt til afsendelse | Videre til indsendelse",
  ],
});
