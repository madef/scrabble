// Règles du jeu : tout est configurable (page « Réglages »), ces valeurs ne sont que celles de départ.

export type Bonus = '' | 'L2' | 'L3' | 'M2' | 'M3';

export interface LettreRegle {
  lettre: string; // 'A'..'Z', ou '?' pour le joker
  nombre: number;
  valeur: number;
}

export interface Regles {
  nom: string;
  taille: number; // grille carrée taille × taille
  /** taille × taille, lignes de haut en bas : '', 'L2', 'L3', 'M2', 'M3' */
  bonus: Bonus[][];
  /** case du premier mot (ligne, colonne) */
  depart: [number, number];
  /** bonus de la case de départ (comptée comme une case bonus normale) */
  lettres: LettreRegle[];
  chevalet: number; // nombre de lettres sur le chevalet
  primeTout: number; // prime quand on pose toutes les lettres du chevalet en un coup
  /** fin de partie : le joueur qui finit reçoit la somme des lettres restantes de l'adversaire */
  finBonusAdverse: boolean;
  /** nombre de passes consécutives (tous joueurs confondus) qui termine la partie */
  passesFin: number;
}

/** Disposition originale « rosace » : symétrique par les deux diagonales et les deux médianes. */
function bonusParDefaut(n: number): Bonus[][] {
  const g: Bonus[][] = Array.from({ length: n }, () => Array<Bonus>(n).fill(''));
  // un huitième de la grille (0 <= c <= l <= 7, coordonnées depuis le coin), recopié par symétrie
  const huitieme: Array<[number, number, Bonus]> = [
    [2, 2, 'M3'],
    [0, 4, 'L2'],
    [1, 1, 'L2'], [3, 3, 'M2'], [4, 4, 'L2'], [5, 5, 'M2'],
    [0, 0, 'L2'],
    [1, 6, 'L2'], [2, 5, 'L3'],
    [0, 7, 'M2'], [3, 7, 'L2'],
    [6, 3, 'L3'],
    [7, 5, 'L2'],
    [6, 6, 'L3'],
  ];
  const m = n - 1;
  for (const [a, b, t] of huitieme) {
    for (const [l, c] of [[a, b], [b, a]]) {
      for (const [x, y] of [[l, c], [l, m - c], [m - l, c], [m - l, m - c]]) {
        if (x >= 0 && y >= 0 && x < n && y < n) g[x][y] = t;
      }
    }
  }
  g[(n - 1) >> 1][(n - 1) >> 1] = 'M2';
  return g;
}

export const LETTRES_PAR_DEFAUT: LettreRegle[] = [
  ['E', 13, 1], ['A', 9, 1], ['I', 8, 1], ['S', 7, 1], ['T', 7, 1], ['R', 6, 1], ['N', 6, 1], ['O', 6, 1],
  ['U', 4, 2], ['L', 5, 2], ['D', 3, 2], ['C', 4, 3], ['M', 3, 3], ['P', 3, 3], ['G', 2, 3], ['B', 2, 3],
  ['F', 2, 4], ['V', 2, 4], ['H', 1, 4], ['J', 1, 7], ['Q', 1, 8], ['X', 1, 8], ['Y', 1, 8], ['Z', 1, 9],
  ['K', 1, 10], ['W', 1, 10], ['?', 2, 0],
].map(([lettre, nombre, valeur]) => ({ lettre: lettre as string, nombre: nombre as number, valeur: valeur as number }));

export function reglesParDefaut(): Regles {
  return {
    nom: 'Lettre',
    taille: 15,
    bonus: bonusParDefaut(15),
    depart: [7, 7],
    lettres: LETTRES_PAR_DEFAUT.map((l) => ({ ...l })),
    chevalet: 7,
    primeTout: 50,
    finBonusAdverse: true,
    passesFin: 6,
  };
}

export function valeurLettre(regles: Regles, lettre: string): number {
  return regles.lettres.find((l) => l.lettre === lettre)?.valeur ?? 0;
}
