import { describe, expect, it } from 'vitest';
import { cleCoup, genererCoups } from './generateur';
import { creerHasard, deriverGraine } from './hasard';
import { choisirCoup } from './ordinateur';
import { jouerCoup, nouvellePartie, verifierPose } from './partie';
import { reglesParDefaut } from './regles';
import { avecChevalet, dicoDeTest } from './test-outils';
import type { Partie, Pose } from './types';

const dico = dicoDeTest();
const JOUEURS = [
  { nom: 'A', ordinateur: true, niveau: 2 },
  { nom: 'B', ordinateur: true, niveau: 2 },
];

/** Partie aléatoire après `tours` coups joués par l'ordinateur. */
function position(graine: number, tours: number): Partie {
  let p = nouvellePartie(reglesParDefaut(), JOUEURS, graine);
  const h = creerHasard(deriverGraine(graine, 1));
  for (let i = 0; i < tours && !p.terminee; i++) p = jouerCoup(p, choisirCoup(p, dico, 2, h));
  return p;
}

function controlerTous(p: Partie): number {
  const coups = genererCoups(p.grille, p.joueurs[p.tour].chevalet, p.regles, dico);
  const cles = new Set<string>();
  for (const c of coups) {
    const k = cleCoup(c.poses);
    expect(cles.has(k), `coup en double : ${k}`).toBe(false);
    cles.add(k);
    const ver = verifierPose(p, c.poses, dico);
    if (!ver.ok) throw new Error(`coup généré refusé (${ver.erreur}) : ${k}`);
    expect(ver.coup.points, k).toBe(c.points);
    expect(ver.coup.primeTout).toBe(c.primeTout);
  }
  return coups.length;
}

/** Recherche exhaustive des coups d'une ou deux lettres côte à côte : tous doivent être générés. */
function controlerCompletude(p: Partie): void {
  const coups = genererCoups(p.grille, p.joueurs[p.tour].chevalet, p.regles, dico);
  const cles = new Set(coups.map((c) => cleCoup(c.poses)));
  const n = p.regles.taille;
  const lettres = [...new Set(p.joueurs[p.tour].chevalet.filter((l) => l !== '?'))];
  for (let l = 0; l < n; l++) {
    for (let c = 0; c < n; c++) {
      if (p.grille[l][c]) continue;
      for (const a of lettres) {
        const un: Pose[] = [{ ligne: l, colonne: c, lettre: a, joker: false }];
        if (verifierPose(p, un, dico).ok) expect(cles.has(cleCoup(un)), cleCoup(un)).toBe(true);
        for (const [dl, dc] of [[0, 1], [1, 0]]) {
          const l2 = l + dl;
          const c2 = c + dc;
          if (l2 >= n || c2 >= n || p.grille[l2][c2]) continue;
          for (const b of lettres) {
            const deux: Pose[] = [...un, { ligne: l2, colonne: c2, lettre: b, joker: false }];
            if (verifierPose(p, deux, dico).ok) expect(cles.has(cleCoup(deux)), cleCoup(deux)).toBe(true);
          }
        }
      }
    }
  }
}

describe('générateur de coups', () => {
  it('premier coup : passe par la case de départ, dans les deux sens', () => {
    const p = avecChevalet(nouvellePartie(reglesParDefaut(), JOUEURS, 3), 'KIWIABC');
    const coups = genererCoups(p.grille, p.joueurs[0].chevalet, p.regles, dico);
    expect(coups.length).toBeGreaterThan(10);
    const [dl, dc] = p.regles.depart;
    for (const c of coups) expect(c.poses.some((x) => x.ligne === dl && x.colonne === dc)).toBe(true);
    expect(coups.some((c) => c.poses.length === 4 && c.poses.every((x) => x.ligne === dl))).toBe(true);
    expect(coups.some((c) => c.poses.length === 4 && c.poses.every((x) => x.colonne === dc))).toBe(true);
    controlerTous(p);
  });

  it('tous les coups générés passent verifierPose avec les mêmes points (positions aléatoires)', () => {
    let total = 0;
    for (const [graine, tours] of [[1, 0], [2, 4], [3, 8], [4, 12], [5, 16], [6, 20]]) {
      const p = position(graine, tours);
      if (p.terminee) continue;
      total += controlerTous(p);
      total += controlerTous(avecChevalet(p, ['?', ...p.joueurs[p.tour].chevalet.slice(1)]));
    }
    expect(total).toBeGreaterThan(1000);
  });

  it('avec deux jokers, et sans oublier de coup d’une ou deux lettres', () => {
    const p = position(21, 10);
    const ch = p.joueurs[p.tour].chevalet;
    controlerTous(avecChevalet(p, ['?', '?', ...ch.slice(2)]));
    controlerCompletude(p);
    controlerCompletude(position(22, 14));
  });

  it('est rapide (2 jokers en milieu de partie)', () => {
    const mesures: string[] = [];
    let pire = 0;
    for (const graine of [31, 32, 33, 34]) {
      const p = position(graine, 12);
      const ch = ['?', '?', ...p.joueurs[p.tour].chevalet.slice(2)];
      const t0 = performance.now();
      const coups = genererCoups(p.grille, ch, p.regles, dico);
      const ms = performance.now() - t0;
      const t1 = performance.now();
      genererCoups(p.grille, p.joueurs[p.tour].chevalet, p.regles, dico);
      const sans = performance.now() - t1;
      pire = Math.max(pire, ms);
      mesures.push(`${ch.join('')} : ${coups.length} coups en ${ms.toFixed(1)} ms (sans joker ${sans.toFixed(1)} ms)`);
    }
    console.log(`générateur, milieu de partie :\n  ${mesures.join('\n  ')}`);
    expect(pire).toBeLessThan(1000); // garde-fou large (machines de test lentes) ; l'objectif est < 200 ms
  });
});
