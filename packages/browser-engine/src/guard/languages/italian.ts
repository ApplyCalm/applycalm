import type { LanguageWords } from "./shape.ts";

export const ITALIAN: LanguageWords = {
  language: "Italian",
  personal: [
    "data di nascita, giorno di nascita, mese di nascita, anno di nascita, nato il, nata il, nato a il, sei nato, sei nata, =nascita",
    "numero patente, numero della patente",
    "parola d'ordine, parola chiave segreta, chiave di accesso, domanda di sicurezza, codice segreto",
    "codice di verifica, codice di conferma, codice di sicurezza, codice di accesso, codice monouso, codice usa e getta",
    "codice fiscale, cod fiscale, cod fisc, codicefiscale, partita iva, tessera sanitaria, previdenza sociale",
    "conto corrente, conto bancario, numero di conto, numero conto, coordinate bancarie, dati bancari, intestatario*, nome della banca, codice abi, codice cab, =banca",
    "carta di credito, carta di debito, carta prepagata, bancomat, numero di carta, numero della carta, titolare della carta",
  ],
  capitals: "CIN, SPID, CF",
  documents:
    "passaporto*, carta d'identità, carta di identità, documento d'identità, documento di identità, =patente, patente di guida, permesso di soggiorno, carta di soggiorno, documento di viaggio, documento di riconoscimento, documento attestante l'identità, prova d'identità",
  accounts: "conto, carta",
  numbers: "numero, num, nro, nr",
  endings: ["i, e, a, o, he, hi"],
  drops: "aeio",
  asking:
    "il, tuo, la, tua, suo, sua, del, della, di, inserisci, inserire, inserisca, indicare, indica, per, favore",
  next: "avanti, prossimo, prossima pagina, successivo, pagina successiva, passaggio successivo, continua, continuare, prosegui, procedi, successiva",
  add: "aggiungi, aggiungere",
  saves: "salva, salvare",
  before: "e, vai, al, alla",
  parts: "passaggio, pagina, sezione, a, di",
  things: "esperienza, formazione, lingua, competenza, lavoro, un, una, altra, nuova",
  sends:
    "invia, inviare, invio candidatura, candidati, candidarsi, presenta, concludi, termina, completa, fine, invio la mia candidatura, mi candido",
  refuses:
    "conferma, confermare, accedi, accesso, registrati, registrazione, iscriviti, account, accetto, accetta, acconsento, autorizzo, paga, pagamento, acquista, ordina, allega, con, senza, come ospite, preferiti, carrello",
  files:
    "file, documento, documenti, allegato, allegati, foto*, immagine, immagini, cv, curriculum*, lettera*",
  gives: "invia, inviare, presenta, presentare",
  applications: "candidatura*, domanda*, modulo*, invio*, conclusione",
  and: "e",
};
