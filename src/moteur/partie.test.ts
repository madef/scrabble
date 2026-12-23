import { describe, expect, it } from 'vitest';
import { creerHasard } from './hasard';
import { choisirCoup } from './ordinateur';
import { jouerCoup, nouvellePartie, rejouer, rejouerPartie, sacComplet, verifierPose } from './partie';
import { reglesParDefaut, valeurLettre, type Regles } from './regles';
import { avecChevalet, dicoDeTest, posesMot } from './test-outils';
import type { Coup, Partie } from './types';

const dico = dicoDeTest();
const JOUEURS = [
  { nom: 'Alice', ordinateur: false },
  { nom: 'Ordi', ordinateur: true, niveau: 2 },
];

/** Règles par défaut sans aucune case bonus, pour des calculs de points lisibles. */
function reglesSansBonus(): Regles {
  const r = reglesParDefaut();
  r.bonus = r.bonus.map((l) => l.map(() => '' as const));
  return r;
}

function v(r: Regles, mot: string): number {
  return [...mot].reduce((s, l) => s + valeurLettre(r, l), 0);
}

function jouerOk(p: Partie, mot: string, l: number, c: number, h: boolean, chevalet?: string): Partie {
  const q = chevalet ? avecChevalet(p, chevalet) : p;
  const ver = verifierPose(q, posesMot(q, mot, l, c, h), dico);
  if (!ver.ok) throw new Error(ver.erreur);
  return jouerCoup(q, ver.coup);
}

describe('nouvelle partie', () => {
  it('tire les chevalets depuis un sac mélangé par la graine', () => {
    const r = reglesParDefaut();
    const p = nouvellePartie(r, JOUEURS, 42);
    expect(p.joueurs.map((j) => j.chevalet.length)).toEqual([r.chevalet, r.chevalet]);
    expect(p.sac.length + 2 * r.chevalet).toBe(sacComplet(r).length);
    expect([...p.sac, ...p.joueurs.flatMap((j) => j.chevalet)].sort()).toEqual(sacComplet(r).sort());
    expect(p.tour).toBe(0);
    const q = nouvellePartie(r, JOUEURS, 42);
    expect(q.sac).toEqual(p.sac);
    expect(nouvellePartie(r, JOUEURS, 43).sac).not.toEqual(p.sac);
  });
});

