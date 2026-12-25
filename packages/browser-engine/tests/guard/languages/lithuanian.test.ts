import { LITHUANIAN } from "../../../src/guard/languages/lithuanian.ts";
import { testLanguage } from "./cases.ts";

testLanguage(LITHUANIAN, {
  personal: [
    "date of birth: Gimimo data | Gimimo diena | Kada gimėte? | Data < Gimimas",
    "year or month of birth: Gimimo metai | Gimimo mėnuo",
    "password: Slaptažodis | Pakartokite slaptažodį | PIN kodas | Saugos klausimas",
    "code sent to the person: Patvirtinimo kodas | Saugos kodas | Vienkartinis kodas",
    "personal identity, tax or insurance number: Asmens kodas | Jūsų asmens kodas | Mokesčių mokėtojo kodas | Socialinio draudimo numeris",
    "bank account: Banko sąskaita | Sąskaitos numeris | Atsiskaitomoji sąskaita | Banko pavadinimas | Banko rekvizitai | Sąskaitos savininkas",
    "bank card: Kredito kortelė | Debeto kortelė | Banko kortelė | Mokėjimo kortelė | Kortelės numeris | Kortelės savininkas",
    "passport number: Paso numeris | Numeris < Pasas | Paso Nr. | Nurodykite pasą ir jo numerį",
    "ID card or licence number: Tapatybės kortelės numeris | Vairuotojo pažymėjimo numeris",
    "residence permit number: Leidimo gyventi numeris | Kelionės dokumento numeris",
    "document that proves who a person is: Numeris < Asmens tapatybę patvirtinantis dokumentas | Numeris < Asmens tapatybę patvirtinančio dokumento | Numeris < Asmens dokumentas | Numeris < Asmens dokumento",
  ],
  ordinary: [
    "name: Vardas | Pavardė",
    "contact: El. pašto adresas | Telefono numeris | Mobilusis telefonas | Adresas | Pašto kodas | Miestas",
    "place of birth and nationality: Gimimo vieta | Pilietybė",
    "work: Pageidaujamas atlyginimas | Darbo pradžios data | Darbo patirtis metais | Motyvacija | Skelbimo numeris",
    "a licence held: Ar turite B kategorijos vairuotojo pažymėjimą? | Ar turite leidimą dirbti?",
  ],
  steps: [
    "next: Kitas | Kitas žingsnis | Toliau | Tęsti | Tęskite | Pirmyn",
    "save and go on: Išsaugoti ir tęsti | Išsaugokite ir tęskite | Įrašyti ir toliau",
    "add: Pridėti darbo patirtį | Pridėkite išsilavinimą",
    "to a step or a page: Eiti į kitą žingsnį | Pereiti į kitą puslapį | Kitas puslapis | Kita skiltis, toliau | Į kitą skiltį | Tęsti kitoje",
    "add a part: Pridėti kalbą | Pridėti naują įgūdį | Pridėti dar vieną darbą",
  ],
  sends: [
    "send the application: Siųsti | Siųskite | Išsiųsti | Išsiųskite | Pateikti | Pateikite | Kandidatuoti | Kandidatuokite",
    "finish: Baigti | Užbaigti | Atlikta",
  ],
  uploads: [
    "send a file: Siųsti failą | Siųskite CV | Išsiųsti laišką",
    "hand in a file: Pateikti CV | Pateikite CV",
  ],
  persons: [
    "sign in or register: Prisijungti | Registruotis | Pridėti paskyrą | Tęsti su LinkedIn | Tęsti be paskyros | Tęsti kaip svečias",
    "confirm or agree: Patvirtinti ir tęsti | Sutinku, tęsti | Sutikti ir tęsti",
    "pay: Mokėti | Apmokėti | Pirkti | Užsakyti | Pridėti į krepšelį",
    "a file: Pridėti failą | Pridėti dokumentą | Pridėti priedą | Pridėti nuotrauką | Pridėti paveikslėlį | Pridėti CV | Pridėti gyvenimo aprašymą | Pridėti laišką",
    "keep the posting: Pridėti į mėgstamus",
    "go on with the application: Tęsti paraišką | Tęsti prašymą | Tęsti kandidatūrą | Forma, toliau | Tęsti formą | Prie formos, toliau | Toliau prie formai | Tęsti anketą | Toliau į siuntimą | Toliau į pateikimą",
  ],
});
