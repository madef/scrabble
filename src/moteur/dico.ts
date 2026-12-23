// Dictionnaire : DAWG binaire produit par outils/construire-dico.mjs (voir le format dans ce script).
//
// Un « nœud » est l'index de sa première arête dans le tableau (0 = nœud sans fils).
// Une « arête » est un mot de 32 bits : lettre (bits 0-4), fin de mot (bit 5),
// dernière arête du nœud (bit 6), nœud fils (bits 7-31).

export const SIGNATURE_DICO = 0x47574144;

export const MASQUE_LETTRE = 31;
export const BIT_FIN = 32;
export const BIT_DERNIERE = 64;
export const DECALAGE_FILS = 7;

export class Dictionnaire {
  /** Arêtes brutes, accessibles directement pour le générateur (boucles serrées). */
  readonly aretes: Uint32Array;
  /** Nœud racine. */
  readonly racine: number;
  /** Nombre de mots annoncé par le fichier. */
  readonly nombreMots: number;

  constructor(tampon: ArrayBuffer | Uint32Array) {
    const a = tampon instanceof Uint32Array ? tampon : new Uint32Array(tampon);
    if (a.length < 4 || a[0] !== SIGNATURE_DICO) throw new Error('fichier de dictionnaire invalide');
    if (a[1] !== 1) throw new Error(`version de dictionnaire inconnue : ${a[1]}`);
    this.aretes = a;
    this.nombreMots = a[2];
    this.racine = a[3];
  }

  /** Arête de lettre l (0-25) partant du nœud, ou -1. */
  arete(noeud: number, l: number): number {
    if (noeud === 0) return -1;
    const a = this.aretes;
    for (let i = noeud; ; i++) {
      const e = a[i];
      const le = e & MASQUE_LETTRE;
      if (le === l) return e;
      if (le > l || e & BIT_DERNIERE) return -1;
    }
  }

  /** Nœud atteint en suivant le mot depuis `depart` (racine par défaut), et si le chemin finit un mot. null si impossible. */
  suivre(mot: string, depart = this.racine): { noeud: number; fin: boolean } | null {
    let noeud = depart;
    let fin = false;
    for (let i = 0; i < mot.length; i++) {
      const l = mot.charCodeAt(i) - 65;
      if (l < 0 || l > 25) return null;
      const e = this.arete(noeud, l);
      if (e < 0) return null;
      fin = (e & BIT_FIN) !== 0;
      noeud = e >>> DECALAGE_FILS;
    }
    return { noeud, fin };
  }

  contient(mot: string): boolean {
    if (mot.length === 0) return false;
    const r = this.suivre(mot.toUpperCase());
    return r !== null && r.fin;
  }

  /** Arêtes d'un nœud (pratique, mais plus lent que de parcourir `aretes` directement). */
  *aretesDe(noeud: number): Generator<{ lettre: number; fin: boolean; fils: number }> {
    if (noeud === 0) return;
    for (let i = noeud; ; i++) {
      const e = this.aretes[i];
      yield { lettre: e & MASQUE_LETTRE, fin: (e & BIT_FIN) !== 0, fils: e >>> DECALAGE_FILS };
      if (e & BIT_DERNIERE) break;
    }
  }
}

/** Charge le dictionnaire depuis une URL (fetch → ArrayBuffer, aucune analyse). */
export async function chargerDictionnaire(url: string): Promise<Dictionnaire> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`dictionnaire introuvable (${r.status}) : ${url}`);
  return new Dictionnaire(await r.arrayBuffer());
}
