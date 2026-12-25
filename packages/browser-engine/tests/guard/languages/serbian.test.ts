import { SERBIAN } from "../../../src/guard/languages/serbian.ts";
import { testLanguage } from "./cases.ts";

testLanguage(SERBIAN, {
  personal: [
    "date of birth: Датум рођења | Унесите датум рођења | Дан рођења | Када сте рођени? | Рођен | Рођена | Датум < Рођење | Datum rođenja | Dan rođenja | Kada ste rođeni? | Rođen | Datum < Rođenje",
    "year or month of birth: Година рођења | Месец рођења | Godina rođenja | Mesec rođenja",
    "password: Лозинка | Шифра | Безбедносно питање | Lozinka | Šifra | Bezbednosno pitanje",
    "code sent to the person: Код за потврду | Код за верификацију | Верификациони код | Безбедносни код | Једнократни код | Kod za potvrdu | Kod za verifikaciju | Verifikacioni kod | Bezbednosni kod | Jednokratni kod",
    "personal number: ЈМБГ | Матични број | JMBG | Matični broj",
    "tax number: Порески број | Poreski broj",
    "bank account: Банковни рачун | Број рачуна | Текући рачун | Назив банке | Име банке | Власник рачуна | Bankovni račun | Broj računa | Tekući račun | Naziv banke | Ime banke | Vlasnik računa",
    "bank card: Кредитна картица | Платна картица | Број картице | Власник картице | Kreditna kartica | Platna kartica | Broj kartice | Vlasnik kartice",
    "passport number: Број пасоша | Бр. пасоша | Број < Пасош | Broj pasoša | Br. pasoša",
    "ID card number: Број личне карте | Број < Лична карта | Broj lične karte | Broj < Lična karta",
    "driving licence number: Број возачке дозволе | Број < Возачка дозвола | Broj vozačke dozvole | Broj < Vozačka dozvola",
    "residence permit number: Број боравишне дозволе | Број < Боравишна дозвола | Broj boravišne dozvole | Broj < Boravišna dozvola | Број путне исправе | Broj putne isprave",
    "document that proves who a person is: Број < Документ којим се доказује идентитет | Broj < Lična isprava | Број < Лични документ | Број < Лична исправа | Број < Личне исправе | Број < Идентификациони документ | Број < Dokument kojim se dokazuje identitet | Број < Lični dokument | Број < Lične isprave | Број < Identifikacioni dokument",
  ],
  ordinary: [
    "name: Име | Презиме | Име и презиме | Ime | Prezime",
    "contact: Имејл адреса | Број телефона | Поштански број | Град | Broj telefona",
    "place of birth and nationality: Место рођења | Држављанство",
    "work: Очекивана плата | Датум почетка | Отказни рок | Године искуства | Мотивационо писмо | Šifra posla",
    "a licence held: Да ли имате возачку дозволу? | Da li imate radnu dozvolu?",
  ],
  steps: [
    "next: Даље | Следећи корак | Следећа | Иди на следећу страницу | Следеће | Настави | Наставите | Напред | Dalje | Sledeći korak | Sledeća | Idi na sledeću stranicu | Sledeće | Nastavi | Nastavite | Napred",
    "save and go on: Сачувај и настави | Сачувајте и наставите | Sačuvaj i nastavi | Sačuvajte i nastavite",
    "add: Додај искуство | Додајте образовање | Dodaj iskustvo | Dodajte obrazovanje",
    "to a step or a page: Настави на корак 2 од 3 | Следећа страна | Nastavi na korak 2 od 3 | Sledeća strana",
    "add a part: Додај језик | Додај вештину | Додај још | Додај посао | Dodaj jezik | Dodaj veštinu | Dodaj još | Dodaj posao",
  ],
  sends: [
    "send or apply, in other words: Konkuriši | Konkurišite",
    "send the application: Пошаљи | Пошаљите пријаву | Пријави се | Пријавите се | Поднеси пријаву | Pošalji | Pošaljite prijavu | Prijavi se | Prijavite se | Podnesi prijavu",
    "finish: Заврши | Готово | Završi | Gotovo",
  ],
  uploads: [
    "send a file: Пошаљи фајл | Пошаљите биографију | Пошаљи писмо | Pošalji fajl | Pošaljite CV | Pošalji pismo",
    "hand in a file: Поднеси биографију | Podnesi biografiju",
  ],
  persons: [
    "sign in or register: Пријава | Регистрација | Додај налог | Настави преко LinkedIn | Настави без пријаве | Настави као гост | Prijava | Registracija | Dodaj nalog | Nastavi preko LinkedIna | Nastavi bez prijave | Nastavi kao gost",
    "confirm or agree: Потврди и настави | Потврдите | Прихватам, настави | Прихвати и настави | Сагласан, настави | Potvrdi i nastavi | Potvrdite | Prihvatam, nastavi | Prihvati i nastavi | Saglasan, nastavi",
    "pay: Плати | Настави на плаћање | Купи | Наручи | Додај у корпу | Plati | Nastavi na plaćanje | Kupi | Naruči | Dodaj u korpu",
    "a file: Додај датотеку | Додај фајл | Додај документ | Додај прилог | Приложи | Додај фотографију | Додај слику | Додај биографију | Dodaj datoteku | Dodaj fajl | Dodaj dokument | Dodaj prilog | Priloži | Dodaj fotografiju | Dodaj sliku | Dodaj biografiju | Dodaj CV",
    "keep the posting: Додај у омиљене | Dodaj u omiljene",
    "go on with the application: Настави пријаву | Настави на образац | Настави на слање | Настави молбу | Nastavi prijavu | Nastavi na obrazac | Nastavi na slanje | Nastavi molbu",
  ],
});
