import type { LanguageWords } from "./shape.ts";

export const SWEDISH: LanguageWords = {
  language: "Swedish",
  personal: [
    "pass nr",
    "födelsedatum*, födelsedag*, födelseår*, födelsemånad*, är du född, =född, =födelse",
    "lösenord*, =lösen, säkerhetsfråga*, pinkod*",
    "engångskod*, engångslösenord*, verifieringskod*, bekräftelsekod*, säkerhetskod*",
    "personnummer*, samordningsnummer*, person nr, personnr, skattenummer*, skatteregistreringsnummer*",
    "kontonummer*, konto nr, bankkonto*, clearingnummer*, bankuppgifter*, kontouppgifter*, bankens namn, namn på bank, kontohavare*, kontoinnehavare*, bankgiro*",
    "kreditkort*, betalkort*, bankkort*, kortnummer*, kortinnehavare*",
    "passnummer*",
  ],
  documents:
    "=pass, passet, id kort*, identitetskort*, legitimation*, körkort*, uppehållstillstånd*, uppehållskort*, resedokument*",
  accounts: "konto, kontot, kontots, kortet",
  numbers: "nummer*, numret, nr",
  parts: "dag, månad, år, datum, nummer, nr, dd, åååå, utgångsdatum, giltigt till",
  asking: "ditt, din, dina, ange, fyll, i, skriv, vänligen, på, för",
  answering: "välj, välj ett alternativ, ditt svar, obligatoriskt, obligatorisk, valfritt",
  next: "nästa, fortsätt, vidare, gå vidare, gå till nästa",
  add: "lägg till",
  before: "spara, och, till",
  sends: "skicka, skicka in, ansök, sök jobbet, sök tjänsten, slutför, avsluta, klar",
  refuses:
    "bekräfta*, logga in, registrera*, konto, godkänn*, acceptera*, samtyck*, betala*, betalning*, köp*, beställ*, fil, filer, dokument*, bilaga*, bilagor, foto*, bild*, cv, meritförteckning, med, utan, som gäst, favoriter, varukorg*",
  and: "och",
};
