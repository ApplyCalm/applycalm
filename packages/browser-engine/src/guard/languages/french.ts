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
    "passeport*, carte d'identité, carte nationale d'identité, pièce d'identité, document d'identité, permis de conduire, titre de séjour, carte de séjour, carte de résident, document de voyage, justificatif d'identité, pièce justificative d'identité, preuve d'identité, document attestant de l'identité, document justifiant de l'identité",
  accounts: "compte, carte",
  numbers: "numéro, nr, num",
  endings: ["s, x, e, es"],
  asking:
    "votre, vos, veuillez, saisir, saisissez, indiquer, entrez, le, la, les, l, de, du, d, des, ou",
  next: "suivant, étape suivante, page suivante, continuer, poursuivre, prochaine étape, suivante",
  add: "ajouter, ajoutez",
  saves: "enregistrer, sauvegarder",
  before: "et, passer, à, l, la",
  parts: "étape, page, section, au, sur, de, vers",
  things: "expérience, formation, langue, compétence, emploi, une, un, autre, nouvelle",
  sends:
    "envoyer, soumettre, postuler, postulez, candidater, déposer ma candidature, transmettre, terminer, finaliser, valider, envoie, envoyez, déposer la candidature, déposer votre candidature, je postule",
  refuses:
    "confirmer, se connecter, me connecter, connexion, connectant, s'inscrire, inscription, compte, accepter, accepte, autoriser, consentir, payer, paiement, acheter, commander, joindre, télécharger, avec, sans, en tant qu'invité, favoris, panier",
  files: "fichier*, document*, pièce jointe, pièces jointes, photo*, image*, cv, lettre*",
  gives: "envoyer, envoyez, soumettre, soumettez, transmettre",
  applications: "candidature*, formulaire*, envoi*, dossier*, soumission*",
  and: "et, puis",
};
