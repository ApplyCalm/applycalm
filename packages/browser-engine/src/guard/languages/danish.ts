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
    "=pas, passet, id kort*, identitetskort*, legitimation*, kørekort*, opholdstilladelse*, opholdskort*, rejsedokument*, identitetsbevis*, identitetsdokument*, id bevis*",
  accounts: "konto, kontoen, kortet",
  numbers: "nummer*, nr",
  endings: ["en, et, er, erne, n, t, e", "s"],
  asking: "dit, din, dine, angiv, indtast, skriv, venligst, på, for",
  next: "næste, fortsæt, videre, gå videre, gå til næste",
  add: "tilføj",
  saves: "gem",
  before: "og, til",
  parts: "trin, side, afsnit, af",
  things: "erhvervserfaring, erfaring, uddannelse, sprog, kompetence, job, en, et, ny, nyt",
  sends:
    "=send, send ansøgning*, indsend, ansøg, søg stillingen, søg nu, fuldfør, afslut, færdig, søg jobbet",
  refuses:
    "bekræft*, log ind, log på, registrer*, tilmeld*, konto, accepter*, godkend*, samtykk*, betal*, køb*, bestil*, vedhæft*, med, uden, som gæst, favoritter, kurv*",
  files: "fil, filer, dokument*, bilag*, foto*, billede*, cv, brev",
  gives: "send, indsend",
  applications: "ansøgning*, formular*, afsendelse*, indsendelse*",
  and: "og",
};
