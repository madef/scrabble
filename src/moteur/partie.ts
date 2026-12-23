// Déroulement d'une partie : création, vérification d'une pose, calcul des points, coups joués, fin, rejeu.
// Fonctions (quasi) pures : une Partie n'est jamais modifiée, jouerCoup en renvoie une nouvelle.
import type { Dictionnaire } from './dico';
import { creerHasard, deriverGraine, melanger } from './hasard';
import type { Regles } from './regles';
import type { Coup, Grille, MotForme, Partie, Pose, Tour, Verification } from './types';

export const JOKER = '?';

export interface JoueurInitial {
  nom: string;
  ordinateur: boolean;
  niveau?: number;
}

/** Données de la partie qui ne dépendent pas du jeu (pour qu'un rejeu redonne exactement la même partie). */
export interface MetaPartie {
  id?: string;
  debut?: string;
}

export type CoupPose = Extract<Coup, { type: 'pose' }>;

/** Résultat du calcul des points d'une pose (mots vide si on n'a pas demandé le détail). */
export interface Evaluation {
  mots: MotForme[];
  points: number;
  primeTout: boolean;
}

/** Valeur de chaque lettre (le joker vaut toujours 0 une fois posé). */
export type TableValeurs = Record<string, number>;

export function tableValeurs(regles: Regles): TableValeurs {
  const t: TableValeurs = {};
  for (const l of regles.lettres) t[l.lettre] = l.valeur;
  return t;
}

function identifiant(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return `p-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e9).toString(36)}`;
}

export function grilleVide(taille: number): Grille {
  return Array.from({ length: taille }, () => Array.from({ length: taille }, () => null));
}

export function grilleEstVide(grille: Grille): boolean {
  return grille.every((ligne) => ligne.every((c) => c === null));
}

/** Contenu du sac au départ, dans l'ordre des règles (avant mélange). */
export function sacComplet(regles: Regles): string[] {
  const sac: string[] = [];
  for (const l of regles.lettres) for (let i = 0; i < l.nombre; i++) sac.push(l.lettre);
  return sac;
}

/** Valeur des lettres d'un chevalet (joker = sa valeur dans les règles, 0 par défaut). */
export function valeurChevalet(chevalet: string[], valeurs: TableValeurs): number {
  let s = 0;
  for (const l of chevalet) s += valeurs[l] ?? 0;
  return s;
}

function piocher(sac: string[], n: number): string[] {
  const tirage: string[] = [];
  for (let i = 0; i < n && sac.length > 0; i++) tirage.push(sac.pop()!);
  return tirage;
}

export function nouvellePartie(
  regles: Regles,
  joueurs: JoueurInitial[],
  graine: number,
  meta: MetaPartie = {},
): Partie {
  if (joueurs.length === 0) throw new Error('il faut au moins un joueur');
  const graineNormale = graine >>> 0;
  const sac = melanger(sacComplet(regles), creerHasard(graineNormale));
  const js = joueurs.map((j) => ({
    nom: j.nom,
    ordinateur: j.ordinateur,
    ...(j.niveau !== undefined ? { niveau: j.niveau } : {}),
    chevalet: piocher(sac, regles.chevalet),
    score: 0,
  }));
  return {
    id: meta.id ?? identifiant(),
    debut: meta.debut ?? new Date().toISOString(),
    graine: graineNormale,
    regles: structuredClone(regles),
    joueurs: js,
    sac,
    grille: grilleVide(regles.taille),
    tour: 0,
    historique: [],
    passesConsecutives: 0,
    terminee: false,
  };
}

// ---------------------------------------------------------------------------------------------
// Calcul des points : seule implémentation, utilisée par verifierPose, jouerCoup et le générateur.
// ---------------------------------------------------------------------------------------------

/**
 * Points d'une pose supposée géométriquement valide (alignée, contiguë, sur des cases vides).
 * Mot principal + mots transversaux de 2 lettres ou plus ; bonus de case seulement sous les lettres posées.
 * detail = false : ne construit pas la liste des mots (plus rapide, pour le générateur).
 */
