import type { LanguageWords } from "./shape.ts";

export const DANISH: LanguageWords = {
  language: "Danish",
  personal: [
    "pas nr",
    "fødselsdato*, fødselsdag*, fødselsår*, fødselsmåned*, er du født, =født, =fødsel",
    "adgangskode*, kodeord*, sikkerhedsspørgsmål*, pinkode*",
    "engangskode*, bekræftelseskode*, verifikationskode*, sikkerhedskode*",
    "cpr nummer, cprnummer, cpr nr, cprnr, =cpr, personnummer*, skattenummer*",
    "kontonummer*, konto nr, registreringsnummer*, reg nr, bankkonto*, bankens navn, navn på bank, bankoplysninger*, kontooplysninger*, kontohaver*, kontoindehaver*, nemkonto*",
    "kreditkort*, betalingskort*, dankort*, bankkort*, kortnummer*, kortholder*",
  ],
  documents:
    "=pas, passet, id kort*, identitetskort*, legitimation*, kørekort*, opholdstilladelse*, opholdskort*, rejsedokument*",
  accounts: "konto, kontoen, kortet",
  numbers: "nummer*, nr",
  parts: "dag, måned, år, dato, nummer, nr, dd, åååå, udløbsdato, gyldig til",
  asking: "dit, din, dine, angiv, indtast, skriv, venligst, på, for",
  answering: "vælg, vælg en mulighed, dit svar, obligatorisk, påkrævet, valgfrit",
  next: "næste, fortsæt, videre, gå videre, gå til næste",
  add: "tilføj",
  before: "gem, og, til",
  sends: "=send, send ansøgning*, indsend, ansøg, søg stillingen, søg nu, fuldfør, afslut, færdig",
  refuses:
    "bekræft*, log ind, log på, registrer*, tilmeld*, konto, accepter*, godkend*, samtykk*, betal*, køb*, bestil*, fil, filer, dokument*, bilag*, vedhæft*, foto*, billede*, cv, med, uden, som gæst, favoritter, kurv*",
  and: "og",
};
