import { LATVIAN } from "../../../src/guard/languages/latvian.ts";
import { testLanguage } from "./cases.ts";

testLanguage(LATVIAN, {
  personal: [
    "date of birth: Dzimšanas datums | Dzimšanas diena | Kad esat dzimis? | Kad esat dzimusi? | Dzimis | Dzimusi",
    "year or month of birth: Dzimšanas gads | Dzimšanas mēnesis",
    "password: Parole | Paroles | Ievadiet paroli | Parolei | Parolē | Jūsu parole | Jauna parole | Jaunā parole | Parole atkārtoti | PIN kods | Drošības jautājums",
    "code sent to the person: Apstiprinājuma kods | Verifikācijas kods | Drošības kods | Vienreizējais kods",
    "personal identity or tax number: Personas kods | Nodokļu maksātāja numurs",
    "bank account: Bankas konts | Konta numurs | Norēķinu konts | Bankas nosaukums | Bankas rekvizīti | Konta īpašnieks | Konta turētājs",
    "bank card: Kredītkarte | Debetkarte | Bankas karte | Maksājumu karte | Kartes numurs | Kartes īpašnieks",
    "passport number: Pases numurs | Numurs < Pase | Pases nr.",
    "ID card or licence number: Personas apliecības numurs | Vadītāja apliecības numurs | Autovadītāja apliecības numurs",
    "residence permit number: Uzturēšanās atļaujas numurs | Ceļošanas dokumenta numurs",
    "document that proves who a person is: Numurs < Personu apliecinošs dokuments | Numurs < Personu apliecinoša dokumenta",
  ],
  ordinary: [
    "name: Vārds | Uzvārds",
    "contact: E-pasta adrese | Tālruņa numurs | Mobilais tālrunis | Adrese | Pasta indekss | Pilsēta",
    "place of birth and nationality: Dzimšanas vieta | Pilsonība",
    "work: Vēlamā alga | Darba sākšanas datums | Darba pieredze gados | Motivācija | Vakances numurs",
    "a licence held: Vai jums ir B kategorijas vadītāja apliecība? | Vai jums ir darba atļauja?",
  ],
  steps: [
    "next: Nākamais | Nākamais solis | Nākamā lapa | Turpināt | Turpiniet | Tālāk",
    "save and go on: Saglabāt un turpināt | Saglabājiet un turpiniet",
    "add: Pievienot darba pieredzi | Pievienojiet izglītību",
    "to a step or a page: Uz nākamo soli | Doties uz nākamo lapu | Pāriet uz nākamo sadaļu | Nākamā sadaļa | Turpināt nākamajā lapa | Uz nākamajai",
    "add a part: Pievienot valodu | Pievienot jaunu prasmi | Pievienot citu darbu",
  ],
  sends: [
    "send the application: Nosūtīt | Nosūtiet | Sūtīt | Iesniegt | Iesniedziet | Pieteikties | Piesakies | Piesakieties",
    "finish: Pabeigt | Pabeidziet | Gatavs",
  ],
  uploads: [
    "send a file: Nosūtīt failu | Nosūtiet CV | Sūtīt vēstuli",
    "hand in a file: Iesniegt CV | Iesniedziet CV",
  ],
  persons: [
    "sign in or register: Ielogoties | Pieslēgties | Reģistrēties | Pievienot kontu | Turpināt ar LinkedIn | Turpināt bez konta | Turpināt kā viesis",
    "confirm or agree: Apstiprināt un turpināt | Piekrītu, turpināt | Piekrist un turpināt",
    "pay: Maksāt | Pirkt | Pasūtīt | Pievienot grozam",
    "a file: Pievienot failu | Pievienot dokumentu | Pievienot pielikumu | Pievienot attēlu | Pievienot foto | Pievienot CV | Pievienot vēstuli",
    "keep the posting: Pievienot izlasei",
    "go on with the application: Turpināt pieteikumu | Turpināt formu | Forma, tālāk | Turpināt veidlapu | Turpināt anketu | Tālāk uz nosūtīšanu | Tālāk uz iesniegšanu",
  ],
});
