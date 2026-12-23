// Corrections du dictionnaire partagées par tous les joueurs (serveur /api), appliquées au moteur.
import * as moteur from '../moteur/client';

export interface EtatCorrections {
  ajoutes: string[];
  retires: string[];
  version: number;
}

let dernier: EtatCorrections = { ajoutes: [], retires: [], version: -1 };

async function appliquer(e: EtatCorrections) {
  dernier = e;
  await moteur.ajuster({ ajoutes: e.ajoutes, retires: e.retires });
}

/** Récupère les corrections et les donne au moteur (sans serveur : on continue avec le dictionnaire seul). */
export async function chargerCorrections() {
  try {
    const r = await fetch('/api/mots', { cache: 'no-store' });
    if (r.ok) await appliquer((await r.json()) as EtatCorrections);
  } catch {
    /* hors ligne : dictionnaire seul */
  }
  return dernier;
}

/** Un joueur ajoute ou retire un mot, pour tout le monde. */
export async function corriger(mot: string, action: 'ajouter' | 'retirer', joueur: string, raison = '') {
  const r = await fetch('/api/mots', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mot, action, joueur, raison }),
  });
  const corps = await r.json();
  if (!r.ok) throw new Error(corps.erreur ?? 'erreur du serveur');
  await appliquer(corps as EtatCorrections);
  return dernier;
}

/** Définition : recherche dans le Wiktionnaire (la recherche retrouve les accents et les formes conjuguées). */
export const definition = (mot: string) => `https://fr.wiktionary.org/w/index.php?search=${encodeURIComponent(mot.toLowerCase())}`;
