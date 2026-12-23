// Joueur ordinateur : un niveau = une stratégie qui choisit un coup parmi les coups légaux.
// Pour ajouter un niveau (simulation, fin de partie…), écrire une Strategie et l'enregistrer dans NIVEAUX.
import type { Dictionnaire } from './dico';
import { genererCoups, type CoupGenere } from './generateur';
import { entier, type Hasard } from './hasard';
import { detaillerPose, echangePossible, evaluerPose, JOKER } from './partie';
import type { Coup, Partie } from './types';

/** Ce qu'une stratégie reçoit : la partie, le dictionnaire, les coups légaux du joueur au trait, le hasard. */
export interface Contexte {
  partie: Partie;
  dico: Dictionnaire;
  chevalet: string[];
  /** coups légaux, triés par points décroissants */
  coups: CoupGenere[];
  hasard: Hasard;
}

export interface Strategie {
  nom: string;
  choisir(ctx: Contexte): Coup;
}

const VOYELLES = new Set(['A', 'E', 'I', 'O', 'U', 'Y']);

function coupPose(ctx: Contexte, c: CoupGenere): Coup {
  return detaillerPose(ctx.partie.grille, ctx.partie.regles, c.poses);
}

/** Pas de coup intéressant : échange de tout le chevalet si possible, sinon passe. */
function echangeOuPasse(ctx: Contexte, lettres = ctx.chevalet): Coup {
  if (echangePossible(ctx.partie) && lettres.length > 0) return { type: 'echange', lettres: [...lettres] };
  return { type: 'passe' };
}

/** Lettres restant sur le chevalet après un coup. */
export function reliquat(chevalet: string[], c: CoupGenere): string[] {
  const reste = [...chevalet];
  for (const p of c.poses) {
    const i = reste.indexOf(p.joker ? JOKER : p.lettre);
    if (i >= 0) reste.splice(i, 1);
  }
  return reste;
}

/**
 * Valeur (en points estimés) d'un reliquat : équilibre voyelles/consonnes, doublons, joker et S gardés,
 * Q sans U pénalisé. Volontairement simple ; sert de base aux niveaux futurs.
 */
export function evaluerReliquat(reste: string[]): number {
  let score = 0;
  let voyelles = 0;
  let consonnes = 0;
  const compte = new Map<string, number>();
  for (const l of reste) {
    compte.set(l, (compte.get(l) ?? 0) + 1);
    if (l === JOKER) score += 8;
    else if (l === 'S') score += 2.5;
    else if (VOYELLES.has(l)) voyelles++;
    else consonnes++;
  }
  const lettres = voyelles + consonnes;
  if (lettres > 0) {
    const ideal = lettres * 0.45;
    score -= 2 * Math.abs(voyelles - ideal);
    if (voyelles === 0 && lettres >= 3) score -= 3;
    if (consonnes === 0 && lettres >= 3) score -= 3;
  }
  for (const [l, k] of compte) {
    if (l === JOKER) continue;
    if (k > 1) score -= (k - 1) * (VOYELLES.has(l) ? 2.5 : 2);
    if (l === 'S' && k > 1) score -= (k - 1) * 2.5; // le bonus d'un 2e S ne compte pas
  }
  if (compte.has('Q') && !compte.has('U')) score -= 4;
  for (const l of ['K', 'W', 'X', 'Z', 'J', 'Y']) if (compte.has(l)) score -= 1.5;
  return score;
}

/** Meilleur sous-ensemble du chevalet à échanger (le reste gardé ayant le meilleur reliquat). */
export function lettresAEchanger(chevalet: string[]): string[] {
  const n = chevalet.length;
  let meilleur: string[] = [...chevalet];
  let meilleurScore = -Infinity;
  for (let masque = 0; masque < 1 << n; masque++) {
    const garde: string[] = [];
    const rendu: string[] = [];
    for (let i = 0; i < n; i++) (masque & (1 << i) ? garde : rendu).push(chevalet[i]);
    if (rendu.length === 0) continue;
    const s = evaluerReliquat(garde) + rendu.length * 0.3; // à égalité, renouveler davantage
    if (s > meilleurScore) {
      meilleurScore = s;
      meilleur = rendu;
    }
  }
  return meilleur;
}

