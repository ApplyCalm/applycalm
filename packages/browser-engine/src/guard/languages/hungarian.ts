import type { LanguageWords } from "./shape.ts";

export const HUNGARIAN: LanguageWords = {
  language: "Hungarian",
  personal: [
    "születési dátum*, születési idő*, születési idej*, születési év*, születési hónap*, születési nap*, mikor született, mikor születtél, =született, =születés, születésnap*",
    "jelszó*, jelszav*, biztonsági kérdés*, pin kód*",
    "ellenőrző kód*, megerősítő kód*, hitelesítő kód*, biztonsági kód*, egyszer használatos kód*",
    "személyi szám*, szem ig szám, személyi azonosító*, személyazonosító*, adóazonosító*, adószám*, taj szám*, tajszám*, társadalombiztosítási*",
    "bankszámla*, számlaszám*, számla a szám*, kártya a szám*, bank neve, számlatulajdonos*, számlavezető bank*",
    "bankkártya*, bankkárty*, hitelkárty*, kártyaszám*, kártyabirtokos*",
  ],
  capitals: "TAJ",
  documents:
    "útlevél*, személyi igazolvány*, személyazonosító igazolvány*, jogosítvány*, vezetői engedély*, tartózkodási engedély*, úti okmány*, személyazonosságot igazoló okmány*, személyazonosságot igazoló dokumentum*, személyazonosító okmány*, személyi okmány*",
  accounts: "számla, számlája, kártya, kártyája",
  numbers: "szám, száma, számát, sz",
  endings: [
    "a, e, ja, je, m, d, am, em, om, od, ed, ad, nk, unk, uk, juk, tok, tek, jan, jen, ak, ek, ok, k, i, ai, ei, jai, jei",
    "t, at, et, ot, nak, nek, ban, ben, ba, be, bol, rol, ra, re, hoz, hez, val, vel, nal, nel, n, on, en, ert",
    "a",
  ],
  drops: "ae",
  asking: "kérjük, adja, meg, add, az, a, ön, írja, be",
  next: "következő, tovább, folytatás, folytatom, folytasd",
  addLast: "hozzáadása, hozzáadás",
  saves: "mentés",
  before: "és, a, az",
  parts: "lépés, lépésre, oldal, oldalra, szakasz",
  things: "tapasztalat, végzettség, nyelv, készség, munkahely, új, további",
  sends:
    "elküld*, beküld*, küldöm, jelentkezem, jelentkezés, benyújt*, befejezés, befejez, kész, megpályázom, küldés*",
  refuses:
    "megerősít*, bejelentkez*, belépés, regisztrá*, fiók*, elfogad*, hozzájárul*, egyetért*, fizet*, vásárl*, megrendel*, csatol*, nélkül, vendégként, kedvenc*, kosár*",
  files: "fájl*, dokumentum*, melléklet*, fénykép*, kép, képek, önéletrajz*, cv, levél",
  gives: "küldés*, elküld*, beküld*, benyújt*",
  applications: "jelentkezés*, pályázat*, űrlap*, beküldés*, benyújtás*",
  and: "és",
};
