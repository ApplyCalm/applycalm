import type { LanguageWords } from "./shape.ts";

export const ESTONIAN: LanguageWords = {
  language: "Estonian",
  personal: [
    "sünniaeg*, sünniaja*, sünnikuupäev*, sünnipäev*, sünniaasta*, sünnikuu*, olete sündinud, oled sündinud, =sündinud",
    "parool*, salasõna*, turvaküsimus*, pin kood*",
    "kinnituskood*, turvakood*, ühekordne kood, ühekordse koodi*",
    "isikukood*, maksukohustuslase number*, passi numb*, id kaardi numb*, isikutunnistuse numb*, juhiloa numb*, elamisloa numb*, reisidokumendi numb*",
    "pangakonto*, kontonumb*, arvelduskonto*, panga nimi, pangaandme*, konto omanik*",
    "krediitkaar*, deebetkaar*, pangakaar*, kaardi numb*, kaardinumb*, kaardi omanik*",
  ],
  documents:
    "=pass, passi, id kaar*, isikutunnistus*, juhiluba*, juhiloa*, elamisluba*, elamisloa*, reisidokumen*, isikut tõendav dokument, isikut tõendava dokumendi",
  accounts: "konto, kontode, kaart, kaardi",
  numbers: "numbri, numbrid, nr",
  endings: ["l, le, lt, s, st, ga, ks, d, t, i, u, e, a, te, de"],
  asking: "palun, sisesta, sisestage, teie, sinu, oma, kirjuta, kirjutage",
  next: "järgmine, järgmisele, järgmisesse, jätka, jätkake, edasi",
  add: "lisa",
  saves: "salvesta, salvestage",
  before: "ja, mine",
  parts: "samm, sammule, leht, lehele, jaotis, jaotisesse",
  things: "töökogemus, kogemus, haridus, keel, oskus, töökoht, uus, teine",
  sends: "saada, saatke, esita, esitage, kandideeri, kandideerige, lõpeta, valmis",
  refuses:
    "kinnita*, logi, registreeri*, konto*, nõustu*, maksa*, maksma*, osta*, telli*, manus*, ilma, külalisena, lemmikutesse, ostukorvi",
  files:
    "fail, faili, failid, dokumen*, pilt, foto*, cv, elulookirjeldus*, kiri, kirja, motivatsioonikiri*",
  gives: "saada, saatke, esita, esitage",
  applications: "avaldus*, taotlus*, kandideerimi*, vorm*, ankee*, saatmi*, esitami*",
  and: "ja",
};