describe('vérification d’une pose', () => {
  const r = reglesSansBonus();
  const [dl, dc] = r.depart;
  const base = nouvellePartie(r, JOUEURS, 1);

  it('compte les bonus de lettre et de mot sous les lettres posées, joker à 0', () => {
    const rb = reglesSansBonus();
    rb.bonus[dl][dc] = 'M2'; // sous le K
    rb.bonus[dl][dc + 2] = 'L3'; // sous le W
    const p = avecChevalet(nouvellePartie(rb, JOUEURS, 1), 'KIWIABC');
    const ver = verifierPose(p, posesMot(p, 'KIWI', dl, dc, true), dico);
    expect(ver.ok).toBe(true);
    if (!ver.ok) return;
    const attendu = (valeurLettre(rb, 'K') + 2 * valeurLettre(rb, 'I') + 3 * valeurLettre(rb, 'W')) * 2;
    expect(ver.coup.points).toBe(attendu);
    expect(ver.coup.mots.map((m) => m.mot)).toEqual(['KIWI']);

    const pj = avecChevalet(p, 'KII?ABC');
    const vj = verifierPose(pj, posesMot(pj, 'KIwI', dl, dc, true), dico);
    expect(vj.ok && vj.coup.points).toBe((valeurLettre(rb, 'K') + 2 * valeurLettre(rb, 'I')) * 2);
  });

  it('refuse un premier coup hors de la case de départ, ou d’une seule lettre', () => {
    const p = avecChevalet(base, 'KIWIABC');
    const ver = verifierPose(p, posesMot(p, 'KIWI', dl + 1, dc, true), dico);
    expect(ver.ok).toBe(false);
    if (!ver.ok) expect(ver.erreur).toMatch(/départ/);
    const une = verifierPose(p, [{ ligne: dl, colonne: dc, lettre: 'K', joker: false }], dico);
    expect(une.ok).toBe(false);
  });

  it('refuse un trou, un non-alignement, une lettre absente du chevalet, un mot inconnu', () => {
    const p = avecChevalet(base, 'KIWIABC');
    const trou = posesMot(p, 'KIWI', dl, dc, true).filter((_, i) => i !== 1);
    const ver = verifierPose(p, trou, dico);
    expect(ver.ok).toBe(false);
    if (!ver.ok) expect(ver.erreur).toMatch(/trou/);
    const tordu = [
      { ligne: dl, colonne: dc, lettre: 'K', joker: false },
      { ligne: dl + 1, colonne: dc + 1, lettre: 'I', joker: false },
    ];
    expect(verifierPose(p, tordu, dico).ok).toBe(false);
    expect(verifierPose(avecChevalet(base, 'KIWABCD'), posesMot(p, 'KIWI', dl, dc, true), dico).ok).toBe(false);
    const inconnu = verifierPose(avecChevalet(base, 'XQZWABC'), posesMot(p, 'XQZW', dl, dc, true), dico);
    expect(inconnu.ok).toBe(false);
    if (!inconnu.ok) expect(inconnu.motsInconnus).toEqual(['XQZW']);
  });

  it('exige que les coups suivants touchent une lettre posée', () => {
    const p = jouerOk(base, 'MER', dl, dc, true, 'MERABCD');
    const q = avecChevalet(p, 'KIWIABC');
    const ver = verifierPose(q, posesMot(q, 'KIWI', dl + 3, dc, true), dico);
    expect(ver.ok).toBe(false);
    if (!ver.ok) expect(ver.erreur).toMatch(/toucher/);
  });

  it('compte les mots transversaux, bonus seulement sur les cases nouvelles', () => {
    const rb = reglesSansBonus();
    rb.bonus[dl][dc] = 'M3'; // sous le M du premier coup : ne doit plus compter ensuite
    rb.bonus[dl + 1][dc + 1] = 'L2'; // sous le S du second coup
    let p = nouvellePartie(rb, JOUEURS, 1);
    p = jouerOk(p, 'MER', dl, dc, true, 'MERABCD');
    for (const m of ['ES', 'ME']) expect(dico.contient(m)).toBe(true);
    const q = avecChevalet(p, 'ESABCDF');
    const ver = verifierPose(q, posesMot(q, 'ES', dl + 1, dc, true), dico);
    expect(ver.ok).toBe(true);
    if (!ver.ok) return;
    const s2 = 2 * valeurLettre(rb, 'S');
    const e = valeurLettre(rb, 'E');
    expect(ver.coup.mots.map((m) => m.mot).sort()).toEqual(['ES', 'ES', 'ME']);
    expect(ver.coup.points).toBe(e + s2 + (valeurLettre(rb, 'M') + e) + (e + s2));
  });

  it('donne la prime quand tout le chevalet est posé', () => {
    const p = avecChevalet(base, 'CHEVAUX');
    const ver = verifierPose(p, posesMot(p, 'CHEVAUX', dl, dc - 3, true), dico);
    expect(ver.ok).toBe(true);
    if (!ver.ok) return;
    expect(ver.coup.primeTout).toBe(true);
    expect(ver.coup.points).toBe(v(r, 'CHEVAUX') + r.primeTout);
  });
});

