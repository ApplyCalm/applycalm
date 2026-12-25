import { SWEDISH } from "../../../src/guard/languages/swedish.ts";
import { testLanguage } from "./cases.ts";

testLanguage(SWEDISH, {
  personal: [
    "date of birth: Födelsedatum | Ange ditt födelsedatum | Födelsedag | När är du född? | Född | Datum < Födelse",
    "year or month of birth: Födelseår | Födelsemånad",
    "password: Lösenord | Upprepa lösenord | Lösen | Säkerhetsfråga | Pinkod",
    "code sent to the person: Engångskod | Engångslösenord | Verifieringskod | Bekräftelsekod | Säkerhetskod",
    "personal identity number: Personnummer | Personnummer (ÅÅMMDD-XXXX) | Person-nr | Personnr | Samordningsnummer",
    "tax number: Skattenummer | Skatteregistreringsnummer",
    "bank account: Kontonummer | Konto-nr | Bankkonto | Clearingnummer | Bankuppgifter | Kontouppgifter | Bankens namn | Namn på bank | Kontohavare | Kontoinnehavare | Bankgiro | Kontonumret",
    "bank card: Kreditkort | Kreditkortsnummer | Betalkort | Bankkort | Kortnummer | Kortinnehavare | Kortnumret",
    "passport number: Passnummer | Pass nr | Numret på passet | Nummer < Pass",
    "ID card number: ID-kortsnummer | Identitetskortets nummer | Nummer på legitimation",
    "driving licence number: Körkortsnummer",
    "residence permit number: Nummer på uppehållstillstånd | Uppehållskortets nummer | Resedokumentets nummer",
    "personal number: Personnumret",
    "document that proves who a person is: Nummer < Identitetshandling | Nummer < Identitetsdokument | Nummer < ID handling",
  ],
  ordinary: [
    "name: Förnamn | Efternamn | Namn",
    "contact: E-postadress | Telefonnummer | Mobilnummer | Gatuadress | Postnummer | Ort",
    "place of birth and nationality: Födelseort | Medborgarskap | Nationalitet",
    "work: Löneanspråk | Tillträdesdatum | Uppsägningstid | Antal års erfarenhet | Personligt brev | Referensnummer | Anställningsnummer",
    "a licence held: Har du B-körkort? | Har du arbetstillstånd i Sverige?",
  ],
  steps: [
    "next: Nästa | Nästa steg | Fortsätt | Vidare | Gå vidare | Gå till nästa steg | Till nästa sida",
    "save and go on: Spara och fortsätt",
    "add: Lägg till arbetslivserfarenhet",
    "to a step or a page: Fortsätt till steg 2 av 3 | Nästa avsnitt",
    "add a part: Lägg till en utbildning | Lägg till nytt språk | Lägg till ny erfarenhet | Lägg till kompetens | Lägg till jobb",
  ],
  sends: [
    "send or apply, in other words: Sänd ansökan",
    "send the application: Skicka | Skicka in ansökan | Ansök nu | Sök jobbet | Sök tjänsten",
    "finish: Slutför ansökan | Avsluta | Klar",
  ],
  uploads: ["send a file: Skicka fil | Skicka in CV | Sänd brev", "hand in a file: Skicka in CV"],
  persons: [
    "sign in or register: Fortsätt och logga in | Registrera dig | Lägg till konto | Fortsätt med LinkedIn | Fortsätt utan konto | Fortsätt som gäst",
    "confirm or agree: Bekräfta och fortsätt | Godkänn och fortsätt | Acceptera och fortsätt | Samtycker, fortsätt",
    "pay: Fortsätt till betalning | Fortsätt och betala | Köp | Beställ | Lägg till i varukorgen",
    "a file: Lägg till fil | Lägg till filer | Lägg till dokument | Lägg till bilaga | Lägg till bilagor | Lägg till foto | Lägg till bild | Lägg till CV | Lägg till meritförteckning",
    "keep the posting: Lägg till i favoriter",
    "go on with the application: Fortsätt ansökan | Fortsätt ansökningen | Fortsätt till formuläret | Fortsätt till inskick | Fortsätt till inlämning | Fortsätt till sändning",
  ],
});
