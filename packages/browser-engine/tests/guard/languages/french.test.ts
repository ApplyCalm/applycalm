import { FRENCH } from "../../../src/guard/languages/french.ts";
import { testLanguage } from "./cases.ts";

testLanguage(FRENCH, {
  personal: [
    "date of birth: Date de naissance | Votre date de naissance (jj/mm/aaaa) | DATE DE NAISSANCE | Jour de naissance | Né(e) le | Né le | Née le | Quand êtes-vous né ? | Quand êtes-vous née ? | Date < Naissance",
    "year or month of birth: Année de naissance | Mois de naissance",
    "password: Mot de passe | Confirmez votre mot de passe | Mots de passe | Code secret | Code confidentiel | Code d'accès | Question de sécurité | Question secrète",
    "code sent to the person: Code de vérification | Code de confirmation | Code de sécurité | Code à usage unique",
    "social security number: Numéro de sécurité sociale | N° de sécurité sociale | N° Sécu | Numéro SS | N° SS | Numéro d'inscription au répertoire | NIR | Numéro d'assurance sociale | NAS | Numéro AVS | Numéro national | Numéro de registre national | NISS",
    "tax number: Numéro fiscal | Identifiant fiscal | Numéro d'identification fiscale",
    "bank account: RIB | Votre RIB | Rib | Relevé d’identité bancaire | Compte bancaire | Numéro de compte | Coordonnées bancaires | Titulaire du compte | Nom de la banque | Code banque | Code guichet | Banque",
    "bank card: Carte bancaire | Carte de crédit | Carte de débit | Carte bleue | Numéro de carte | Numéro de la carte | Titulaire de la carte | Cryptogramme",
    "passport number: Numéro de passeport | N° de passeport | Passeport nº | Numéro du passeport | Numéro < Passeport | Num. passeport",
    "ID card number: Numéro de votre carte d'identité | N° de carte nationale d’identité | Numéro de pièce d'identité | Numéro du document d'identité | CNI",
    "driving licence number: Numéro de permis de conduire | N° < Permis de conduire",
    "residence permit number: Numéro de titre de séjour | N° de la carte de séjour | N° de carte de résident | Numéro du document de voyage",
    "document that proves who a person is: Numéro < Justificatif d'identité | Numéro < Pièce justificative d'identité | Numéro < Preuve d'identité | Numéro < Document attestant de l'identité | Numéro < Document justifiant de l'identité",
  ],
  ordinary: [
    "a number in a group that holds the word for not: Numéro < Si vous n'avez pas de poste précis",
    "name: Prénom | Nom | Nom de famille | Nom de naissance",
    "contact: Adresse e-mail | Numéro de téléphone | N° de rue | Code postal | Ville",
    "place of birth and nationality: Lieu de naissance | Nationalité",
    "work: Prétentions salariales | Date de disponibilité | Préavis | Nombre d'années d'expérience | Lettre de motivation | Numéro de référence | Matricule",
    "a licence held: Avez-vous le permis de conduire ? | Avez-vous le permis B ? | N'indiquez pas de numéro de téléphone",
  ],
  steps: [
    "next: Suivant | Étape suivante | Page suivante | Continuer | Poursuivre | Prochaine étape | Passer à l'étape suivante | À la prochaine étape",
    "save and go on: Enregistrer et continuer | Sauvegarder et continuer",
    "add: Ajouter une expérience | Ajoutez une formation",
    "to a step or a page: Continuer vers la section suivante | Continuer à la page 2 sur 3 | Passer au suivant | Continuer vers l'étape 2 de 3",
    "add a part: Ajouter une autre langue | Ajouter une compétence | Ajouter un emploi | Ajouter une nouvelle expérience",
  ],
  sends: [
    "send or apply, in other words: J'envoie ma candidature | Envoyez votre candidature | Déposer la candidature | Déposer votre candidature | Je postule",
    "send the application: Envoyer | Envoyer ma candidature | Soumettre | Postuler | Postulez maintenant | Candidater | Déposer ma candidature | Transmettre",
    "finish: Terminer | Finaliser ma candidature | Valider",
  ],
  uploads: [
    "send a file: Envoyer un fichier | Envoyez votre CV | Envoyer une lettre",
    "hand in a file: Soumettre un CV | Soumettez votre CV | Transmettre votre CV",
  ],
  persons: [
    "sign in or register: Se connecter | Me connecter | Connexion | Continuer en vous connectant | S'inscrire | Continuer l'inscription | Ajouter un compte | Continuer avec LinkedIn | Continuer sans compte | Continuer en tant qu'invité",
    "confirm or agree: Confirmer et continuer | Accepter et continuer | Continuer, j'accepte | Autoriser et continuer | Consentir et continuer",
    "pay: Continuer vers le paiement | Payer | Acheter | Commander | Ajouter au panier",
    "a file: Ajouter un fichier | Ajouter des documents | Ajouter une pièce jointe | Ajouter des pièces jointes | Ajouter une photo | Ajouter une image | Ajouter un CV | Joindre | Télécharger",
    "keep the posting: Ajouter aux favoris",
    "go on with the application: Continuer vers l'envoi | Continuer ma candidature | Continuer vers le formulaire | Poursuivre mon dossier | Continuer vers la soumission",
  ],
});
