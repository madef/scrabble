// Tout reste dans le navigateur (localStorage) : profil, partie en cours, parties finies, réglages.
import type { Partie } from '../moteur/types';
import { reglesParDefaut, type Regles } from '../moteur/regles';

const CLE = {
  profil: 'lettre.profil',
  enCours: 'lettre.partie-en-cours',
  parties: 'lettre.parties',
  regles: 'lettre.regles',
};
const MAX_PARTIES = 200;

export interface Profil {
  nom: string;
  creeLe: string;
  niveau: number; // dernier niveau choisi pour l'ordinateur
}

function lire<T>(cle: string): T | null {
  try {
    const v = localStorage.getItem(cle);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}
function ecrire(cle: string, v: unknown) {
  try {
    localStorage.setItem(cle, JSON.stringify(v));
  } catch (e) {
    console.warn('Stockage plein ?', e);
  }
}

export const stockage = {
  profil: () => lire<Profil>(CLE.profil),
  enregistrerProfil: (p: Profil) => ecrire(CLE.profil, p),
  oublierProfil() {
    for (const c of Object.values(CLE)) localStorage.removeItem(c);
  },

  partieEnCours: () => lire<Partie>(CLE.enCours),
  enregistrerPartieEnCours: (p: Partie | null) => (p ? ecrire(CLE.enCours, p) : localStorage.removeItem(CLE.enCours)),

  /** parties terminées, la plus récente d'abord ; chaque partie garde tout son historique */
  parties: () => lire<Partie[]>(CLE.parties) ?? [],
  archiver(p: Partie) {
    const l = stockage.parties().filter((x) => x.id !== p.id);
    l.unshift(p);
    ecrire(CLE.parties, l.slice(0, MAX_PARTIES));
  },

  regles: (): Regles => lire<Regles>(CLE.regles) ?? reglesParDefaut(),
  enregistrerRegles: (r: Regles | null) => (r ? ecrire(CLE.regles, r) : localStorage.removeItem(CLE.regles)),
};
