import { HUNGARIAN } from "../../../src/guard/languages/hungarian.ts";
import { testLanguage } from "./cases.ts";

testLanguage(HUNGARIAN, {
  personal: [
    "date of birth: Születési dátum | Kérjük, adja meg a születési dátumát | Születési idő | Születési nap | Születésnap | Mikor született? | Mikor születtél? | Született | Dátum < Születés",
    "year or month of birth: Születési év | Születési hónap",
    "password: Jelszó | Jelszó újra | Jelszava | Biztonsági kérdés | PIN-kód",
    "code sent to the person: Ellenőrző kód | Megerősítő kód | Hitelesítő kód | Biztonsági kód | Egyszer használatos kód",
    "personal number: Személyi szám | Szem. ig. szám | Személyi azonosító | Személyazonosító",
    "tax or social security number: Adóazonosító jel | Adószám | TAJ-szám | TAJ szám | Tajszám | TAJ | Társadalombiztosítási azonosító jel",
    "bank account: Bankszámlaszám | Számlaszám | Bank neve | Számlatulajdonos neve | Számlavezető bank",
    "bank card: Bankkártya | Bankkártya száma | Bankkártyája | Hitelkártya | Kártyaszám | Kártyabirtokos neve",
    "passport number: Útlevélszám | Útlevél száma | Útlevél sz. | Szám < Útlevél | Adja meg útlevele számát < Útlevél",
    "ID card number: Személyi igazolvány száma | Személyazonosító igazolvány szám",
    "driving licence number: Jogosítvány száma | Vezetői engedély száma",
    "residence permit number: Tartózkodási engedély száma | Úti okmány száma",
    "forms with an ending: Születési idejét | Számlájának a száma | Kártyájának a száma",
    "document that proves who a person is: Szám < Személyazonosságot igazoló okmány | Szám < Személyazonosságot igazoló dokumentum | Szám < Személyazonosító okmány | Szám < Személyi okmány",
  ],
  ordinary: [
    "name: Keresztnév | Vezetéknév | Teljes név",
    "contact: E-mail cím | Telefonszám | Házszám | Irányítószám | Város",
    "place of birth and nationality: Születési hely | Állampolgárság",
    "work: Bérigény | Kezdés dátuma | Felmondási idő | Hány év tapasztalata van? | Motivációs levél | Hivatkozási szám",
    "a licence held: Van B kategóriás jogosítványa? | Van munkavállalási engedélye?",
  ],
  steps: [
    "next: Következő | Következő lépés | Tovább | Tovább a következő lépésre | Folytatás | Folytatom | Folytasd | A következő lépés | Az következő",
    "save and go on: Mentés és tovább",
    "add: Tapasztalat hozzáadása | Nyelv hozzáadás",
    "to a step or a page: Következő oldal | Tovább a következő oldalra | Következő szakasz",
    "add a part: Végzettség hozzáadása | Készség hozzáadása | Új nyelv hozzáadása | További munkahely hozzáadása",
  ],
  sends: [
    "send or apply, in other words: Megpályázom",
    "send the application: Küldés | Jelentkezés elküldése | Beküldés | Küldöm | Jelentkezem | Jelentkezés | Benyújtás",
    "finish: Befejezés | Befejez | Kész",
  ],
  uploads: [
    "send a file: Fájl küldése | CV elküldése | Levél küldése",
    "hand in a file: Önéletrajz beküldése | Önéletrajz benyújtása",
  ],
  persons: [
    "sign in or register: Bejelentkezés | Belépés | Regisztráció | Tovább a regisztrációhoz | Fiók hozzáadása | Tovább LinkedIn fiókkal | Tovább fiók nélkül | Tovább vendégként",
    "confirm or agree: Megerősítés | Tovább, elfogadom | Hozzájárulok, tovább | Egyetértek, tovább",
    "pay: Tovább a fizetéshez | Vásárlás | Megrendelés | Kosárhoz hozzáadás",
    "a file: Fájl hozzáadása | Dokumentum hozzáadása | Csatolás | Melléklet hozzáadása | Fénykép hozzáadása | Kép hozzáadása | Képek hozzáadása | Önéletrajz hozzáadása",
    "keep the posting: Kedvencekhez hozzáadás",
    "go on with the application: Tovább a jelentkezéshez | Pályázat folytatása, tovább | Tovább az űrlapra | Tovább a beküldéshez | Tovább a benyújtáshoz",
  ],
});
