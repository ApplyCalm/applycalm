import { FINNISH } from "../../../src/guard/languages/finnish.ts";
import { testLanguage } from "./cases.ts";

testLanguage(FINNISH, {
  personal: [
    "date of birth: Syntymäaika | Anna syntymäaikasi (pp.kk.vvvv) | Syntymäajan päivä | Syntymäpäivä | Milloin olet syntynyt? | Milloin olette syntynyt? | Syntynyt | Päivä < Syntymä",
    "year or month of birth: Syntymävuosi | Syntymäkuukausi",
    "password: Salasana | Vahvista salasana | Tunnussana | Turvakysymys | PIN-koodi | Tunnusluku",
    "code sent to the person: Vahvistuskoodi | Varmennuskoodi | Kertakäyttökoodi | Kertakäyttöinen koodi | Turvakoodi",
    "personal identity code: Henkilötunnus | Henkilötunnuksesi | Hetu | HETU | Sosiaaliturvatunnus",
    "tax number: Veronumero",
    "bank account: Tilinumero | Tilin numero | Pankkitili | Pankkitilin numero | Pankin nimi | Pankkiyhteys | Tilinhaltija | Tilinomistaja",
    "bank card: Luottokortti | Luottokortin numero | Pankkikortti | Maksukortti | Korttinumero | Kortin numero | Kortinhaltija",
    "passport number: Passin numero | Passinumero | Numero < Passi | Passin nro",
    "ID card number: Henkilökortin numero | Henkilöllisyystodistuksen numero",
    "driving licence number: Ajokortin numero",
    "residence permit number: Oleskeluluvan numero | Numero < Oleskelulupa | Matkustusasiakirjan numero",
    "passport or bank with a possessive: Passisi numero | Pankkisi nimi",
    "document that proves who a person is: Numero < Henkilöllisyyden todistava asiakirja | Numero < Henkilöllisyyden osoittava asiakirja | Numero < Henkilöasiakirja",
  ],
  ordinary: [
    "name: Etunimi | Sukunimi | Nimi",
    "contact: Sähköpostiosoite | Puhelinnumero | Matkapuhelin | Katuosoite | Postinumero | Kaupunki",
    "place of birth and nationality: Syntymäpaikka | Kansalaisuus",
    "work: Palkkatoive | Aloituspäivä | Irtisanomisaika | Työkokemus vuosina | Hakemuskirje | Viitenumero",
    "a licence held: Onko sinulla B-ajokortti? | Onko sinulla työlupa Suomessa?",
  ],
  steps: [
    "next: Seuraava | Seuraava vaihe | Seuraavaan vaiheeseen | Siirry seuraavalle sivulle | Jatka | Eteenpäin",
    "save and go on: Tallenna ja jatka",
    "add: Lisää työkokemus",
    "to a step or a page: Seuraava sivu | Seuraava osio | Siirry seuraavaan osioon",
    "add a part: Lisää kokemus | Lisää koulutus | Lisää uusi kieli | Lisää taito | Lisää toinen työpaikka",
  ],
  sends: [
    "send or apply, in other words: Jätä hakemus",
    "send the application: Lähetä | Lähetä hakemus | Hae paikkaa | Hae työpaikkaa | Hae nyt",
    "finish: Viimeistele | Valmis | Lopeta",
  ],
  uploads: ["send a file: Lähetä tiedosto | Lähetä CV | Lähetä kirje"],
  persons: [
    "sign in or register: Kirjaudu sisään | Jatka kirjautumalla, kirjaudu | Rekisteröidy | Lisää tili | Jatka LinkedInillä, LinkedIn | Jatka ilman tiliä | Jatka vieraana",
    "confirm or agree: Vahvista ja jatka | Hyväksy ja jatka | Jatka, suostun",
    "pay: Jatka maksuun | Maksa | Osta | Tilaa | Lisää ostoskoriin",
    "a file: Lisää tiedosto | Lisää asiakirja | Lisää liite | Lisää liitteet | Liitä | Lisää kuva | Lisää valokuva | Lisää CV | Lisää ansioluettelo",
    "keep the posting: Lisää suosikkeihin",
    "go on with the application: Jatka hakemusta | Jatka lomakkeeseen | Jatka lähetykseen | Jatka lähettämiseen | Jatka Googlella",
  ],
});
