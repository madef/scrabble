// Aide du mode débutant : quelques idées variées (pas seulement la meilleure), chacune avec de quoi faire un indice
// en mots avant de montrer le coup.
import type { Dictionnaire } from './dico';
import { coupsLegaux, type FiltreMots } from './ordinateur';
import { detaillerPose, JOKER } from './partie';
import type { Bonus } from './regles';
import type { Coup, Partie } from './types';

export type GenreIdee = 'facile' | 'bonus' | 'beau' | 'garde';

export interface Idee {
  genre: GenreIdee;
  coup: Extract<Coup, { type: 'pose' }>;
  /** mot principal (le plus long des mots formés si le principal n'a qu'une lettre) */
  mot: string;
  /** lettre du chevalet la plus chère utilisée (pour l'indice), '' s'il n'y en a pas */
  lettreCle: string;
  /** meilleure case bonus couverte par les lettres posées, '' sinon */
  bonus: Bonus;
  /** sens du mot principal */
  horizontal: boolean;
  /** lettres gardées que le joueur aime avoir (joker, S) */
  garde: string[];
}

const RANG_BONUS: Record<Bonus, number> = { '': 0, L2: 1, L3: 2, M2: 3, M3: 4 };

export function idees(partie: Partie, dico: Dictionnaire, filtre?: FiltreMots, nombre = 4): Idee[] {
  if (partie.terminee) return [];
  const coups = coupsLegaux(partie, dico, filtre);
  if (coups.length === 0) return [];
  const chevalet = partie.joueurs[partie.tour].chevalet;
  const valeur = (l: string) => partie.regles.lettres.find((x) => x.lettre === l)?.valeur ?? 0;

  const vers = (genre: GenreIdee, i: number): Idee => {
    const c = coups[i];
    const coup = detaillerPose(partie.grille, partie.regles, c.poses);
    const principal = coup.mots[0];
    const mot = principal?.mot ?? '';
    let lettreCle = '';
    for (const p of c.poses) if (!p.joker && valeur(p.lettre) > valeur(lettreCle || 'A') && valeur(p.lettre) >= 3) lettreCle = p.lettre;
    let bonus: Bonus = '';
    for (const p of c.poses) {
      const b = partie.regles.bonus[p.ligne]?.[p.colonne] ?? '';
      if (RANG_BONUS[b] > RANG_BONUS[bonus]) bonus = b;
    }
    const cases = principal?.cases ?? [];
    const horizontal = cases.length > 1 ? cases[0][0] === cases[1][0] : true;
    const utilisees = c.poses.map((p) => (p.joker ? JOKER : p.lettre));
    const reste = [...chevalet];
    for (const u of utilisees) {
      const k = reste.indexOf(u);
      if (k >= 0) reste.splice(k, 1);
    }
    const garde = reste.filter((l) => l === JOKER || l === 'S');
    return { genre, coup, mot, lettreCle, bonus, horizontal, garde };
  };

  const pris = new Set<number>();
  const choisir = (genre: GenreIdee, test: (i: number) => boolean) => {
    for (let i = 0; i < coups.length; i++) {
      if (pris.has(i) || !test(i)) continue;
      pris.add(i);
      return vers(genre, i);
    }
    return null;
  };
  const motPrincipal = (i: number) => detaillerPose(partie.grille, partie.regles, coups[i].poses).mots[0]?.mot ?? '';
  const surBonus = (i: number) =>
    coups[i].poses.some((p) => RANG_BONUS[partie.regles.bonus[p.ligne]?.[p.colonne] ?? ''] >= 3);
  const utiliseJokerOuS = (i: number) => coups[i].poses.some((p) => p.joker || p.lettre === 'S');

  const res: Idee[] = [];
  // le plus beau coup d'abord (les coups sont triés par points décroissants)
  const beau = choisir('beau', () => true);
  // un mot qui passe sur une case Mot ×2 ou ×3 (le meilleur restant)
  const bonus = choisir('bonus', surBonus);
  // un petit mot simple : 2 à 4 lettres, 1 à 3 tuiles posées
  const facile = choisir('facile', (i) => coups[i].poses.length <= 3 && motPrincipal(i).length <= 4);
  // si le beau coup dépense le joker ou un S : un coup qui les garde
  const garde = beau && utiliseJokerOuS([...pris][0]) && chevalet.some((l) => l === JOKER || l === 'S')
    ? choisir('garde', (i) => !utiliseJokerOuS(i) && coups[i].points >= 6)
    : null;
  for (const x of [facile, bonus, garde, beau]) if (x) res.push(x);
  return res.slice(0, nombre);
}
