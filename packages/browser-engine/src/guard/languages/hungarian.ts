import type { LanguageWords } from "./shape.ts";

export const HUNGARIAN: LanguageWords = {
  language: "Hungarian",
  personal: [
    "születési dátum*, születési idő*, születési év*, születési hónap*, születési nap*, mikor született, mikor születtél, =született, =születés, születésnap*",
    "jelszó*, jelszav*, biztonsági kérdés*, pin kód*",
    "ellenőrző kód*, megerősítő kód*, hitelesítő kód*, biztonsági kód*, egyszer használatos kód*",
    "személyi szám*, szem ig szám, személyi azonosító*, személyazonosító*, adóazonosító*, adószám*, taj szám*, tajszám*, társadalombiztosítási*",
    "bankszámla*, számlaszám*, bank neve, számlatulajdonos*, számlavezető bank*",
    "bankkártya*, bankkárty*, hitelkárty*, kártyaszám*, kártyabirtokos*",
  ],
  capitals: "TAJ",
  documents:
    "útlevél*, személyi igazolvány*, személyazonosító igazolvány*, jogosítvány*, vezetői engedély*, tartózkodási engedély*, úti okmány*",
  accounts: "számla, számlája, kártya, kártyája",
  numbers: "szám, száma, számát, sz",
  parts: "nap, hónap, év, dátum, szám, éééé, hh, nn, lejárat",
  asking: "kérjük, adja, meg, add, az, a, ön, írja, be",
  answering: "válasszon, válassz, válaszd ki, válasz, az ön válasza, kötelező, opcionális",
  next: "következő, tovább, folytatás, folytatom, folytasd",
  addLast: "hozzáadása, hozzáadás",
  before: "mentés, és, a, az",
  sends:
    "küldés, elküld*, beküld*, küldöm, jelentkezem, jelentkezés, benyújt*, befejezés, befejez, kész",
  refuses:
    "megerősít*, bejelentkez*, belépés, regisztrá*, fiók*, elfogad*, hozzájárul*, egyetért*, fizet*, vásárl*, megrendel*, fájl*, dokumentum*, csatol*, melléklet*, fénykép*, kép, képek, önéletrajz*, nélkül, vendégként, kedvenc*, kosár*",
  and: "és",
};
