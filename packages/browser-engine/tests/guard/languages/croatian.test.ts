import { CROATIAN } from "../../../src/guard/languages/croatian.ts";
import { testLanguage } from "./cases.ts";

testLanguage(CROATIAN, {
  personal: [
    "date of birth: Datum rođenja | Unesite datum rođenja (dd.mm.gggg) | Dan rođenja | Kada ste rođeni? | Kada si rođen? | Rođen | Rođena | Datum < Rođenje",
    "year or month of birth: Godina rođenja | Mjesec rođenja",
    "password: Lozinka | Ponovite lozinku | Zaporka | Sigurnosno pitanje | PIN kod",
    "code sent to the person: Kod za provjeru | Kod za potvrdu | Verifikacijski kod | Sigurnosni kod | Jednokratni kod",
    "personal number: OIB | Vaš OIB | Osobni identifikacijski broj | JMBG | Matični broj građana",
    "tax number: Porezni broj",
    "bank account: Bankovni račun | Broj bankovnog računa | Broj računa | Tekući račun | Broj tekućeg računa | Naziv banke | Ime banke | Vlasnik računa",
    "bank card: Kreditna kartica | Broj kreditne kartice | Debitna kartica | Datum isteka debitne kartice | Bankovna kartica | Broj kartice | Vlasnik kartice",
    "passport number: Broj putovnice | Br. putovnice | Broj < Putovnica",
    "ID card number: Broj osobne iskaznice | Broj < Osobna iskaznica",
    "driving licence number: Broj vozačke dozvole | Broj < Vozačka dozvola",
    "residence permit number: Broj dozvole boravka | Broj < Dozvola boravka | Broj boravišne dozvole | Broj < Boravišna dozvola | Broj putne isprave | Broj < Putna isprava",
    "document that proves who a person is: Broj < Isprava kojom se dokazuje identitet | Broj < Dokument kojim se dokazuje identitet | Broj < Osobna isprava | Broj < Osobne isprave | Broj < Identifikacijska isprava | Broj < Identifikacijske isprave | Broj < Identifikacijski dokument",
  ],
  ordinary: [
    "name: Ime | Prezime | Ime i prezime",
    "contact: E-mail adresa | Broj telefona | Kućni broj | Poštanski broj | Grad",
    "place of birth and nationality: Mjesto rođenja | Državljanstvo",
    "work: Očekivana plaća | Datum početka | Otkazni rok | Godine iskustva | Motivacijsko pismo | Referentni broj",
    "a licence held: Imate li vozačku dozvolu B kategorije? | Imate li radnu dozvolu?",
  ],
  steps: [
    "next: Dalje | Sljedeći korak | Sljedeća | Idi na sljedeću stranicu | Sljedeće | Nastavi | Nastavite | Naprijed",
    "save and go on: Spremi i nastavi | Spremite i nastavite",
    "add: Dodaj iskustvo | Dodajte obrazovanje",
    "to a step or a page: Nastavi na korak 2 od 3 | Sljedeća stranica | Sljedeći odjeljak",
    "add a part: Dodaj jezik | Dodaj vještinu | Dodaj još | Dodaj novi posao",
  ],
  sends: [
    "send or apply, in other words: Predaj prijavu | Predaj životopis | Predaj molbu",
    "send the application: Pošalji | Pošaljite prijavu | Prijavi se | Prijavite se | Podnesi prijavu | Podnesite",
    "finish: Dovrši | Završi | Gotovo",
  ],
  uploads: [
    "send a file: Pošalji datoteku | Pošaljite životopis | Pošalji pismo",
    "hand in a file: Podnesi životopis | Podnesite životopis",
  ],
  persons: [
    "sign in or register: Prijava | Registracija | Registriraj se | Dodaj račun | Nastavi putem LinkedIna | Nastavi bez prijave | Nastavi kao gost",
    "confirm or agree: Potvrdi i nastavi | Potvrdite | Slažem se, nastavi | Prihvaćam, nastavi | Prihvati i nastavi | Suglasan, nastavi",
    "pay: Plati | Nastavi na plaćanje | Kupi | Naruči | Dodaj u košaricu",
    "a file: Dodaj datoteku | Dodaj dokument | Dodaj prilog | Priloži | Dodaj fotografiju | Dodaj foto | Dodaj sliku | Dodaj životopis | Dodaj CV",
    "keep the posting: Dodaj u favorite",
    "go on with the application: Nastavi prijavu | Nastavi na obrazac | Nastavi na slanje | Dalje, predaja | Nastavi molbu",
  ],
});
