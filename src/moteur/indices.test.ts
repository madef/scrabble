import { describe, expect, it } from 'vitest';
import { dicoDeTest } from './test-outils';
import { nouvellePartie, jouerCoup, verifierPose } from './partie';
import { choisirCoup } from './ordinateur';
import { creerHasard } from './hasard';
import { idees } from './indices';
import { reglesParDefaut } from './regles';

describe('idées du mode débutant', () => {
  it('propose des coups variés, tous valides, avec leurs points', () => {
    const d = dicoDeTest();
    let p = nouvellePartie(reglesParDefaut(), [{ nom: 'A', ordinateur: false }, { nom: 'B', ordinateur: true, niveau: 3 }], 77);
    for (let i = 0; i < 6; i++) p = jouerCoup(p, choisirCoup(p, d, 3, creerHasard(i + 1)));
    const liste = idees(p, d);
    expect(liste.length).toBeGreaterThanOrEqual(2);
    const genres = new Set(liste.map((x) => x.genre));
    expect(genres.size).toBe(liste.length);
    for (const x of liste) {
      const v = verifierPose(p, x.coup.poses, d);
      expect(v.ok).toBe(true);
      if (v.ok) expect(v.coup.points).toBe(x.coup.points);
    }
    const facile = liste.find((x) => x.genre === 'facile');
    if (facile) expect(facile.mot.length).toBeLessThanOrEqual(4);
    console.log(liste.map((x) => `${x.genre}: ${x.mot} ${x.coup.points} pts (${x.bonus || 'sans bonus'}, ${x.lettreCle || '-'})`).join(' | '));
  });
});
