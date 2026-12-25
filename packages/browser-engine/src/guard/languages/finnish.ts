import type { LanguageWords } from "./shape.ts";

export const FINNISH: LanguageWords = {
  language: "Finnish",
  personal: [
    "passinumero*, passi numero*",
    "syntymäaika*, syntymäaja*, syntymäpäivä*, syntymävuo*, syntymäkuukau*, olet syntynyt, olette syntynyt, =syntynyt, =syntymä",
    "salasana*, tunnussana*, turvakysymy*, pin koodi*, tunnusluku*",
    "vahvistuskoodi*, varmennuskoodi*, kertakäyttökoodi*, kertakäyttöinen koodi, turvakoodi*",
    "henkilötunnu*, hetu, sosiaaliturvatunnu*, veronumero*",
    "tilinumero*, tilin numero, pankkitili*, pankin nimi, pankki nimi, pankkiyhtey*, tilinhaltija*, tilinomistaja*",
    "luottokort*, pankkikort*, maksukort*, korttinumero*, kortin numero, kortinhaltija*",
  ],
  documents:
    "=passi, passin, henkilökort*, henkilöllisyystodistu*, ajokort*, oleskeluluva*, oleskelulupa*, matkustusasiakirja*, henkilöllisyyden todistava asiakirja, henkilöllisyyden osoittava asiakirja, henkilöasiakirja*",
  accounts: "tili, tilin, tilisi, kortti, kortin, korttisi",
  numbers: "numero*, nro",
  endings: [
    "n, a, ta, tta, ssa, sta, lla, lta, lle, na, ksi, an, in, on, un, en, tien, t, i, ien, ia",
    "ni, si, nne, mme, nsa",
  ],
  asking: "anna, syötä, kirjoita, sinun, oma, ole, hyvä",
  next: "seuraava, seuraavaan, seuraavalle, jatka, eteenpäin",
  add: "lisää",
  saves: "tallenna",
  before: "ja, siirry",
  parts: "vaihe, vaiheeseen, sivu, sivulle, osio, osioon",
  things: "työkokemus, kokemus, koulutus, kieli, taito, työpaikka, uusi, toinen",
  sends: "lähetä, hae paikkaa, hae työpaikkaa, hae nyt, viimeistele, valmis, lopeta, jätä hakemus",
  refuses:
    "vahvista, kirjaudu*, rekisteröidy*, tili, hyväksy*, suostu*, maksa, maksu*, osta, tilaa, liitä, ilman, vieraana, suosikkeihin, ostoskoriin",
  files: "tiedosto*, asiakirja*, liite, liitteet, kuva, valokuva*, cv, ansioluettelo*, kirje",
  gives: "lähetä",
  applications: "hakemu*, lomak*, lähetykse*, lähettämi*",
  and: "ja",
};
