import { SLOVAK } from "../../../src/guard/languages/slovak.ts";
import { testLanguage } from "./cases.ts";

testLanguage(SLOVAK, {
  personal: [
    "date of birth: Dátum narodenia | Zadajte dátum narodenia | Deň narodenia | Narodený | Narodená | Dátum < Narodenie",
    "year or month of birth: Rok narodenia | Mesiac narodenia",
    "password: Heslo | Potvrdenie hesla | Bezpečnostná otázka | Kontrolná otázka | PIN kód",
    "code sent to the person: Overovací kód | Potvrdzovací kód | Bezpečnostný kód | Jednorazový kód",
    "birth number: Rodné číslo | Zadanie rodného čísla",
    "tax or social security number: DIČ | Daňové identifikačné číslo | Číslo poistenca | Číslo sociálneho zabezpečenia",
    "bank account: Číslo účtu | Bankový účet | Číslo bankového účtu | Bankové spojenie | Názov banky | Majiteľ účtu | Kód banky",
    "bank card: Kreditná karta | Číslo kreditnej karty | Platobná karta | Číslo platobnej karty | Debetná karta | Číslo karty | Držiteľ karty",
    "passport number: Číslo pasu | Čís. pasu | Číslo < Cestovný pas | Číslo < Pas",
    "ID card number: Číslo občianskeho preukazu | Č. občianskeho preukazu | Číslo < Občiansky preukaz | Číslo dokladu totožnosti | Číslo < Doklad totožnosti",
    "driving licence number: Číslo vodičského preukazu | Číslo < Vodičský preukaz | Zadanie čísla vodičského preukazu",
    "residence permit number: Číslo povolenia na pobyt | Číslo < Povolenie na pobyt | Číslo cestovného dokladu | Číslo < Cestovný doklad",
  ],
  ordinary: [
    "name: Meno | Priezvisko | Rodné priezvisko",
    "contact: E-mailová adresa | Telefónne číslo | Súpisné číslo | PSČ | Mesto",
    "place of birth and nationality: Miesto narodenia | Štátna príslušnosť",
    "work: Očakávaná mzda | Dátum nástupu | Výpovedná lehota | Počet rokov praxe | Motivačný list | Referenčné číslo",
    "a licence held: Máte vodičský preukaz skupiny B? | Máte pracovné povolenie?",
  ],
  steps: [
    "next: Ďalší | Ďalší krok | Ďalej | Ďalšia strana | Prejsť k ďalšiemu kroku | Pokračovať | Pokračujte | Nasledujúci krok | Prejsť na nasledujúca strana",
    "save and go on: Uložiť a pokračovať",
    "add: Pridať prax | Pridajte vzdelanie",
  ],
  sends: [
    "send or apply, in other words: Reagovať na ponuku | Prihlásiť sa na pozíciu",
    "send the application: Odoslať | Odošlite žiadosť | Poslať | Podať žiadosť | Uchádzať sa",
    "finish: Dokončiť | Hotovo",
  ],
  persons: [
    "sign in or register: Prihlásiť sa | Pokračovať na prihlásenie | Registrovať | Registrácia | Pridať účet | Pokračovať bez účtu | Pokračovať cez LinkedIn | Pokračovať ako hosť",
    "confirm or agree: Potvrdiť a pokračovať | Pokračovať, súhlasím | Súhlas a pokračovať | Prijať a pokračovať",
    "pay: Zaplatiť | Pokračovať k platbe | Kúpiť | Objednať | Pridať do košíka",
    "a file: Pridať súbor | Pridať dokument | Pridať prílohu | Priložiť | Pridať fotografiu | Pridať foto | Pridať obrázok | Pridať životopis | Pridať CV",
    "keep the posting: Pridať k obľúbeným",
  ],
});
