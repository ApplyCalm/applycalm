import { CZECH } from "../../../src/guard/languages/czech.ts";
import { testLanguage } from "./cases.ts";

testLanguage(CZECH, {
  personal: [
    "date of birth: Datum narození | Zadejte datum narození | Formát data narození | Den narození | Narozen | Narozena | Datum < Narození",
    "year or month of birth: Rok narození | Měsíc narození",
    "password: Heslo | Heslo znovu | Potvrzení hesla | Kontrolní otázka | Bezpečnostní otázka | Kód PIN | PIN kód",
    "code sent to the person: Ověřovací kód | Potvrzovací kód | Bezpečnostní kód | Jednorázový kód",
    "birth number: Rodné číslo | Zadání rodného čísla",
    "tax or social security number: DIČ | Daňové identifikační číslo | Číslo pojištěnce | Číslo sociálního zabezpečení",
    "bank account: Číslo účtu | Bankovní účet | Číslo bankovního účtu | Bankovní spojení | Název banky | Majitel účtu | Kód banky",
    "bank card: Kreditní karta | Číslo kreditní karty | Platební karta | Číslo platební karty | Debetní karta | Platnost debetní karty | Číslo karty | Držitel karty",
    "passport number: Číslo pasu | Čís. pasu | Číslo < Cestovní pas | Číslo < Pas",
    "ID card number: Číslo občanského průkazu | Číslo < Občanský průkaz | Číslo OP | Č. OP | Číslo průkazu totožnosti | Číslo < Průkaz totožnosti | Číslo dokladu totožnosti | Číslo < Doklad totožnosti",
    "driving licence number: Číslo řidičského průkazu | Číslo < Řidičský průkaz | Zadání čísla řidičského průkazu",
    "residence permit number: Číslo povolení k pobytu | Číslo cestovního dokladu | Číslo < Cestovní doklad",
    "forms with a case ending: Dnem narození | Dne narození | Dni narození | Hesel | Bankovnímu účtu",
    "document that proves who a person is: Číslo < Doklad prokazující totožnost | Číslo < Průkaz prokazující totožnost",
  ],
  ordinary: [
    "name: Jméno | Příjmení | Rodné příjmení",
    "contact: E-mailová adresa | Telefonní číslo | Číslo popisné | PSČ | Město",
    "place of birth and nationality: Místo narození | Státní příslušnost",
    "work: Očekávaná mzda | Datum nástupu | Výpovědní lhůta | Počet let praxe | Motivační dopis | Referenční číslo",
    "a licence held: Máte řidičský průkaz skupiny B? | Máte pracovní povolení?",
  ],
  steps: [
    "next: Další | Další krok | Dále | Přejít k dalšímu kroku | Pokračovat | Pokračujte | Přejít na další stránku | Následující",
    "save and go on: Uložit a pokračovat",
    "add: Přidat praxi | Přidejte vzdělání",
    "to a step or a page: Pokračovat na krok 2 | Další stránka | Další část",
    "add a part: Přidat jazyk | Přidat dovednost | Přidat zkušenost | Přidat nový jazyk | Přidat zaměstnání",
  ],
  sends: [
    "send or apply, in other words: Odpovědět na inzerát | Přihlásit se na pozici",
    "send the application: Odeslat | Odešlete žádost | Poslat životopis | Podat žádost | Ucházet se",
    "finish: Dokončit | Hotovo",
  ],
  uploads: [
    "send a file: Poslat soubor | Odeslat životopis | Odeslat dopis",
    "hand in a file: Podat životopis",
  ],
  persons: [
    "sign in or register: Přihlásit se | Pokračovat na přihlášení | Registrovat | Registrace | Přidat účet | Pokračovat bez účtu | Pokračovat přes LinkedIn | Pokračovat jako host",
    "confirm or agree: Potvrdit a pokračovat | Pokračovat, souhlasím | Souhlas a pokračovat | Přijmout a pokračovat",
    "pay: Zaplatit | Pokračovat k platbě | Koupit | Objednat | Přidat do košíku",
    "a file: Přidat soubor | Přidat dokument | Přidat přílohu | Přiložit | Přidat fotografii | Přidat foto | Přidat obrázek | Přidat životopis | Přidat CV",
    "keep the posting: Přidat k oblíbeným",
    "go on with the application: Pokračovat v žádosti | Pokračovat na přihlášku | Pokračovat na formulář | Pokračovat k odeslání | Pokračovat k podání",
  ],
});
