import type { LanguageWords } from "./shape.ts";

export const SWEDISH: LanguageWords = {
  language: "Swedish",
  personal: [
    "pass nr",
    "födelsedatum*, födelsedag*, födelseår*, födelsemånad*, är du född, =född, =födelse",
    "lösenord*, =lösen, säkerhetsfråga*, pinkod*",
    "engångskod*, engångslösenord*, verifieringskod*, bekräftelsekod*, säkerhetskod*",
    "personnummer*, personnumret*, samordningsnummer*, person nr, personnr, skattenummer*, skatteregistreringsnummer*",
    "kontonummer*, kontonumret*, konto nr, bankkonto*, clearingnummer*, bankuppgifter*, kontouppgifter*, bankens namn, namn på bank, kontohavare*, kontoinnehavare*, bankgiro*",
    "kreditkort*, betalkort*, bankkort*, kortnummer*, kortnumret*, kortinnehavare*",
    "passnummer*",
  ],
  documents:
    "=pass, passet, id kort*, identitetskort*, legitimation*, körkort*, uppehållstillstånd*, uppehållskort*, resedokument*, identitetshandling*, identitetsdokument*, id handling*",
  accounts: "konto, kontot, kontots, kortet",
  numbers: "nummer*, numret, nr",
  endings: ["en, et, er, erna, n, t, na, or, orna, ar, arna", "s"],
  asking: "ditt, din, dina, ange, fyll, i, skriv, vänligen, på, för",
  next: "nästa, fortsätt, vidare, gå vidare, gå till nästa",
  add: "lägg till",
  saves: "spara",
  before: "och, till",
  parts: "steg, sida, avsnitt, av",
  things: "arbetslivserfarenhet, erfarenhet, utbildning, språk, kompetens, jobb, en, ny, nytt",
  sends: "skicka, skicka in, ansök, sök jobbet, sök tjänsten, slutför, avsluta, klar, sänd",
  refuses:
    "bekräfta*, logga in, registrera*, konto, godkänn*, acceptera*, samtyck*, betala*, betalning*, köp*, beställ*, med, utan, som gäst, favoriter, varukorg*",
  files: "fil, filer, dokument*, bilaga*, bilagor, foto*, bild*, cv, meritförteckning, brev",
  gives: "skicka, sänd, skicka in",
  applications: "ansökan*, ansökning*, formulär*, inskick*, inlämning*, sändning*",
  and: "och",
};
