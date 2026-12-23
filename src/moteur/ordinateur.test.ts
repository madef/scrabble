import { describe, expect, it } from 'vitest';
import { creerHasard } from './hasard';
import { choisirCoup, lettresAEchanger, meilleursCoups } from './ordinateur';
import { jouerCoup, nouvellePartie, verifierPose } from './partie';
import { reglesParDefaut } from './regles';
import { avecChevalet, dicoDeTest } from './test-outils';
import type { Partie } from './types';

const dico = dicoDeTest();

describe('ordinateur', () => {
  it('meilleursCoups renvoie des coups valides triés par points', () => {
    const p = nouvellePartie(reglesParDefaut(), [{ nom: 'A', ordinateur: false }, { nom: 'B', ordinateur: true }], 77);
    const m = meilleursCoups(p, dico, 10);
    expect(m.length).toBe(10);
    for (let i = 1; i < m.length; i++) expect(m[i - 1].points).toBeGreaterThanOrEqual(m[i].points);
    for (const c of m) {
      const v = verifierPose(p, c.poses, dico);
      expect(v.ok && v.coup.points).toBe(c.points);
    }
  });

  it('échange ou passe quand aucun coup n’est possible', () => {
    const base = nouvellePartie(reglesParDefaut(), [{ nom: 'A', ordinateur: true }, { nom: 'B', ordinateur: true }], 5);
    const p = avecChevalet(base, 'QQQQQQQ');
    for (const niveau of [1, 2, 3]) expect(choisirCoup(p, dico, niveau, creerHasard(1)).type).toBe('echange');
    const vide = structuredClone(p);
    vide.sac = [];
    expect(choisirCoup(vide, dico, 3, creerHasard(1)).type).toBe('passe');
  });

  it('garde le joker et le S quand il échange', () => {
    const rendu = lettresAEchanger(['?', 'S', 'Q', 'W', 'K', 'Z', 'X']);
    expect(rendu).not.toContain('?');
    expect(rendu).not.toContain('S');
    expect(rendu.length).toBeGreaterThan(2);
  });

  it('partie complète niveau 3 contre niveau 1', () => {
    let p: Partie = nouvellePartie(
      reglesParDefaut(),
      [
        { nom: 'Fort', ordinateur: true, niveau: 3 },
        { nom: 'Débutant', ordinateur: true, niveau: 1 },
      ],
      2026,
    );
    const hasard = creerHasard(7);
    const temps: number[] = [];
    while (!p.terminee) {
      const t0 = performance.now();
      const coup = choisirCoup(p, dico, p.joueurs[p.tour].niveau!, hasard);
      temps.push(performance.now() - t0);
      if (coup.type === 'pose') {
        const v = verifierPose(p, coup.poses, dico);
        if (!v.ok) throw new Error(v.erreur);
      }
      p = jouerCoup(p, coup);
      expect(p.historique.length).toBeLessThan(200);
    }
    const moyenne = temps.reduce((s, t) => s + t, 0) / temps.length;
    console.log(
      `partie niveau 3 contre niveau 1 : ${p.historique.length} coups, ` +
        `scores ${p.joueurs.map((j) => `${j.nom} ${j.score}`).join(' / ')}, ` +
        `${moyenne.toFixed(1)} ms par coup en moyenne (max ${Math.max(...temps).toFixed(1)} ms)`,
    );
    expect(p.terminee).toBe(true);
    expect(p.joueurs[0].score).toBeGreaterThan(p.joueurs[1].score);
  });
});