export function evaluerPose(
  grille: Grille,
  regles: Regles,
  poses: Pose[],
  detail = true,
  valeurs: TableValeurs = tableValeurs(regles),
): Evaluation {
  const n = regles.taille;
  const mots: MotForme[] = [];
  let total = 0;

  const poseEn = (l: number, c: number): Pose | undefined => {
    for (let i = 0; i < poses.length; i++) {
      const p = poses[i];
      if (p.ligne === l && p.colonne === c) return p;
    }
    return undefined;
  };
  const occupe = (l: number, c: number): boolean =>
    l >= 0 && c >= 0 && l < n && c < n && (grille[l][c] !== null || poseEn(l, c) !== undefined);

  const compterMot = (l0: number, c0: number, horizontal: boolean): void => {
    const dl = horizontal ? 0 : 1;
    const dc = horizontal ? 1 : 0;
    let l = l0;
    let c = c0;
    while (occupe(l - dl, c - dc)) {
      l -= dl;
      c -= dc;
    }
    let somme = 0;
    let multiplicateur = 1;
    let longueur = 0;
    let mot = '';
    const cases: Array<[number, number]> = [];
    while (occupe(l, c)) {
      const p = poseEn(l, c);
      let lettre: string;
      let v: number;
      if (p) {
        lettre = p.lettre;
        v = p.joker ? 0 : (valeurs[p.lettre] ?? 0);
        const b = regles.bonus[l]?.[c] ?? '';
        if (b === 'L2') v *= 2;
        else if (b === 'L3') v *= 3;
        else if (b === 'M2') multiplicateur *= 2;
        else if (b === 'M3') multiplicateur *= 3;
      } else {
        const k = grille[l][c]!;
        lettre = k.lettre;
        v = k.joker ? 0 : (valeurs[k.lettre] ?? 0);
      }
      somme += v;
      longueur++;
      if (detail) {
        mot += lettre;
        cases.push([l, c]);
      }
      l += dl;
      c += dc;
    }
    if (longueur < 2) return;
    const points = somme * multiplicateur;
    total += points;
    if (detail) mots.push({ mot, points, cases });
  };

  if (poses.length === 0) return { mots, points: 0, primeTout: false };
  const p0 = poses[0];
  let horizontal: boolean;
  if (poses.length > 1) horizontal = poses[1].ligne === p0.ligne;
  else horizontal = occupe(p0.ligne, p0.colonne - 1) || occupe(p0.ligne, p0.colonne + 1);

  compterMot(p0.ligne, p0.colonne, horizontal);
  for (const p of poses) compterMot(p.ligne, p.colonne, !horizontal);

  const primeTout = poses.length === regles.chevalet;
  if (primeTout) total += regles.primeTout;
  return { mots, points: total, primeTout };
}

// ---------------------------------------------------------------------------------------------
// Vérification
// ---------------------------------------------------------------------------------------------