const debutant: Strategie = {
  nom: 'débutant',
  choisir(ctx) {
    const { coups, hasard } = ctx;
    if (coups.length === 0) return echangeOuPasse(ctx);
    // un joueur qui débute : des mots très courants (filtre du worker), courts, posés avec 2 ou 3 lettres,
    // et rarement le meilleur coup : on pioche dans la moitié basse des coups
    const n = coups.length;
    let tranche = coups.slice(Math.floor(n * 0.5), Math.max(Math.floor(n * 0.9), Math.floor(n * 0.5) + 1));
    const simples = tranche.filter((c) => c.poses.length <= 3 && c.points <= 20);
    if (simples.length > 0) tranche = simples;
    return coupPose(ctx, tranche[entier(hasard, tranche.length)]);
  },
};

const moyen: Strategie = {
  nom: 'moyen',
  choisir(ctx) {
    const { coups, hasard } = ctx;
    if (coups.length === 0) return echangeOuPasse(ctx);
    // un bon coup, mais pas toujours le meilleur : entre le 3e coup et le premier cinquième
    const debut = Math.min(2, coups.length - 1);
    const fin = Math.max(debut + 1, Math.floor(coups.length * 0.2));
    const tranche = coups.slice(debut, Math.min(fin, debut + 25));
    return coupPose(ctx, tranche[entier(hasard, tranche.length)]);
  },
};

const fort: Strategie = {
  nom: 'fort',
  choisir(ctx) {
    const { coups, partie, chevalet } = ctx;
    if (coups.length === 0) return echangeOuPasse(ctx, lettresAEchanger(chevalet));
    const sacVide = partie.sac.length === 0;
    let meilleur = coups[0];
    let meilleureNote = -Infinity;
    for (const c of coups) {
      // le reliquat ne compte plus quand il n'y a plus rien à piocher
      const note = c.points + (sacVide ? 0 : evaluerReliquat(reliquat(chevalet, c)));
      if (note > meilleureNote) {
        meilleureNote = note;
        meilleur = c;
      }
    }
    if (coups[0].points <= 8 && echangePossible(partie)) {
      return { type: 'echange', lettres: lettresAEchanger(chevalet) };
    }
    return coupPose(ctx, meilleur);
  },
};

/** Niveaux disponibles (1 = le plus simple). */
export const NIVEAUX: Record<number, Strategie> = { 1: debutant, 2: moyen, 3: fort };

/** Stratégie d'un niveau ; un niveau inconnu prend le plus proche en dessous (ou le plus simple). */
export function strategiePour(niveau: number): Strategie {
  const cles = Object.keys(NIVEAUX).map(Number).sort((a, b) => a - b);
  const k = cles.filter((c) => c <= niveau).pop() ?? cles[0];
  return NIVEAUX[k];
}

/** Filtre de mots : faux = l'ordinateur n'a pas le droit de former ce mot (retiré par les joueurs, trop rare…). */
export type FiltreMots = (mot: string) => boolean;

/** Coups légaux du joueur au trait, triés par points décroissants ; filtre : tous les mots formés doivent passer. */
export function coupsLegaux(partie: Partie, dico: Dictionnaire, filtre?: FiltreMots): CoupGenere[] {
  const chevalet = partie.joueurs[partie.tour].chevalet;
  let coups = genererCoups(partie.grille, chevalet, partie.regles, dico);
  if (filtre) {
    coups = coups.filter((c) => evaluerPose(partie.grille, partie.regles, c.poses, true).mots.every((m) => filtre(m.mot)));
  }
  coups.sort((a, b) => b.points - a.points || a.poses.length - b.poses.length);
  return coups;
}

/** Coup choisi par l'ordinateur pour le joueur au trait. */
export function choisirCoup(partie: Partie, dico: Dictionnaire, niveau: number, hasard: Hasard, filtre?: FiltreMots): Coup {
  if (partie.terminee) throw new Error('la partie est terminée');
  const strategie = strategiePour(niveau);
  const chevalet = partie.joueurs[partie.tour].chevalet;
  return strategie.choisir({ partie, dico, chevalet, coups: coupsLegaux(partie, dico, filtre), hasard });
}

/** Les n meilleurs coups (par points) du joueur au trait, détaillés (mots, points) : pour « tu aurais pu jouer… ». */
export function meilleursCoups(partie: Partie, dico: Dictionnaire, n: number, filtre?: FiltreMots): Extract<Coup, { type: 'pose' }>[] {
  if (partie.terminee) return [];
  return coupsLegaux(partie, dico, filtre)
    .slice(0, Math.max(0, n))
    .map((c) => detaillerPose(partie.grille, partie.regles, c.poses));
}
