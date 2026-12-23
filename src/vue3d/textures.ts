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

const cacheTuiles = new Map<string, { carte: THREE.Texture; normale: THREE.Texture }>();
let boisTuile: HTMLImageElement | null = null;
/** Image du bois des tuiles (érable), à donner avant de fabriquer les faces. */
export function definirBoisTuile(img: HTMLImageElement) {
  boisTuile = img;
  cacheTuiles.clear();
}
export const VARIANTES_TUILE = 6;

/** Carte de normales à partir d'une carte de hauteur (gris, 255 = haut). */
function normalesDepuisHauteur(h: CanvasRenderingContext2D, T: number, force: number) {
  const src = h.getImageData(0, 0, T, T).data;
  const [c, ctx] = toile(T);
  const out = ctx.createImageData(T, T);
  const H = (x: number, y: number) => src[((Math.min(T - 1, Math.max(0, y)) * T + Math.min(T - 1, Math.max(0, x))) << 2)] / 255;
  for (let y = 0; y < T; y++)
    for (let x = 0; x < T; x++) {
      const dx = (H(x + 1, y) - H(x - 1, y)) * force;
      const dy = (H(x, y + 1) - H(x, y - 1)) * force;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * T + x) << 2;
      out.data[i] = ((-dx / l) * 0.5 + 0.5) * 255;
      out.data[i + 1] = ((dy / l) * 0.5 + 0.5) * 255; // convention OpenGL, texture non retournée (glTF)
      out.data[i + 2] = ((1 / l) * 0.5 + 0.5) * 255;
      out.data[i + 3] = 255;
    }
  ctx.putImageData(out, 0, 0);
  return c;
}

/** Face d'une tuile en érable : lettre gravée et encrée, valeur. lettre '' = tuile blanche (joker).
 *  variante : quel morceau du bois (chaque tuile a son propre veinage). */
export function textureTuile(lettre: string, valeur: number, joker = false, variante = 0, anisotropie = 8) {
  const cle = `${lettre}|${valeur}|${joker}|${variante}`;
  const deja = cacheTuiles.get(cle);
  if (deja) return deja;
  const T = 512;
  const [c, ctx] = toile(T);
  if (boisTuile) {
    // un carré du placage, décalé et parfois tourné selon la variante
    const w = boisTuile.width * 0.42;
    const sx = ((variante * 0.37) % 0.58) * boisTuile.width;
    const sy = ((variante * 0.61) % 0.58) * boisTuile.height;
    ctx.save();
    if (variante % 2) {
      ctx.translate(T, 0);
      ctx.rotate(Math.PI / 2);
    }
    ctx.drawImage(boisTuile, sx, sy, w, w, 0, 0, T, T);
    ctx.restore();
    // éclaircit légèrement : érable verni
    ctx.fillStyle = 'rgba(255,244,220,0.18)';
    ctx.fillRect(0, 0, T, T);
  } else {
    ctx.fillStyle = '#e9d9b8';
    ctx.fillRect(0, 0, T, T);
  }
  // hauteur : blanc = surface, sombre = gravure
  const [, hctx] = toile(T);
  hctx.fillStyle = '#fff';
  hctx.fillRect(0, 0, T, T);
  const dessiner = (g: CanvasRenderingContext2D, couleur: string) => {
    g.fillStyle = couleur;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    if (lettre) {
      g.font = `800 ${T * 0.6}px ${POLICE_TUILE}`;
      g.fillText(lettre, T * 0.47, T * 0.75);
    }
    if (!joker && valeur > 0) {
      g.font = `700 ${T * 0.19}px ${POLICE_TUILE}`;
      g.textAlign = 'right';
      g.fillText(String(valeur), T * 0.9, T * 0.89);
    }
  };
  hctx.filter = 'blur(2.5px)';
  dessiner(hctx, '#000');
  hctx.filter = 'none';
  // encre dans la gravure : un peu irrégulière, plus claire sur les bords
  ctx.save();
  ctx.globalAlpha = 0.92;
  dessiner(ctx, joker ? '#7a4a20' : '#231710');
  ctx.restore();
  // usure légère et grain
  bruitGrain(ctx, T, T, 6, (lettre.charCodeAt(0) || 3) + variante * 17);
  const carte = new THREE.CanvasTexture(c);
  carte.colorSpace = THREE.SRGBColorSpace;
  carte.anisotropy = anisotropie;
  carte.flipY = false; // UV glTF
  const normale = new THREE.CanvasTexture(normalesDepuisHauteur(hctx, T, 3.2));
  normale.flipY = false;
  normale.anisotropy = anisotropie;
  const res = { carte, normale };
  cacheTuiles.set(cle, res);
  return res;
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
export function texturePlateau(regles: Regles, anisotropie = 8) {
  const n = regles.taille;
  const pc = Math.max(96, Math.min(256, Math.floor(4096 / n))); // pixels par case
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
        ctx.font = `700 ${pc * (lignes[0].length > 4 ? 0.155 : 0.2)}px ${POLICE_UI}`;
        ctx.fillText(lignes[0], x + w / 2, y + w * 0.32);
        ctx.font = `800 ${pc * 0.34}px ${POLICE_TUILE}`;
        ctx.fillText(lignes[1], x + w / 2, y + w * 0.68);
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
