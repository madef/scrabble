// Contrat partagé entre le moteur (src/moteur) et l'interface (src/ui, src/vue3d).
import type { Regles } from './regles';

/** Une lettre posée sur la grille. joker = vrai si c'est un joker (valeur 0) à qui on a donné cette lettre. */
export interface Case {
  lettre: string; // 'A'..'Z'
  joker: boolean;
}

/** grille[ligne][colonne], null = case vide */
export type Grille = (Case | null)[][];

/** Une pose : une lettre du chevalet mise sur une case. lettre = lettre affichée ('A'..'Z'), joker = vient d'un '?' */
export interface Pose {
  ligne: number;
  colonne: number;
  lettre: string;
  joker: boolean;
}

export interface MotForme {
  mot: string;
  points: number;
  /** cases du mot, dans l'ordre */
  cases: Array<[number, number]>;
}

export type Coup =
  | { type: 'pose'; poses: Pose[]; mots: MotForme[]; points: number; primeTout: boolean }
  | { type: 'echange'; lettres: string[] }
  | { type: 'passe' };

export interface Joueur {
  nom: string;
  ordinateur: boolean;
  niveau?: number; // niveau de l'ordinateur (1 = le plus simple)
  chevalet: string[]; // lettres, '?' pour un joker
  score: number;
}

/** Un tour joué, avec tout ce qu'il faut pour rejouer la partie à l'identique (temps 2). */
export interface Tour {
  joueur: number;
  chevaletAvant: string[];
  coup: Coup;
  tirage: string[]; // lettres piochées après le coup
  scoreApres: number;
}

export interface Partie {
  id: string;
  debut: string; // ISO
  fin?: string;
  graine: number; // graine du tirage
  regles: Regles;
  joueurs: Joueur[];
  sac: string[]; // ordre de pioche restant (la fin du tableau est piochée en premier)
  grille: Grille;
  tour: number; // index du joueur dont c'est le tour
  historique: Tour[];
  passesConsecutives: number;
  terminee: boolean;
  /** partie à deux en ligne : quel joueur est celui de ce navigateur (donné par le serveur) */
  moi?: number;
  /** aides demandées (mode débutant) : au tour n, idée montrée ou seulement l'indice lu */
  aides?: Array<{ tour: number; genre: string; montree: boolean }>;
  /** ajustements de fin de partie (lettres restantes), par joueur */
  ajustementsFin?: number[];
}

/** Résultat de la vérification d'une pose. */
export type Verification =
  | { ok: true; coup: Extract<Coup, { type: 'pose' }> }
  | { ok: false; erreur: string; motsInconnus?: string[] };
