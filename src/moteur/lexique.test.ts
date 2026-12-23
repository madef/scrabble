import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { Dictionnaire } from './dico';
import { Lexique } from './lexique';
import { dicoDeTest } from './test-outils';
import { nouvellePartie, jouerCoup, evaluerPose } from './partie';
import { choisirCoup } from './ordinateur';
import { creerHasard } from './hasard';
import { reglesParDefaut } from './regles';

const courants = new Dictionnaire(new Uint8Array(readFileSync(new URL('../../public/dico/courants.bin', import.meta.url))).buffer);

describe('lexique', () => {
  it('applique les mots ajoutés et retirés', () => {
    const lx = new Lexique(dicoDeTest(), courants, { ajoutes: ['KETTE'], retires: ['COQ'] });
    expect(lx.contient('KETTE')).toBe(true);
    expect(lx.contient('COQ')).toBe(false);
    expect(lx.contient('CHEVAL')).toBe(true);
    expect(lx.courant('BER')).toBe(false);
    expect(lx.courant('KETTE')).toBe(true);
  });

  it("l'ordinateur des niveaux 1-2 ne joue que des mots courants et jamais un mot retiré", () => {
    const lx = new Lexique(dicoDeTest(), courants, { ajoutes: [], retires: ['ET', 'LE', 'ES'] });
    const d = lx.complet;
    let p = nouvellePartie(reglesParDefaut(), [{ nom: 'A', ordinateur: true, niveau: 1 }, { nom: 'B', ordinateur: true, niveau: 2 }], 4242);
    let total = 0;
    let n = 0;
    while (!p.terminee && n < 40) {
      const t0 = performance.now();
      const coup = choisirCoup(p, d, p.tour === 0 ? 1 : 2, creerHasard(n + 1), (m) => lx.courant(m));
      total += performance.now() - t0;
      if (coup.type === 'pose') {
        for (const m of evaluerPose(p.grille, p.regles, coup.poses, true).mots) {
          expect(lx.courant(m.mot), m.mot).toBe(true);
        }
      }
      p = jouerCoup(p, coup);
      n++;
    }
    console.log(`filtre mots courants : ${(total / n).toFixed(1)} ms par coup sur ${n} coups`);
  });
});
