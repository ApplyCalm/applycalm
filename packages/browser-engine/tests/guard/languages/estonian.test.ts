import { ESTONIAN } from "../../../src/guard/languages/estonian.ts";
import { testLanguage } from "./cases.ts";

testLanguage(ESTONIAN, {
  personal: [
    "date of birth: Sünniaeg | Sünniaja päev | Sünnikuupäev (pp.kk.aaaa) | Sünnipäev | Millal olete sündinud? | Millal oled sündinud? | Sündinud",
    "year or month of birth: Sünniaasta | Sünnikuu",
    "password: Parool | Korrake parooli | Salasõna | Turvaküsimus | PIN-kood",
    "code sent to the person: Kinnituskood | Turvakood | Ühekordne kood | Sisestage ühekordse koodi numbrid",
    "personal identification or tax number: Isikukood | Teie isikukood | Maksukohustuslase number",
    "bank account: Pangakonto | Kontonumber | Arvelduskonto | Panga nimi | Pangaandmed | Konto omanik",
    "bank card: Krediitkaart | Deebetkaart | Pangakaart | Kaardi number | Kaardinumber | Kaardi omanik",
    "passport number: Passi number | Number < Pass | Passi nr",
    "ID card or licence number: ID-kaardi number | Isikutunnistuse number | Juhiloa number | Number < Juhiluba",
    "residence permit number: Elamisloa number | Number < Elamisluba | Reisidokumendi number",
    "document that proves who a person is: Number < Isikut tõendav dokument | Number < Isikut tõendava dokumendi",
  ],
  ordinary: [
    "name: Eesnimi | Perekonnanimi | Nimi",
    "contact: E-posti aadress | Telefoninumber | Mobiiltelefon | Aadress | Postiindeks | Linn",
    "place of birth and nationality: Sünnikoht | Kodakondsus",
    "work: Palgasoov | Tööle asumise kuupäev | Töökogemus aastates | Kaaskiri | Viitenumber",
    "a licence held: Kas teil on B-kategooria juhiluba? | Kas teil on tööluba?",
  ],
  steps: [
    "next: Järgmine | Järgmine samm | Mine järgmisele sammule | Jätka | Jätkake | Edasi",
    "save and go on: Salvesta ja jätka | Salvestage ja jätkake",
    "add: Lisa töökogemus",
    "to a step or a page: Järgmine leht | Mine järgmisele lehele | Järgmine jaotis | Mine järgmisesse jaotisesse",
    "add a part: Lisa kogemus | Lisa haridus | Lisa uus keel | Lisa oskus | Lisa teine töökoht",
  ],
  sends: [
    "send the application: Saada | Saatke | Esita | Esitage | Kandideeri | Kandideerige",
    "finish: Lõpeta | Valmis",
  ],
  uploads: [
    "send a file: Saada fail | Saatke CV | Saada kiri",
    "hand in a file: Esita CV | Esitage CV",
  ],
  persons: [
    "sign in or register: Logi sisse | Registreeri | Lisa konto | Jätka ilma kontota | Jätka külalisena",
    "confirm or agree: Kinnita ja jätka | Nõustu ja jätka",
    "pay: Maksa | Edasi maksma | Osta | Telli | Lisa ostukorvi",
    "a file: Lisa fail | Lisa faili | Lisa failid | Lisa dokument | Lisa manus | Lisa pilt | Lisa foto | Lisa CV | Lisa elulookirjeldus | Lisa kirja | Lisa motivatsioonikiri",
    "keep the posting: Lisa lemmikutesse",
    "go on with the application: Jätka avaldusega | Jätka taotlust | Jätka kandideerimist | Edasi vormi juurde | Jätka ankeediga | Edasi saatmisele | Edasi esitamisele",
  ],
});
