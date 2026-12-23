// Construit public/dico/mots.bin à partir de outils/mots.txt : un DAWG (graphe de mots minimisé)
// rangé dans un Uint32Array, chargeable tel quel (fetch → ArrayBuffer → Uint32Array), sans analyse.
//
// Format (mots de 32 bits, petit-boutiste) :
//   [0] signature 0x47574144 (« DAWG »)
//   [1] version (1)
//   [2] nombre de mots
//   [3] index de la liste d'arêtes de la racine
//   [4…] listes d'arêtes. Un nœud = suite d'arêtes contiguës, triées par lettre :
//        bits 0-4  lettre (0 = A … 25 = Z)
//        bit  5    fin de mot (le chemin jusqu'à cette arête forme un mot)
//        bit  6    dernière arête du nœud
//        bits 7-31 index de la liste d'arêtes du nœud fils (0 = pas de fils)
//
// Construction : algorithme incrémental de Daciuk (mots triés), la fin de mot étant portée par l'arête.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ici = dirname(fileURLToPath(import.meta.url));
const source = process.argv[2] ?? join(ici, 'mots.txt');
const cible = process.argv[3] ?? join(ici, '..', 'public', 'dico', 'mots.bin');

const SIGNATURE = 0x47574144;
const ENTETE = 4;

const debut = Date.now();
const mots = readFileSync(source, 'utf8')
  .split(/\r?\n/)
  .map((m) => m.trim())
  .filter((m) => m.length > 0);

for (const m of mots) {
  if (!/^[A-Z]+$/.test(m)) throw new Error(`mot invalide : « ${m} »`);
}
mots.sort();

/** Nœud du trie en construction. enfants : lettre → arête { noeud, fin } (fin : un mot s'arrête sur cette arête). */
class Noeud {
  constructor() {
    this.enfants = new Map();
    this.id = -1;
  }
  signature() {
    let s = '';
    const lettres = [...this.enfants.keys()].sort((a, b) => a - b);
    for (const l of lettres) {
      const e = this.enfants.get(l);
      s += `${l}${e.fin ? '!' : ','}${e.noeud.id};`;
    }
    return s;
  }
}

const racine = new Noeud();
const registre = new Map();
let prochainId = 0;
/** chemin non encore minimisé : [parent, lettre, enfant] */
const nonVerifies = [];

function minimiser(jusqua) {
  for (let i = nonVerifies.length - 1; i >= jusqua; i--) {
    const [parent, lettre, enfant] = nonVerifies[i];
    const sig = enfant.signature();
    const existant = registre.get(sig);
    if (existant) {
      parent.enfants.get(lettre).noeud = existant;
    } else {
      enfant.id = prochainId++;
      registre.set(sig, enfant);
    }
    nonVerifies.pop();
  }
}

let precedent = '';
let nbMots = 0;
for (const mot of mots) {
  if (mot === precedent) continue;
  let commun = 0;
  const max = Math.min(mot.length, precedent.length);
  while (commun < max && mot[commun] === precedent[commun]) commun++;
  minimiser(commun);
  let noeud = nonVerifies.length === 0 ? racine : nonVerifies[nonVerifies.length - 1][2];
  let arete = null;
  for (let i = commun; i < mot.length; i++) {
    const n = new Noeud();
    const lettre = mot.charCodeAt(i) - 65;
    arete = { noeud: n, fin: false };
    noeud.enfants.set(lettre, arete);
    nonVerifies.push([noeud, lettre, n]);
    noeud = n;
  }
  if (arete === null) throw new Error(`préfixe en double : ${mot}`);
  arete.fin = true;
  precedent = mot;
  nbMots++;
}
minimiser(0);

// Rangement : chaque nœud distinct ayant des enfants reçoit une liste d'arêtes contiguë.
const position = new Map(); // nœud → index de sa première arête
const ordre = [];
let total = ENTETE;
const pile = [racine];
position.set(racine, total);
total += racine.enfants.size;
ordre.push(racine);
while (pile.length > 0) {
  const n = pile.pop();
  for (const { noeud: e } of n.enfants.values()) {
    if (e.enfants.size > 0 && !position.has(e)) {
      position.set(e, total);
      total += e.enfants.size;
      ordre.push(e);
      pile.push(e);
    }
  }
}
if (total >= 1 << 25) throw new Error('dictionnaire trop gros pour des index sur 25 bits');

const donnees = new Uint32Array(total);
donnees[0] = SIGNATURE;
donnees[1] = 1;
donnees[2] = nbMots;
donnees[3] = position.get(racine);
for (const n of ordre) {
  let i = position.get(n);
  const lettres = [...n.enfants.keys()].sort((a, b) => a - b);
  lettres.forEach((l, k) => {
    const e = n.enfants.get(l);
    const fils = e.noeud.enfants.size > 0 ? position.get(e.noeud) : 0;
    donnees[i++] =
      (l | (e.fin ? 1 << 5 : 0) | (k === lettres.length - 1 ? 1 << 6 : 0) | (fils << 7)) >>> 0;
  });
}

// Vérification : chaque mot doit être retrouvé.
function contient(mot) {
  let noeud = donnees[3];
  let fin = false;
  for (let i = 0; i < mot.length; i++) {
    if (noeud === 0) return false;
    const l = mot.charCodeAt(i) - 65;
    let trouve = false;
    for (let j = noeud; ; j++) {
      const a = donnees[j];
      if ((a & 31) === l) {
        trouve = true;
        fin = (a & 32) !== 0;
        noeud = a >>> 7;
        break;
      }
      if (a & 64) break;
    }
    if (!trouve) return false;
  }
  return fin;
}
for (const m of mots) if (!contient(m)) throw new Error(`mot perdu : ${m}`);

// Comptage des mots du graphe (doit égaler le nombre de mots distincts).
const memo = new Map();
function compter(noeud) {
  if (noeud === 0) return 0;
  const m = memo.get(noeud);
  if (m !== undefined) return m;
  let c = 0;
  for (let j = noeud; ; j++) {
    const a = donnees[j];
    if (a & 32) c++;
    c += compter(a >>> 7);
    if (a & 64) break;
  }
  memo.set(noeud, c);
  return c;
}
const compte = compter(donnees[3]);
if (compte !== nbMots) throw new Error(`le graphe contient ${compte} mots au lieu de ${nbMots}`);

mkdirSync(dirname(cible), { recursive: true });
writeFileSync(cible, new Uint8Array(donnees.buffer));
console.log(
  `${nbMots} mots, ${registre.size} nœuds, ${total - ENTETE} arêtes → ${cible} ` +
    `(${(donnees.byteLength / 1024 / 1024).toFixed(2)} Mo) en ${((Date.now() - debut) / 1000).toFixed(1)} s`,
);
