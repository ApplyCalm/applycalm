import { NORWEGIAN } from "../../../src/guard/languages/norwegian.ts";
import { testLanguage } from "./cases.ts";

testLanguage(NORWEGIAN, {
  personal: [
    "date of birth: Fødselsdato | Oppgi din fødselsdato | Fødselsdag | Når er du født? | Født | Dato < Fødsel",
    "year or month of birth: Fødselsår | Fødselsmåned",
    "password: Passord | Gjenta passord | Sikkerhetsspørsmål | Pinkode | PIN-kode",
    "code sent to the person: Engangskode | Engangspassord | Bekreftelseskode | Verifiseringskode | Sikkerhetskode",
    "national identity number: Fødselsnummer | Fødselsnummer (11 siffer) | Fødselsnr. | Fødsels- og personnummer | Personnummer | D-nummer",
    "tax number: Skattenummer",
    "bank account: Kontonummer | Konto-nr. | Bankkonto | Bankens navn | Navn på bank | Kontoopplysninger | Bankopplysninger | Kontoeier | Kontoinnehaver",
    "bank card: Kredittkort | Kredittkortnummer | Betalingskort | Bankkort | Kortnummer | Kortholder",
    "passport number: Passnummer | Pass nr. | Nummer på passet | Nummer < Pass",
    "ID card number: ID-kortnummer | Identitetskortets nummer | Legitimasjonsnummer",
    "driving licence number: Førerkortnummer",
    "residence permit number: Nummer på oppholdstillatelse | Oppholdskortnummer | Reisedokumentnummer",
    "document that proves who a person is: Nummer < Identitetsbevis | Nummer < Identitetsdokument | Nummer < ID bevis",
  ],
  ordinary: [
    "name: Fornavn | Etternavn | Navn",
    "contact: E-postadresse | Telefonnummer | Mobilnummer | Gateadresse | Postnummer | Poststed",
    "place of birth and nationality: Fødested | Statsborgerskap | Nasjonalitet",
    "work: Lønnsforventning | Tiltredelsesdato | Oppsigelsestid | Antall års erfaring | Søknadsbrev | Referansenummer | Ansattnummer",
    "a licence held: Har du førerkort klasse B? | Har du arbeidstillatelse i Norge?",
  ],
  steps: [
    "next: Neste | Neste steg | Fortsett | Videre | Gå videre | Gå til neste side | Til neste steg",
    "save and go on: Lagre og fortsett",
    "add: Legg til arbeidserfaring",
    "to a step or a page: Fortsett til steg 2 av 3 | Neste del",
    "add a part: Legg til en utdanning | Legg til nytt språk | Legg til ny jobb | Legg til erfaring | Legg til ferdighet",
  ],
  sends: [
    "send or apply, in other words: Lever søknad | Søk på jobben",
    "send the application: Send | Send inn | Send søknad | Send søknaden | Søk på stillingen | Søk nå",
    "finish: Fullfør | Avslutt | Ferdig",
  ],
  uploads: ["send a file: Send fil | Send brev", "hand in a file: Send inn CV"],
  persons: [
    "sign in or register: Logg inn og fortsett | Logg på | Registrer deg | Legg til konto | Fortsett med LinkedIn | Fortsett uten konto | Fortsett som gjest",
    "confirm or agree: Bekreft og fortsett | Godta og fortsett | Godkjenn | Aksepter og fortsett | Samtykk og fortsett",
    "pay: Fortsett til betaling | Kjøp | Bestill | Legg til i handlekurven",
    "a file: Legg til fil | Legg til filer | Legg til dokument | Legg til vedlegg | Legg til foto | Legg til bilde | Legg til CV",
    "keep the posting: Legg til i favoritter",
    "go on with the application: Fortsett søknaden | Fortsett til skjemaet | Fortsett til innsending | Fortsett til sending",
  ],
});
