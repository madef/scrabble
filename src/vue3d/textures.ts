// Textures dessinées à la volée (canvas) : faces des tuiles et surface de jeu du plateau.
import * as THREE from 'three';
import type { Bonus, Regles } from '../moteur/regles';

export const COULEURS_BONUS: Record<Exclude<Bonus, ''>, { fond: string; texte: string; nom: string }> = {
  M3: { fond: '#5d3f6c', texte: '#ecd08a', nom: 'MOT\n×3' },
  M2: { fond: '#b3623f', texte: '#fbeee2', nom: 'MOT\n×2' },
  L3: { fond: '#c98f3e', texte: '#2b2010', nom: 'LETTRE\n×3' },
  L2: { fond: '#7e9f86', texte: '#f2f0e6', nom: 'LETTRE\n×2' },
};
const FOND_CASE = '#2f4539';
export const POLICE_TUILE = '"Fraunces", Georgia, serif';
export const POLICE_UI = '"Inter", system-ui, sans-serif';

function toile(l: number, h = l): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = l;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function bruitGrain(ctx: CanvasRenderingContext2D, l: number, h: number, force: number, graine = 1) {
  const img = ctx.getImageData(0, 0, l, h);
  let s = graine * 9301 + 49297;
  for (let i = 0; i < img.data.length; i += 4) {
    s = (s * 9301 + 49297) % 233280;
    const n = (s / 233280 - 0.5) * force;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

/** Toutes les faces de tuiles sur une seule image (atlas) : une seule texture envoyée à la carte graphique,
 *  ce qui reste léger sur téléphone. Ivoire, lettres noires, valeur en bas à droite. */
export interface AtlasTuiles {
  carte: THREE.Texture;
  normale: THREE.Texture;
  colonnes: number;
  lignes: number;
  /** case de l'atlas pour une lettre ; joker = lettre choisie pour un joker ('' = joker pas encore choisi) */
  cellule(lettre: string, joker: boolean): [number, number];
}
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const IVOIRE = '#f3ead6';

export function atlasTuiles(valeur: (l: string) => number, leger: boolean, anisotropie = 8): AtlasTuiles {
  const colonnes = 8;
  const lignes = 7; // 26 lettres, 26 lettres de joker, 1 joker vierge
  const T = leger ? 192 : 256;
  const [c, ctx] = toile(T * colonnes, T * lignes);
  const [, hctx] = toile(T * colonnes, T * lignes);
  ctx.fillStyle = IVOIRE;
  ctx.fillRect(0, 0, c.width, c.height);
  hctx.fillStyle = '#fff';
  hctx.fillRect(0, 0, c.width, c.height);
  // léger dégradé et grain : l'ivoire n'est jamais parfaitement uni
  bruitGrain(ctx, c.width, c.height, 5, 3);
  const dessiner = (i: number, lettre: string, val: number, couleur: string) => {
    const x0 = (i % colonnes) * T;
    const y0 = Math.floor(i / colonnes) * T;
    for (const [g, coul] of [[ctx, couleur], [hctx, '#000']] as const) {
      g.fillStyle = coul;
      g.textBaseline = 'alphabetic';
      g.textAlign = 'center';
      if (lettre) {
        const taille = 'MW'.includes(lettre) ? 0.56 : 0.62;
        g.font = `700 ${T * taille}px ${POLICE_UI}`;
        g.fillText(lettre, x0 + T * 0.47, y0 + T * 0.72);
      }
      if (val > 0) {
        g.font = `700 ${T * 0.24}px ${POLICE_UI}`;
        g.textAlign = 'right';
        g.fillText(String(val), x0 + T * 0.9, y0 + T * 0.9);
      }
    }
  };
  for (let i = 0; i < 26; i++) dessiner(i, ALPHABET[i], valeur(ALPHABET[i]), '#16120e');
  for (let i = 0; i < 26; i++) dessiner(26 + i, ALPHABET[i], 0, '#8a2a18'); // joker : lettre en rouge sombre, sans valeur
  // relief : on floute la gravure pour des bords adoucis
  const [h2, h2ctx] = toile(c.width, c.height);
  h2ctx.filter = 'blur(2px)';
  h2ctx.drawImage(hctx.canvas, 0, 0);
  const carte = new THREE.CanvasTexture(c);
  carte.colorSpace = THREE.SRGBColorSpace;
  carte.anisotropy = anisotropie;
  carte.flipY = false; // UV glTF
  const normale = new THREE.CanvasTexture(normalesDepuisHauteur(h2ctx, c.width, c.height, 2.6));
  normale.flipY = false;
  normale.anisotropy = anisotropie;
  void h2;
  return {
    carte,
    normale,
    colonnes,
    lignes,
    cellule(lettre, joker) {
      if (joker && !lettre) return [52 % colonnes, Math.floor(52 / colonnes)];
      const i = Math.max(0, ALPHABET.indexOf(lettre)) + (joker ? 26 : 0);
      return [i % colonnes, Math.floor(i / colonnes)];
    },
  };
}

/** Carte de normales à partir d'une carte de hauteur (gris, 255 = haut). */
function normalesDepuisHauteur(h: CanvasRenderingContext2D, L: number, Ht: number, force: number) {
  const src = h.getImageData(0, 0, L, Ht).data;
  const [c, ctx] = toile(L, Ht);
  const out = ctx.createImageData(L, Ht);
  const H = (x: number, y: number) => src[((Math.min(Ht - 1, Math.max(0, y)) * L + Math.min(L - 1, Math.max(0, x))) << 2)] / 255;
  for (let y = 0; y < Ht; y++)
    for (let x = 0; x < L; x++) {
      const dx = (H(x + 1, y) - H(x - 1, y)) * force;
      const dy = (H(x, y + 1) - H(x, y - 1)) * force;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * L + x) << 2;
      out.data[i] = ((-dx / l) * 0.5 + 0.5) * 255;
      out.data[i + 1] = ((dy / l) * 0.5 + 0.5) * 255;
      out.data[i + 2] = ((1 / l) * 0.5 + 0.5) * 255;
      out.data[i + 3] = 255;
    }
  ctx.putImageData(out, 0, 0);
  return c;
}

/** Ombre de contact douce (posée sous chaque tuile). */
let ombreContact: THREE.Texture | null = null;
export function textureOmbreContact() {
  if (ombreContact) return ombreContact;
  const T = 128;
  const [c, ctx] = toile(T);
  ctx.filter = 'blur(10px)';
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.roundRect(T * 0.2, T * 0.2, T * 0.6, T * 0.6, T * 0.08);
  ctx.fill();
  ombreContact = new THREE.CanvasTexture(c);
  return ombreContact;
}

/** Surface de jeu : cases, rainures, cases bonus et leurs étiquettes. Renvoie carte + relief. */
export function texturePlateau(regles: Regles, anisotropie = 8, leger = false) {
  const n = regles.taille;
  const pc = Math.max(64, Math.min(leger ? 136 : 256, Math.floor((leger ? 2048 : 4096) / n))); // pixels par case
  const T = pc * n;
  const [c, ctx] = toile(T);
  const [r, rctx] = toile(T);
  ctx.fillStyle = '#1a2620'; // fond des rainures
  ctx.fillRect(0, 0, T, T);
  rctx.fillStyle = '#000';
  rctx.fillRect(0, 0, T, T);
  const marge = pc * 0.045;
  for (let l = 0; l < n; l++) {
    for (let col = 0; col < n; col++) {
      const b = regles.bonus[l]?.[col] ?? '';
      const x = col * pc + marge;
      const y = l * pc + marge;
      const w = pc - 2 * marge;
      ctx.fillStyle = b ? COULEURS_BONUS[b].fond : FOND_CASE;
      arrondi(ctx, x, y, w, w, pc * 0.06);
      ctx.fill();
      rctx.fillStyle = '#fff';
      arrondi(rctx, x, y, w, w, pc * 0.06);
      rctx.fill();
      if (b) {
        const info = COULEURS_BONUS[b];
        ctx.fillStyle = info.texte;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const lignes = info.nom.split('\n');
        ctx.font = `700 ${pc * (lignes[0].length > 4 ? 0.19 : 0.24)}px ${POLICE_UI}`;
        ctx.fillText(lignes[0], x + w / 2, y + w * 0.28);
        ctx.font = `800 ${pc * 0.4}px ${POLICE_TUILE}`;
        ctx.fillText(lignes[1], x + w / 2, y + w * 0.7);
      }
      if (l === regles.depart[0] && col === regles.depart[1]) {
        rosace(ctx, x + w / 2, y + w / 2, w * (b ? 0.1 : 0.32), b ? COULEURS_BONUS[b].texte : '#d9b45f', !!b);
      }
    }
  }
  bruitGrain(ctx, T, T, 10, 7);
  const carte = new THREE.CanvasTexture(c);
  carte.colorSpace = THREE.SRGBColorSpace;
  carte.anisotropy = anisotropie;
  rctx.filter = 'blur(2px)';
  rctx.drawImage(r, 0, 0);
  const relief = new THREE.CanvasTexture(r);
  relief.anisotropy = anisotropie;
  return { carte, relief };
}

function arrondi(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, ra: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, ra);
}

