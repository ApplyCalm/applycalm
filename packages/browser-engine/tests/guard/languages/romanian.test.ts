import { ROMANIAN } from "../../../src/guard/languages/romanian.ts";
import { testLanguage } from "./cases.ts";

testLanguage(ROMANIAN, {
  personal: [
    "date of birth: Data nașterii | Data naşterii (zz/ll/aaaa) | Data de naștere | Ziua nașterii | Născut la | Născută la | Când te-ai născut? | Când v-ați născut? | Data < Nașterii | Data < Naștere",
    "year or month of birth: Anul nașterii | Luna nașterii",
    "password: Parola | Parolă | Parola ta | Introduceți parola | Parola nouă | Parola veche | Parola contului | Confirmă parola | Confirmați parola | Repetă parola | Repetați parola | Codul PIN | Întrebare de securitate",
    "code sent to the person: Cod de verificare | Codul de verificare | Cod de confirmare | Cod de securitate | Codul de securitate",
    "personal numeric code: CNP | C.N.P. | Cod numeric personal | Codul numeric personal",
    "tax or social security number: Cod de identificare fiscală | Cod fiscal | CIF | NIF | Număr de asigurări sociale",
    "bank account: Cont bancar | Contul bancar | Numărul contului | Număr de cont | Numele băncii | Date bancare | Titularul contului | Titular de cont | Banca",
    "bank card: Card de credit | Cardul de credit | Card de debit | Card bancar | Cardul bancar | Numărul cardului | Număr card | Titularul cardului",
    "passport number: Număr pașaport | Numărul pașaportului | Nr. pașaport | Număr < Pașaport",
    "ID card number: Seria și numărul cărții de identitate | Seria carte de identitate | Număr < Cartea de identitate | Număr act de identitate | Numărul actului de identitate | Nr. buletin | CI",
    "driving licence number: Număr permis de conducere | Număr < Permisul de conducere | Numărul permisului de conducere",
    "residence permit number: Număr permis de ședere | Numărul permisului de ședere",
    "document that proves who a person is: Număr < Document de identitate | Număr < Documentul de identitate | Număr < Documentului de identitate | Număr < Dovada identității",
  ],
  ordinary: [
    "name: Prenume | Nume | Nume de familie",
    "contact: Adresă de e-mail | Număr de telefon | Adresa | Cod poștal | Oraș",
    "place of birth and nationality: Locul nașterii | Cetățenie | Naționalitate",
    "work: Salariul dorit | Data începerii | Perioada de preaviz | Ani de experiență | Scrisoare de intenție | Număr de referință",
    "a licence held: Aveți permis de conducere? | Aveți permis de muncă?",
  ],
  steps: [
    "next: Următorul | Următoarea | Următorul pas | Pasul următor | Pagina următoare | Înainte | Continuă | Continuați | Mai departe | Mergi la pasul următor",
    "save and go on: Salvează și continuă | Salvați și continuați",
    "add: Adaugă experiență | Adăugați studii",
    "to a step or a page: Continuă la pasul 2 din 3 | Mergi la secțiunea următoare",
    "add a part: Adaugă educație | Adaugă o limbă | Adaugă altă competență | Adaugă experiență nouă",
  ],
  sends: [
    "send or apply, in other words: Aplicați",
    "send the application: Trimite | Trimiteți | Aplică | Aplică acum | Aplică la acest job | Depune candidatura",
    "finish: Finalizează | Finalizați | Încheie | Gata",
  ],
  uploads: [
    "send a file: Trimite fișier | Trimiteți CV | Trimite scrisoarea",
    "hand in a file: Depune CV",
  ],
  persons: [
    "sign in or register: Autentificare | Conectare | Conectează-te | Înregistrare | Înregistrează-te | Adaugă cont | Adaugă contul | Continuă cu LinkedIn | Continuă fără înregistrare | Continuă ca invitat",
    "confirm or agree: Confirmă și continuă | Confirmați | Continuă, accept | Continuă, accepta | Continuă, sunt de acord",
    "pay: Continuă la plată | Plătește | Cumpără | Comandă | Adaugă în coș",
    "a file: Adaugă fișier | Adaugă document | Adaugă atașament | Atașează | Adaugă poză | Adaugă poze | Adaugă foto | Adaugă imagine | Adaugă imagini | Adaugă CV",
    "keep the posting: Adaugă la favorite",
    "go on with the application: Continuă candidatura | Continuă aplicația | Continuă la formular | Continuă cererea | Continuă la trimitere",
  ],
});
