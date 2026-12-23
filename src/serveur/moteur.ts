// Ce dont le serveur a besoin du moteur (parties à deux) : regroupé en un seul fichier par `npm run serveur`.
export { nouvellePartie, jouerCoup, verifierPose, echangePossible } from '../moteur/partie';
export { Dictionnaire } from '../moteur/dico';
export { Lexique } from '../moteur/lexique';
export { reglesParDefaut } from '../moteur/regles';
export { graineAleatoire } from '../moteur/hasard';
