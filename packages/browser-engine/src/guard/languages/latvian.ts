import type { LanguageWords } from "./shape.ts";

export const LATVIAN: LanguageWords = {
  language: "Latvian",
  personal: [
    "dzimšanas dat*, dzimšanas dien*, dzimšanas gad*, dzimšanas mēnes*, esat dzimis, esat dzimusi, =dzimis, =dzimusi",
    // "Parole" is also an English word, so alone it counts only as a whole name.
    "=parole, =paroles, paroli, parolei, jūsu parole, jauna parole, jaunā parole, parole atkārtoti, pin kod*, drošības jautājum*",
    "apstiprinājuma kod*, verifikācijas kod*, drošības kod*, vienreizēj* kod*",
    "personas kod*, nodokļu maksātāja numur*",
    "bankas kont*, konta numur*, norēķinu kont*, bankas nosaukum*, bankas rekvizīt*, konta īpašniek*, konta turētāj*",
    "kredītkart*, debetkart*, bankas kart*, maksājumu kart*, kartes numur*, kartes īpašniek*",
  ],
  documents:
    "=pase, pases, personas apliecīb*, vadītāja apliecīb*, autovadītāja apliecīb*, uzturēšanās atļauj*, ceļošanas dokument*, personu apliecinošs dokuments, personu apliecinoša dokumenta",
  accounts: "konts, konta, kontu, karte, kartes",
  numbers: "numur*, nr",
  asking: "lūdzu, ievadiet, ievadi, jūsu, savu, norādiet",
  next: "nākamais, nākamā, nākamo, nākamajā, nākamajai, turpināt, turpiniet, tālāk",
  add: "pievienot, pievienojiet",
  saves: "saglabāt, saglabājiet",
  before: "un, uz, doties, pāriet",
  parts: "solis, soli, lapa, lapu, sadaļa, sadaļu",
  things: "darba, pieredzi, izglītību, valodu, prasmi, darbu, jaunu, citu",
  sends:
    "nosūtīt, nosūtiet, sūtīt, iesniegt, iesniedziet, pieteikties, piesakies, piesakieties, pabeigt, pabeidziet, gatavs",
  refuses:
    "apstiprin*, ielogo*, pieslēg*, reģistrē*, kontu, piekrīt*, piekrist*, maksā*, pirkt*, pasūtī*, ar, bez, viesis, izlasei, grozam",
  files: "fail*, dokument*, pielikum*, attēl*, foto*, cv, vēstul*",
  gives: "nosūtīt, nosūtiet, sūtīt, iesniegt, iesniedziet",
  applications: "pieteikum*, formu, forma, veidlap*, anket*, nosūtīšan*, iesniegšan*",
  and: "un",
};
