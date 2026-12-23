import type { LanguageWords } from "./shape.ts";

export const FRENCH: LanguageWords = {
  language: "French",
  personal: [
    "date de naissance, jour de naissance, mois de naissance, année de naissance, né le, née le, né e le, êtes vous né, êtes vous née, =naissance",
    "mot de passe, mots de passe, code secret, code confidentiel, code d'accès, question de sécurité, question secrète",
    "code de vérification, code de confirmation, code de sécurité, code à usage unique",
    "sécurité sociale, sécu, numéro ss, numéro d'inscription au répertoire, assurance sociale, numéro avs, numéro national, registre national",
    "numéro fiscal, identifiant fiscal, identification fiscale",
    "=rib, relevé d'identité bancaire, compte bancaire, numéro de compte, coordonnées bancaires, titulaire du compte, nom de la banque, code banque, code guichet, =banque",
    "carte bancaire, carte de crédit, carte de débit, carte bleue, numéro de carte, numéro de la carte, titulaire de la carte, cryptogramme*",
  ],
  capitals: "NIR, NAS, RIB, CNI, NISS",
  documents:
    "passeport*, carte d'identité, carte nationale d'identité, pièce d'identité, document d'identité, permis de conduire, titre de séjour, carte de séjour, carte de résident, document de voyage",
  accounts: "compte, carte",
  numbers: "numéro, nr, num",
  parts: "jour, mois, année, date, numéro, nr, jj, mm, aaaa, date d'expiration",
  asking:
    "votre, vos, veuillez, saisir, saisissez, indiquer, entrez, le, la, les, l, de, du, d, des, ou",
  answering:
    "sélectionner, sélectionnez, choisir, choisissez, votre réponse, obligatoire, facultatif",
  next: "suivant, étape suivante, page suivante, continuer, poursuivre, prochaine étape",
  add: "ajouter, ajoutez",
  before: "enregistrer, sauvegarder, et, passer, à, l, la",
  sends:
    "envoyer, soumettre, postuler, postulez, candidater, déposer ma candidature, transmettre, terminer, finaliser, valider",
  refuses:
    "confirmer, se connecter, me connecter, connexion, connectant, s'inscrire, inscription, compte, accepter, accepte, autoriser, consentir, payer, paiement, acheter, commander, fichier*, document*, pièce jointe, pièces jointes, photo*, image*, cv, joindre, télécharger, avec, sans, en tant qu'invité, favoris, panier",
  and: "et, puis",
};
