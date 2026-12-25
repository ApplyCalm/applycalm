import { ITALIAN } from "../../../src/guard/languages/italian.ts";
import { testLanguage } from "./cases.ts";

testLanguage(ITALIAN, {
  personal: [
    "date of birth: Data di nascita | Inserisci la tua data di nascita (gg/mm/aaaa) | Giorno di nascita | Nato il | Nata il | Nato/a il | Quando sei nato? | Quando sei nata? | Data < Nascita",
    "year or month of birth: Anno di nascita | Mese di nascita",
    "password: Parola d'ordine | Parola chiave segreta | Chiave di accesso | Domanda di sicurezza | Codice segreto",
    "code sent to the person: Codice di verifica | Codice di conferma | Codice di sicurezza | Codice di accesso | Codice monouso | Codice usa e getta",
    "tax number: Codice fiscale | CODICE FISCALE | Cod. fiscale | Cod. fisc. | CodiceFiscale | CF | C.F. | Partita IVA",
    "health or social security number: Tessera sanitaria | Numero di previdenza sociale | SPID",
    "bank account: Conto corrente | Conto bancario | Numero di conto | Numero conto | Coordinate bancarie | Dati bancari | Intestatario del conto | Nome della banca | Codice ABI | Codice CAB | CIN | Banca",
    "bank card: Carta di credito | Carta di debito | Carta prepagata | Bancomat | Numero di carta | Numero della carta | Titolare della carta",
    "passport number: Numero di passaporto | Nro. passaporto | N. passaporto nº | Num. passaporto | Numero < Passaporto",
    "ID card number: Numero della carta d'identità | Numero carta di identità | Numero del documento d’identità | Numero documento di identità",
    "driving licence number: Numero patente | Numero < Patente | Numero della patente di guida",
    "residence permit number: Numero del permesso di soggiorno | Numero carta di soggiorno | Numero documento di viaggio",
    "document that proves who a person is: Numero < Documento di riconoscimento | Numero < Documento attestante l'identità | Numero < Prova d'identità",
  ],
  ordinary: [
    "keyword and steps: Parola chiave | Parole chiave | Numero di passi",
    "name: Nome | Cognome | Nome e cognome",
    "contact: Indirizzo e-mail | Numero di telefono | Cellulare | Indirizzo | CAP | Città",
    "place of birth and nationality: Luogo di nascita | Cittadinanza | Nazionalità",
    "work: Retribuzione desiderata | Data di inizio | Periodo di preavviso | Anni di esperienza | Lettera di presentazione | Numero di riferimento | Parole chiave",
    "a licence held: Hai la patente B? | Possiedi un permesso di lavoro?",
  ],
  steps: [
    "next: Avanti | Prossimo | Prossima pagina | Successivo | Pagina successiva | Passaggio successivo | Continua | Continuare | Prosegui | Procedi | Vai al passaggio successivo | Vai alla pagina successiva",
    "save and go on: Salva e continua | Salvare e continuare",
    "add: Aggiungi esperienza | Aggiungere formazione",
    "to a step or a page: Continua a pagina 2 di 3 | Sezione successiva",
    "add a part: Aggiungi un lavoro | Aggiungi un'altra lingua | Aggiungi una competenza | Aggiungi nuova esperienza",
  ],
  sends: [
    "send or apply, in other words: Invio la mia candidatura | Mi candido",
    "send the application: Invia | Invia candidatura | Inviare | Invio candidatura | Candidati ora | Candidarsi | Presenta domanda",
    "finish: Concludi | Termina | Completa | Fine candidatura",
  ],
  uploads: [
    "send a file: Invia file | Inviare il CV | Invia lettera",
    "hand in a file: Presenta il CV | Presentare il CV",
  ],
  persons: [
    "sign in or register: Accedi e continua | Accesso | Registrati | Registrazione | Iscriviti | Aggiungi account | Continua con LinkedIn | Continua senza account | Continua come ospite",
    "confirm or agree: Conferma e continua | Confermare | Continua, accetto | Accetta e continua | Continua, acconsento | Continua, autorizzo",
    "pay: Paga | Prosegui al pagamento | Acquista | Ordina | Aggiungi al carrello",
    "a file: Aggiungi file | Aggiungi documento | Aggiungi documenti | Aggiungi allegato | Aggiungi allegati | Allega | Aggiungi foto | Aggiungi immagine | Aggiungi immagini | Aggiungi CV | Aggiungi curriculum",
    "keep the posting: Aggiungi ai preferiti",
    "go on with the application: Procedi all'invio | Continua la candidatura | Continua la domanda | Procedi al modulo | Procedi alla conclusione",
  ],
});