function rosace(ctx: CanvasRenderingContext2D, cx: number, cy: number, ra: number, couleur: string, coin: boolean) {
  ctx.save();
  ctx.fillStyle = couleur;
  if (coin) {
    // petit losange discret en haut de la case
    cy -= ra * 3.3;
  }
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8 - Math.PI / 2;
    const rr = i % 2 === 0 ? ra : ra * 0.42;
    ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Nappe : lin sombre, légèrement texturé. */
export function textureNappe() {
  const T = 512;
  const [c, ctx] = toile(T);
  ctx.fillStyle = '#2e3a36';
  ctx.fillRect(0, 0, T, T);
  for (let i = 0; i < T; i += 2) {
    ctx.fillStyle = `rgba(255,255,255,${0.015 + ((i * 7919) % 13) / 900})`;
    ctx.fillRect(0, i, T, 1);
    ctx.fillStyle = `rgba(0,0,0,${0.02 + ((i * 104729) % 11) / 800})`;
    ctx.fillRect(i, 0, 1, T);
  }
  bruitGrain(ctx, T, T, 12, 11);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(10, 10);
  return t;
}

/** Feutrine de table de jeu : fibres fines et légères irrégularités (couleur neutre, teintée par le matériau). */
export function textureFeutre() {
  const T = 512;
  const [c, ctx] = toile(T);
  const img = ctx.createImageData(T, T);
  let graine = 12345;
  const hasard = () => ((graine = (graine * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  // bruit de valeur doux (taches) + grain fin (fibres)
  const doux = new Float32Array(33 * 33).map(() => hasard());
  const lisse = (x: number, y: number) => {
    const gx = (x / T) * 32, gy = (y / T) * 32;
    const x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0;
    const v = (a: number, b: number) => doux[(b % 32) * 33 + (a % 32)];
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    return (v(x0, y0) * (1 - sx) + v(x0 + 1, y0) * sx) * (1 - sy) + (v(x0, y0 + 1) * (1 - sx) + v(x0 + 1, y0 + 1) * sx) * sy;
  };
  const hauteur = new Float32Array(T * T);
  for (let y = 0; y < T; y++)
    for (let x = 0; x < T; x++) {
      const h = 0.75 + 0.12 * lisse(x, y) + 0.13 * hasard();
      hauteur[y * T + x] = h;
      const i = (y * T + x) * 4;
      const v = Math.round(220 + 35 * (h - 0.75) * 2);
      img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.min(255, v);
      img.data[i + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  const couleur = new THREE.CanvasTexture(c);
  couleur.colorSpace = THREE.SRGBColorSpace;
  const [n, nctx] = toile(T);
  const ni = nctx.createImageData(T, T);
  const H = (x: number, y: number) => hauteur[((y + T) % T) * T + ((x + T) % T)];
  for (let y = 0; y < T; y++)
    for (let x = 0; x < T; x++) {
      const dx = (H(x + 1, y) - H(x - 1, y)) * 3, dy = (H(x, y + 1) - H(x, y - 1)) * 3;
      const l = Math.hypot(dx, dy, 1), i = (y * T + x) * 4;
      ni.data[i] = (-dx / l * 0.5 + 0.5) * 255;
      ni.data[i + 1] = (dy / l * 0.5 + 0.5) * 255;
      ni.data[i + 2] = (1 / l * 0.5 + 0.5) * 255;
      ni.data[i + 3] = 255;
    }
  nctx.putImageData(ni, 0, 0);
  const relief = new THREE.CanvasTexture(n);
  for (const t of [couleur, relief]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(10, 8);
  }
  return { couleur, relief };
}
