import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { dicoDeTest } from './test-outils';

describe('dictionnaire (DAWG)', () => {
  const dico = dicoDeTest();

  it('contient les mots attendus', () => {
    for (const m of ['MANGEASSIONS', 'CHEVAUX', 'KIWI', 'AA', 'ZYTHUMS']) expect(dico.contient(m), m).toBe(true);
    expect(dico.contient('kiwi')).toBe(true);
  });

  it('refuse les mots absents', () => {
    for (const m of ['XQZW', '', 'A', 'CHEVAUXX', 'CHEVA', 'MANGEASSION?', 'É']) expect(dico.contient(m), m).toBe(false);
  });

  it('retrouve tous les mots du fichier source, et rien de plus', () => {
    const mots = new TextDecoder().decode(readFileSync(new URL('../../outils/mots.txt', import.meta.url))).split('\n').filter(Boolean);
    expect(dico.nombreMots).toBe(mots.length);
    const ensemble = new Set(mots);
    for (let i = 0; i < mots.length; i += 37) expect(dico.contient(mots[i])).toBe(true);
    // variantes d'un échantillon : la réponse doit coïncider avec la liste
    for (let i = 0; i < mots.length; i += 997) {
      const m = mots[i];
      for (const v of [m + 'S', m.slice(0, -1), m.slice(1), 'E' + m]) expect(dico.contient(v), v).toBe(ensemble.has(v));
    }
  });
});
