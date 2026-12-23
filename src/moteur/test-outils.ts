// Outils communs aux tests du moteur (lecture du dictionnaire depuis le disque, manipulations de parties).
import { readFileSync } from 'node:fs';
import { Dictionnaire } from './dico';
import type { Partie, Pose } from './types';

let cache: Dictionnaire | null = null;

/** Dictionnaire construit par `npm run dico` (public/dico/mots.bin). */
export function dicoDeTest(): Dictionnaire {
  if (!cache) {
    const octets = readFileSync(new URL('../../public/dico/mots.bin', import.meta.url));
    cache = new Dictionnaire(new Uint8Array(octets).buffer);
  }
  return cache;
}

/** Copie de la partie où le joueur au trait (ou `joueur`) a exactement ce chevalet. */
export function avecChevalet(p: Partie, lettres: string | string[], joueur = p.tour): Partie {
  const q = structuredClone(p);
  q.joueurs[joueur].chevalet = typeof lettres === 'string' ? lettres.split('') : [...lettres];
  return q;
}

/** Poses d'un mot à partir de (ligne, colonne), horizontal ou vertical ; minuscule = joker. Les cases occupées sont sautées. */
export function posesMot(p: Partie, mot: string, ligne: number, colonne: number, horizontal: boolean): Pose[] {
  const poses: Pose[] = [];
  for (let i = 0; i < mot.length; i++) {
    const l = horizontal ? ligne : ligne + i;
    const c = horizontal ? colonne + i : colonne;
    if (p.grille[l][c]) continue;
    const ch = mot[i];
    poses.push({ ligne: l, colonne: c, lettre: ch.toUpperCase(), joker: ch !== ch.toUpperCase() });
  }
  return poses;
}