/** Contrôles qui ne demandent pas le dictionnaire. Renvoie un message d'erreur, ou null si tout va bien. */
export function controlerPose(partie: Partie, poses: Pose[]): string | null {
  if (partie.terminee) return 'la partie est terminée';
  const { regles, grille } = partie;
  const n = regles.taille;
  if (poses.length === 0) return 'aucune lettre posée';
  if (poses.length > regles.chevalet) return 'trop de lettres posées';

  const vues = new Set<number>();
  for (const p of poses) {
    if (!Number.isInteger(p.ligne) || !Number.isInteger(p.colonne)) return 'case invalide';
    if (p.ligne < 0 || p.colonne < 0 || p.ligne >= n || p.colonne >= n) return 'lettre hors de la grille';
    if (typeof p.lettre !== 'string' || !/^[A-Z]$/.test(p.lettre)) return `lettre invalide : « ${p.lettre} »`;
    if (grille[p.ligne][p.colonne] !== null) return 'case déjà occupée';
    const cle = p.ligne * n + p.colonne;
    if (vues.has(cle)) return 'deux lettres sur la même case';
    vues.add(cle);
  }

  // alignement
  const memeLigne = poses.every((p) => p.ligne === poses[0].ligne);
  const memeColonne = poses.every((p) => p.colonne === poses[0].colonne);
  if (!memeLigne && !memeColonne) return 'les lettres doivent être sur une même ligne ou une même colonne';

  // contiguïté (les lettres déjà posées comblent les trous)
  if (poses.length > 1) {
    const horizontal = memeLigne;
    const positions = poses.map((p) => (horizontal ? p.colonne : p.ligne));
    const min = Math.min(...positions);
    const max = Math.max(...positions);
    for (let k = min; k <= max; k++) {
      const l = horizontal ? poses[0].ligne : k;
      const c = horizontal ? k : poses[0].colonne;
      if (!vues.has(l * n + c) && grille[l][c] === null) return 'le mot ne doit pas avoir de trou';
    }
  }

  // premier coup / raccord
  if (grilleEstVide(grille)) {
    const [dl, dc] = regles.depart;
    if (!poses.some((p) => p.ligne === dl && p.colonne === dc)) return 'le premier mot doit passer par la case de départ';
    if (poses.length < 2) return 'le premier mot doit avoir au moins deux lettres';
  } else {
    const voisin = (l: number, c: number) => l >= 0 && c >= 0 && l < n && c < n && grille[l][c] !== null;
    const raccroche = poses.some(
      (p) =>
        voisin(p.ligne - 1, p.colonne) ||
        voisin(p.ligne + 1, p.colonne) ||
        voisin(p.ligne, p.colonne - 1) ||
        voisin(p.ligne, p.colonne + 1),
    );
    if (!raccroche) return 'le mot doit toucher une lettre déjà posée';
  }

  // lettres du chevalet
  const reste = [...partie.joueurs[partie.tour].chevalet];
  for (const p of poses) {
    const cherche = p.joker ? JOKER : p.lettre;
    const i = reste.indexOf(cherche);
    if (i < 0) return p.joker ? "pas de joker sur le chevalet" : `pas de ${p.lettre} sur le chevalet`;
    reste.splice(i, 1);
  }
  return null;
}

/** Vérification complète d'une pose du joueur au trait (règles + dictionnaire + points). */
export function verifierPose(partie: Partie, poses: Pose[], dico: Pick<Dictionnaire, 'contient'>): Verification {
  const erreur = controlerPose(partie, poses);
  if (erreur) return { ok: false, erreur };
  const ev = evaluerPose(partie.grille, partie.regles, poses, true);
  const motsInconnus = ev.mots.filter((m) => !dico.contient(m.mot)).map((m) => m.mot);
  if (motsInconnus.length > 0) {
    return {
      ok: false,
      erreur: motsInconnus.length === 1 ? `mot inconnu : ${motsInconnus[0]}` : `mots inconnus : ${motsInconnus.join(', ')}`,
      motsInconnus,
    };
  }
  return { ok: true, coup: { type: 'pose', poses: poses.map((p) => ({ ...p })), ...ev } };
}

/** Coup complet (mots, points, prime) d'une pose déjà jugée valide, par exemple venant du générateur. */
export function detaillerPose(grille: Grille, regles: Regles, poses: Pose[]): CoupPose {
  return { type: 'pose', poses: poses.map((p) => ({ ...p })), ...evaluerPose(grille, regles, poses, true) };
}

/** Un échange est-il permis maintenant ? */
export function echangePossible(partie: Partie): boolean {
  return !partie.terminee && partie.sac.length >= partie.regles.chevalet;
}

// ---------------------------------------------------------------------------------------------
// Jouer
// ---------------------------------------------------------------------------------------------

function retirer(chevalet: string[], lettres: string[]): void {
  for (const l of lettres) {
    const i = chevalet.indexOf(l);
    if (i < 0) throw new Error(`lettre absente du chevalet : ${l}`);
    chevalet.splice(i, 1);
  }
}

/**
 * Applique un coup du joueur au trait et renvoie la nouvelle partie (l'ancienne n'est pas touchée).
 * Pour une pose, les points sont recalculés (le coup reçu n'est pas cru sur parole) ; le dictionnaire
 * n'est pas consulté ici : passer par verifierPose avant.
 * maintenant : date de fin à inscrire si la partie se termine (par défaut l'heure actuelle).
 */
