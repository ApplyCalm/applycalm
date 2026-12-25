import { POLISH } from "../../../src/guard/languages/polish.ts";
import { testLanguage } from "./cases.ts";

testLanguage(POLISH, {
  personal: [
    "date of birth: Data urodzenia | Twoja data urodzenia (dd.mm.rrrr) | Format daty urodzenia | Podaj datę urodzenia | Dzień urodzenia | Urodzony | Urodzona | Data < Urodzenie | Data < Urodzenia",
    "year or month of birth: Rok urodzenia | Miesiąc urodzenia",
    "password: Hasło | Powtórz hasło | Potwierdzenie hasła | Kod PIN | Pytanie pomocnicze | Pytanie zabezpieczające",
    "code sent to the person: Kod weryfikacyjny | Kod potwierdzający | Kod bezpieczeństwa | Kod jednorazowy",
    "personal number: PESEL | Numer PESEL | Nr PESEL | Pesel",
    "tax or social security number: NIP | Numer NIP | Numer identyfikacji podatkowej | Numer ubezpieczenia społecznego",
    "bank account: Konto bankowe | Numer konta bankowego | Rachunek bankowy | Numer rachunku bankowego | Numer rachunku | Numer konta | Nr konta | Nazwa banku | Dane bankowe | Właściciel konta | Posiadacz rachunku",
    "bank card: Karta kredytowa | Numer karty kredytowej | Karta płatnicza | Data ważności karty płatniczej | Karta debetowa | Kod karty debetowej | Numer karty | Posiadacz karty",
    "passport number: Numer paszportu | Nr paszportu | Seria i numer paszportu | Numer < Paszport",
    "ID card number: Seria i numer dowodu osobistego | Nr dowodu | Numer < Dowód osobisty | Numer dokumentu tożsamości | Numer < Dokument tożsamości",
    "driving licence number: Numer prawa jazdy | Numer < Prawo jazdy",
    "residence permit number: Numer karty pobytu | Numer < Karta pobytu | Numer dokumentu podróży | Numer < Dokument podróży",
    "forms with a case ending: Dacie urodzenia | Dniem urodzenia | Dnia urodzenia | Dniu urodzenia | Koncie bankowym | Rachunku bankowym | Karcie kredytowej | Karcie płatniczej | Karcie debetowej",
    "document that proves who a person is: Numer < Dokument potwierdzający tożsamość | Numer < Dokumentu potwierdzającego tożsamość | Numer < Dokument stwierdzający tożsamość",
  ],
  ordinary: [
    "name: Imię | Nazwisko | Imię i nazwisko | Nazwisko rodowe",
    "contact: Adres e-mail | Numer telefonu | Nr domu | Kod pocztowy | Miasto",
    "place of birth and nationality: Miejsce urodzenia | Obywatelstwo | Narodowość",
    "work: Oczekiwania finansowe | Data rozpoczęcia | Okres wypowiedzenia | Lata doświadczenia | List motywacyjny | Numer referencyjny | Ile dni urlopu?",
    "a licence held: Czy posiadasz prawo jazdy kat. B? | Czy posiadasz pozwolenie na pracę?",
  ],
  steps: [
    "next: Dalej | Następny | Następna strona | Kontynuuj | Przejdź dalej | Przejdź do następnego kroku | Przejdź do następnej strony",
    "save and go on: Zapisz i kontynuuj",
    "add: Dodaj doświadczenie",
    "to a step or a page: Następny krok | Następna sekcja",
    "add a part: Dodaj wykształcenie | Dodaj nowy język | Dodaj umiejętność | Dodaj kolejne stanowisko | Dodaj nowe doświadczenie",
  ],
  sends: [
    "send or apply, in other words: Aplikuję",
    "send the application: Wyślij | Wyślij aplikację | Aplikuj | Aplikuj teraz | Złóż aplikację | Prześlij zgłoszenie",
    "finish: Zakończ | Gotowe",
  ],
  uploads: ["send a file: Wyślij plik | Prześlij CV | Wyślij list", "hand in a file: Złóż CV"],
  persons: [
    "sign in or register: Zaloguj się | Przejdź do logowania | Zarejestruj się | Rejestracja | Dodaj konto | Kontynuuj z LinkedIn | Kontynuuj bez konta | Kontynuuj jako gość",
    "confirm or agree: Potwierdź i kontynuuj | Potwierdzam, dalej | Akceptuję i kontynuuj | Zgadzam się, dalej",
    "pay: Zapłać | Przejdź do płatności | Kup | Zamów | Dodaj do koszyka",
    "a file: Dodaj plik | Dodaj pliki | Dodaj dokument | Dodaj załącznik | Załącz | Dodaj zdjęcie | Dodaj zdjęcia | Dodaj CV | Dodaj życiorys",
    "keep the posting: Dodaj do ulubionych",
    "go on with the application: Dalej do wysłania | Kontynuuj aplikację | Kontynuuj zgłoszenie | Przejdź dalej do formularza | Dalej do wysyłki | Kontynuuj podanie",
  ],
});
