import type { LanguageWords } from "./shape.ts";

export const FINNISH: LanguageWords = {
  language: "Finnish",
  personal: [
    "passinumero*",
    "syntymäaika*, syntymäaja*, syntymäpäivä*, syntymävuo*, syntymäkuukau*, olet syntynyt, olette syntynyt, =syntynyt, =syntymä",
    "salasana*, tunnussana*, turvakysymy*, pin koodi*, tunnusluku*",
    "vahvistuskoodi*, varmennuskoodi*, kertakäyttökoodi*, kertakäyttöinen koodi, turvakoodi*",
    "henkilötunnu*, hetu, sosiaaliturvatunnu*, veronumero*",
    "tilinumero*, tilin numero, pankkitili*, pankin nimi, pankkiyhtey*, tilinhaltija*, tilinomistaja*",
    "luottokort*, pankkikort*, maksukort*, korttinumero*, kortin numero, kortinhaltija*",
  ],
  documents:
    "=passi, passin, henkilökort*, henkilöllisyystodistu*, ajokort*, oleskeluluva*, oleskelulupa*, matkustusasiakirja*",
  accounts: "tili, tilin, tilisi, kortti, kortin, korttisi",
  numbers: "numero*, nro",
  parts: "päivä, kuukausi, vuosi, päivämäärä, numero, nro, pp, kk, vvvv, voimassa",
  asking: "anna, syötä, kirjoita, sinun, oma, ole, hyvä",
  answering: "valitse, valitse vaihtoehto, vastauksesi, pakollinen, valinnainen",
  next: "seuraava, seuraavaan, seuraavalle, jatka, eteenpäin",
  add: "lisää",
  before: "tallenna, ja, siirry",
  sends: "lähetä, hae paikkaa, hae työpaikkaa, hae nyt, viimeistele, valmis, lopeta",
  refuses:
    "vahvista, kirjaudu*, rekisteröidy*, tili, hyväksy*, suostu*, maksa, maksu*, osta, tilaa, tiedosto*, asiakirja*, liite, liitteet, liitä, kuva, valokuva*, cv, ansioluettelo*, ilman, vieraana, suosikkeihin, ostoskoriin",
  and: "ja",
};
