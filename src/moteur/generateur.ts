// Génération de tous les coups légaux (algorithme d'Appel et Jacobson sur le DAWG).
//
// Pour chaque sens, on travaille sur une « vue » de la grille où le mot principal est horizontal
// (la vue verticale est la grille transposée). Pour chaque ligne de la vue :
//   - ancres : cases vides voisines d'une lettre (ou case de départ si la grille est vide) ;
//   - contrôles transversaux : pour chaque case vide, masque des lettres qui y forment un mot vertical valide ;
//   - partie gauche (lettres du chevalet sur les cases non-ancres à gauche de l'ancre, ou lettres déjà posées),
//     puis extension à droite à travers l'ancre.
// Les points sont calculés par evaluerPose (même calcul que verifierPose).
import { BIT_DERNIERE, BIT_FIN, DECALAGE_FILS, MASQUE_LETTRE, type Dictionnaire } from './dico';
import { evaluerPose, grilleEstVide, JOKER, tableValeurs } from './partie';
import type { Regles } from './regles';
import type { Grille, Pose } from './types';

export interface CoupGenere {
  poses: Pose[];
  points: number;
  primeTout: boolean;
}

const TOUTES = (1 << 26) - 1;
const VIDE = -1;

/** Tous les coups légaux (poses) pour ce chevalet sur cette grille. Chaque coup n'apparaît qu'une fois. */
export function genererCoups(grille: Grille, chevalet: string[], regles: Regles, dico: Dictionnaire): CoupGenere[] {
  const n = regles.taille;
  const aretes = dico.aretes;
  const racine = dico.racine;
  const valeurs = tableValeurs(regles);
  const resultats: CoupGenere[] = [];
  const vide = grilleEstVide(grille);

  // chevalet en compteurs : 0-25 lettres, 26 joker
  const sac = new Int8Array(27);
  let tailleChevalet = 0;
  for (const l of chevalet) {
    if (l === JOKER) sac[26]++;
    else {
      const k = l.charCodeAt(0) - 65;
      if (k < 0 || k > 25) continue;
      sac[k]++;
    }
    tailleChevalet++;
  }
  if (tailleChevalet === 0) return resultats;

  const plateau = new Int8Array(n * n).fill(VIDE);
  for (let l = 0; l < n; l++) {
    for (let c = 0; c < n; c++) {
      const k = grille[l][c];
      if (k) plateau[l * n + c] = k.lettre.charCodeAt(0) - 65;
    }
  }

  const arete = (noeud: number, l: number): number => {
    if (noeud === 0) return -1;
    for (let i = noeud; ; i++) {
      const e = aretes[i];
      const le = e & MASQUE_LETTRE;
      if (le === l) return e;
      if (le > l || e & BIT_DERNIERE) return -1;
    }
  };

  const vue = new Int8Array(n * n);
  const croix = new Int32Array(n * n);
  const ancres = new Uint8Array(n * n);

  // état de la recherche (une ligne, une ancre à la fois)
  let transpose = false;
  let ligne = 0;
  let ancre = 0;
  const gaucheL = new Int8Array(n);
  const gaucheJ = new Uint8Array(n);
  let nbGauche = 0;
  const droiteC = new Int8Array(n);
  const droiteL = new Int8Array(n);
  const droiteJ = new Uint8Array(n);
  let nbDroite = 0;
  let debutMot = 0;

  const enregistrer = (finMot: number): void => {
    const total = nbGauche + nbDroite;
    if (total === 0 || finMot - debutMot < 2) return;
    if (vide && total < 2) return;
    const poses: Pose[] = [];
    const ajouter = (col: number, l: number, j: number) => {
      const lettre = String.fromCharCode(65 + l);
      poses.push(
        transpose
          ? { ligne: col, colonne: ligne, lettre, joker: j === 1 }
          : { ligne, colonne: col, lettre, joker: j === 1 },
      );
    };
    for (let i = 0; i < nbGauche; i++) ajouter(ancre - nbGauche + i, gaucheL[i], gaucheJ[i]);
    for (let i = 0; i < nbDroite; i++) ajouter(droiteC[i], droiteL[i], droiteJ[i]);
    if (transpose && total === 1) {
      // une seule lettre posée : déjà trouvée dans le sens horizontal si elle y forme un mot
      const p = poses[0];
      const g = p.colonne > 0 && plateau[p.ligne * n + p.colonne - 1] !== VIDE;
      const d = p.colonne < n - 1 && plateau[p.ligne * n + p.colonne + 1] !== VIDE;
      if (g || d) return;
    }
    const ev = evaluerPose(grille, regles, poses, false, valeurs);
    resultats.push({ poses, points: ev.points, primeTout: ev.primeTout });
  };

  const etendreDroite = (noeud: number, col: number, fin: boolean): void => {
    const base = ligne * n;
    if (col < n && vue[base + col] !== VIDE) {
      const e = arete(noeud, vue[base + col]);
      if (e < 0) return;
      etendreDroite(e >>> DECALAGE_FILS, col + 1, (e & BIT_FIN) !== 0);
      return;
    }
    if (fin && col > ancre) enregistrer(col);
    if (col >= n || noeud === 0) return;
    const masque = croix[base + col];
    if (masque === 0) return;
    for (let i = noeud; ; i++) {
      const e = aretes[i];
      const l = e & MASQUE_LETTRE;
      if (masque & (1 << l)) {
        const fils = e >>> DECALAGE_FILS;
        const finE = (e & BIT_FIN) !== 0;
        droiteC[nbDroite] = col;
        droiteL[nbDroite] = l;
        if (sac[l] > 0) {
          sac[l]--;
          droiteJ[nbDroite++] = 0;
          etendreDroite(fils, col + 1, finE);
          nbDroite--;
          sac[l]++;
        }
        if (sac[26] > 0) {
          sac[26]--;
          droiteC[nbDroite] = col;
          droiteL[nbDroite] = l;
          droiteJ[nbDroite++] = 1;
          etendreDroite(fils, col + 1, finE);
          nbDroite--;
          sac[26]++;
        }
      }
      if (e & BIT_DERNIERE) break;
    }
  };

  const partieGauche = (noeud: number, limite: number): void => {
    debutMot = ancre - nbGauche;
    etendreDroite(noeud, ancre, false);
    if (limite === 0 || noeud === 0) return;
    for (let i = noeud; ; i++) {
      const e = aretes[i];
      const l = e & MASQUE_LETTRE;
      const fils = e >>> DECALAGE_FILS;
      gaucheL[nbGauche] = l;
      if (sac[l] > 0) {
        sac[l]--;
        gaucheJ[nbGauche++] = 0;
        partieGauche(fils, limite - 1);
        nbGauche--;
        sac[l]++;
      }
      if (sac[26] > 0) {
        sac[26]--;
        gaucheL[nbGauche] = l;
        gaucheJ[nbGauche++] = 1;
        partieGauche(fils, limite - 1);
        nbGauche--;
        sac[26]++;
      }
      if (e & BIT_DERNIERE) break;
    }
  };

  for (const t of [false, true]) {
    transpose = t;
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) vue[r * n + c] = t ? plateau[c * n + r] : plateau[r * n + c];

    // ancres et contrôles transversaux (verticaux dans la vue)
    ancres.fill(0);
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const i = r * n + c;
        if (vue[i] !== VIDE) {
          croix[i] = 0;
          continue;
        }
        const haut = r > 0 && vue[i - n] !== VIDE;
        const bas = r < n - 1 && vue[i + n] !== VIDE;
        const gauche = c > 0 && vue[i - 1] !== VIDE;
        const droite = c < n - 1 && vue[i + 1] !== VIDE;
        if (haut || bas || gauche || droite) ancres[i] = 1;
        if (!haut && !bas) {
          croix[i] = TOUTES;
          continue;
        }
        let rh = r;
        while (rh > 0 && vue[(rh - 1) * n + c] !== VIDE) rh--;
        let noeud = racine;
        let ok = true;
        for (let k = rh; k < r; k++) {
          const e = arete(noeud, vue[k * n + c]);
          if (e < 0) {
            ok = false;
            break;
          }
          noeud = e >>> DECALAGE_FILS;
        }
        let masque = 0;
        if (ok && noeud !== 0) {
          for (let j = noeud; ; j++) {
            const e = aretes[j];
            let fin = (e & BIT_FIN) !== 0;
            let m = e >>> DECALAGE_FILS;
            let valide = true;
            for (let k = r + 1; k < n && vue[k * n + c] !== VIDE; k++) {
              const e2 = arete(m, vue[k * n + c]);
              if (e2 < 0) {
                valide = false;
                break;
              }
              fin = (e2 & BIT_FIN) !== 0;
              m = e2 >>> DECALAGE_FILS;
            }
            if (valide && fin) masque |= 1 << (e & MASQUE_LETTRE);
            if (e & BIT_DERNIERE) break;
          }
        }
        croix[i] = masque;
      }
    }
    if (vide) {
      const [dl, dc] = regles.depart;
      const [r, c] = t ? [dc, dl] : [dl, dc];
      if (r >= 0 && c >= 0 && r < n && c < n) ancres[r * n + c] = 1;
    }

    for (let r = 0; r < n; r++) {
      ligne = r;
      for (let c = 0; c < n; c++) {
        const i = r * n + c;
        if (!ancres[i]) continue;
        ancre = c;
        nbGauche = 0;
        nbDroite = 0;
        if (c > 0 && vue[i - 1] !== VIDE) {
          // partie gauche imposée : les lettres déjà posées
          let d = c - 1;
          while (d > 0 && vue[r * n + d - 1] !== VIDE) d--;
          let noeud = racine;
          let ok = true;
          for (let k = d; k < c; k++) {
            const e = arete(noeud, vue[r * n + k]);
            if (e < 0) {
              ok = false;
              break;
            }
            noeud = e >>> DECALAGE_FILS;
          }
          if (!ok) continue;
          debutMot = d;
          etendreDroite(noeud, c, false);
        } else {
          let limite = 0;
          for (let k = c - 1; k >= 0 && vue[r * n + k] === VIDE && !ancres[r * n + k]; k--) limite++;
          partieGauche(racine, Math.min(limite, tailleChevalet - 1));
        }
      }
    }
  }
  return resultats;
}

/** Clé unique d'un coup (pour comparer ou dédoublonner). */
export function cleCoup(poses: Pose[]): string {
  return poses
    .map((p) => `${p.ligne},${p.colonne},${p.joker ? p.lettre.toLowerCase() : p.lettre}`)
    .sort()
    .join(';');
}