describe('coups et fin de partie', () => {
  const r = reglesSansBonus();
  const [dl, dc] = r.depart;

  it('pose : retire les lettres, pioche, enregistre le tour', () => {
    const p0 = avecChevalet(nouvellePartie(r, JOUEURS, 5), 'MERABCD');
    const sacAvant = p0.sac.length;
    const p = jouerOk(p0, 'MER', dl, dc, true);
    expect(p0.grille[dl][dc]).toBeNull(); // immuable
    expect(p.grille[dl][dc]).toEqual({ lettre: 'M', joker: false });
    const t = p.historique[0];
    expect(t.chevaletAvant).toEqual('MERABCD'.split(''));
    expect(t.tirage.length).toBe(3);
    expect(p.sac.length).toBe(sacAvant - 3);
    expect(p.joueurs[0].chevalet).toEqual(['A', 'B', 'C', 'D', ...t.tirage]);
    expect(p.joueurs[0].score).toBe(v(r, 'MER'));
    expect(t.scoreApres).toBe(v(r, 'MER'));
    expect(p.tour).toBe(1);
  });

  it('échange : seulement si le sac contient assez de lettres, remélangé de façon reproductible', () => {
    const p0 = nouvellePartie(r, JOUEURS, 7);
    const coup: Coup = { type: 'echange', lettres: p0.joueurs[0].chevalet.slice(0, 3) };
    const p = jouerCoup(p0, coup);
    expect(p.sac.length).toBe(p0.sac.length);
    expect(p.historique[0].tirage.length).toBe(3);
    expect(p.joueurs[0].chevalet.length).toBe(r.chevalet);
    expect(p.passesConsecutives).toBe(1);
    expect(jouerCoup(p0, coup).sac).toEqual(p.sac);
    const pauvre = structuredClone(p0);
    pauvre.sac = pauvre.sac.slice(0, r.chevalet - 1);
    expect(() => jouerCoup(pauvre, coup)).toThrow(/sac/);
    expect(() => jouerCoup(p0, { type: 'echange', lettres: ['?', '?', '?'] })).toThrow();
  });

  it('fin quand un joueur vide son chevalet et que le sac est vide, avec ajustements', () => {
    let p = nouvellePartie(r, JOUEURS, 9);
    p = avecChevalet(p, 'MER');
    p = avecChevalet(p, 'ZK', 1);
    p.sac = [];
    p = jouerOk(p, 'MER', dl, dc, true);
    expect(p.terminee).toBe(true);
    const reste = v(r, 'ZK');
    expect(p.ajustementsFin).toEqual([reste, -reste]);
    expect(p.joueurs[0].score).toBe(v(r, 'MER') + reste);
    expect(p.joueurs[1].score).toBe(-reste);
    expect(p.fin).toBeDefined();
    expect(() => jouerCoup(p, { type: 'passe' })).toThrow();
  });

  it('sans finBonusAdverse, celui qui finit ne gagne rien de plus', () => {
    const r2 = reglesSansBonus();
    r2.finBonusAdverse = false;
    let p = avecChevalet(avecChevalet(nouvellePartie(r2, JOUEURS, 9), 'MER'), 'ZK', 1);
    p.sac = [];
    p = jouerOk(p, 'MER', dl, dc, true);
    expect(p.ajustementsFin).toEqual([0, -v(r2, 'ZK')]);
  });

  it('fin après passesFin passes consécutives', () => {
    let p = nouvellePartie(r, JOUEURS, 11);
    for (let i = 0; i < r.passesFin; i++) {
      expect(p.terminee).toBe(false);
      p = jouerCoup(p, { type: 'passe' });
    }
    expect(p.terminee).toBe(true);
    expect(p.ajustementsFin).toEqual(p.joueurs.map((j) => -v(r, j.chevalet.join(''))));
  });
});

describe('rejouer', () => {
  it('redonne exactement la même partie', () => {
    const r = reglesParDefaut();
    const joueurs = [
      { nom: 'A', ordinateur: true, niveau: 2 },
      { nom: 'B', ordinateur: true, niveau: 1 },
    ];
    const meta = { id: 'test', debut: '2026-12-23T00:00:00.000Z' };
    let p = nouvellePartie(r, joueurs, 1234, meta);
    const hasard = creerHasard(99);
    for (let i = 0; i < 16 && !p.terminee; i++) {
      p = jouerCoup(p, choisirCoup(p, dico, p.joueurs[p.tour].niveau!, hasard), '2026-12-23T01:00:00.000Z');
    }
    expect(p.historique.length).toBeGreaterThan(5);
    const q = rejouer(r, joueurs, 1234, p.historique.map((t) => t.coup), meta, '2026-12-23T01:00:00.000Z');
    expect(q).toEqual(p);
    expect(rejouerPartie(p)).toEqual(p);
    // revoir la partie au tour 4 : même état qu'à l'époque
    const au4 = rejouerPartie(p, 4);
    expect(au4.historique).toEqual(p.historique.slice(0, 4));
  });
});