export function jouerCoup(partie: Partie, coup: Coup, maintenant?: string): Partie {
  if (partie.terminee) throw new Error('la partie est terminée');
  const p: Partie = structuredClone(partie);
  const { regles } = p;
  const valeurs = tableValeurs(regles);
  const ij = p.tour;
  const joueur = p.joueurs[ij];
  const chevaletAvant = [...joueur.chevalet];
  let coupJoue: Coup;
  let tirage: string[];

  if (coup.type === 'pose') {
    const erreur = controlerPose(p, coup.poses);
    if (erreur) throw new Error(`pose refusée : ${erreur}`);
    const ev = evaluerPose(p.grille, regles, coup.poses, true, valeurs);
    coupJoue = { type: 'pose', poses: coup.poses.map((x) => ({ ...x })), ...ev };
    retirer(joueur.chevalet, coup.poses.map((x) => (x.joker ? JOKER : x.lettre)));
    for (const x of coup.poses) p.grille[x.ligne][x.colonne] = { lettre: x.lettre, joker: x.joker };
    joueur.score += ev.points;
    tirage = piocher(p.sac, regles.chevalet - joueur.chevalet.length);
    joueur.chevalet.push(...tirage);
    p.passesConsecutives = 0;
  } else if (coup.type === 'echange') {
    if (coup.lettres.length === 0) throw new Error('échange vide');
    if (p.sac.length < regles.chevalet) throw new Error('échange impossible : le sac ne contient plus assez de lettres');
    retirer(joueur.chevalet, coup.lettres);
    tirage = piocher(p.sac, coup.lettres.length);
    joueur.chevalet.push(...tirage);
    p.sac.push(...coup.lettres);
    melanger(p.sac, creerHasard(deriverGraine(p.graine, p.historique.length)));
    coupJoue = { type: 'echange', lettres: [...coup.lettres] };
    p.passesConsecutives++;
  } else {
    tirage = [];
    coupJoue = { type: 'passe' };
    p.passesConsecutives++;
  }

  const tour: Tour = { joueur: ij, chevaletAvant, coup: coupJoue, tirage, scoreApres: joueur.score };
  p.historique.push(tour);

  const aFini = coup.type === 'pose' && joueur.chevalet.length === 0 && p.sac.length === 0;
  if (aFini || p.passesConsecutives >= regles.passesFin) {
    terminer(p, aFini ? ij : -1, valeurs, maintenant);
  } else {
    p.tour = (ij + 1) % p.joueurs.length;
  }
  return p;
}

/** Ajustements de fin : chacun perd la valeur de ses lettres ; celui qui a fini gagne celle des autres (si la règle le dit). */
function terminer(p: Partie, finisseur: number, valeurs: TableValeurs, maintenant?: string): void {
  const ajustements = p.joueurs.map((j) => 0 - valeurChevalet(j.chevalet, valeurs) || 0);
  if (finisseur >= 0 && p.regles.finBonusAdverse) {
    ajustements[finisseur] -= ajustements.reduce((s, a, i) => (i === finisseur ? s : s + a), 0);
  }
  p.joueurs.forEach((j, i) => (j.score += ajustements[i]));
  p.ajustementsFin = ajustements;
  p.terminee = true;
  p.fin = maintenant ?? new Date().toISOString();
}

/**
 * Rejoue une partie depuis le début : mêmes règles, joueurs, graine et coups → exactement la même partie.
 * Pour revoir une partie jusqu'au tour k : rejouer(…, coups.slice(0, k)).
 */
export function rejouer(
  regles: Regles,
  joueurs: JoueurInitial[],
  graine: number,
  coups: Coup[],
  meta: MetaPartie = {},
  maintenant?: string,
): Partie {
  let p = nouvellePartie(regles, joueurs, graine, meta);
  for (const c of coups) p = jouerCoup(p, c, maintenant);
  return p;
}

/** Rejoue une partie existante à partir de son historique (même id, même début, même fin). */
export function rejouerPartie(partie: Partie, nombreTours = partie.historique.length): Partie {
  const joueurs = partie.joueurs.map((j) => ({
    nom: j.nom,
    ordinateur: j.ordinateur,
    ...(j.niveau !== undefined ? { niveau: j.niveau } : {}),
  }));
  return rejouer(
    partie.regles,
    joueurs,
    partie.graine,
    partie.historique.slice(0, nombreTours).map((t) => t.coup),
    { id: partie.id, debut: partie.debut },
    partie.fin,
  );
}
