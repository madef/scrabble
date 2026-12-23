// Hasard reproductible : même graine → mêmes tirages (indispensable pour rejouer une partie à l'identique).

/** Générateur : renvoie un nombre dans [0, 1). */
export type Hasard = () => number;

/** mulberry32 : rapide, 32 bits d'état, largement suffisant pour mélanger un sac de lettres. */
export function creerHasard(graine: number): Hasard {
  let etat = graine >>> 0;
  return () => {
    etat = (etat + 0x6d2b79f5) >>> 0;
    let t = etat;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Dérive une graine indépendante à partir d'une graine et d'un ou plusieurs numéros (tour, usage…). */
export function deriverGraine(graine: number, ...numeros: number[]): number {
  let h = (graine ^ 0x9e3779b9) >>> 0;
  for (const n of numeros) {
    h = Math.imul(h ^ (n >>> 0), 0x85ebca6b) >>> 0;
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35) >>> 0;
    h ^= h >>> 16;
  }
  return h >>> 0;
}

/** Entier dans [0, n). */
export function entier(hasard: Hasard, n: number): number {
  return Math.floor(hasard() * n);
}

/** Mélange de Fisher-Yates, sur place ; renvoie le tableau. */
export function melanger<T>(tableau: T[], hasard: Hasard): T[] {
  for (let i = tableau.length - 1; i > 0; i--) {
    const j = entier(hasard, i + 1);
    const t = tableau[i];
    tableau[i] = tableau[j];
    tableau[j] = t;
  }
  return tableau;
}

/** Graine au hasard (non reproductible) pour une nouvelle partie. */
export function graineAleatoire(): number {
  return (Math.random() * 4294967296) >>> 0;
}
