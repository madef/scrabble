// Messages échangés entre la page (client.ts) et le Web Worker (travailleur.ts).
import type { Coup, Partie, Pose, Verification } from './types';
import type { Ajustements } from './lexique';
import type { Idee } from './indices';

export type Requete =
  | { id: number; type: 'init'; url?: string; urlCourants?: string; urlFaciles?: string }
  | { id: number; type: 'verifier'; partie: Partie; poses: Pose[] }
  /** niveau absent : celui du joueur au trait (1 par défaut) */
  | { id: number; type: 'ordinateur'; partie: Partie; niveau?: number }
  /** courants : ne proposer que des mots courants (revue d'une partie de niveau débutant ou moyen) */
  | { id: number; type: 'meilleurs'; partie: Partie; n: number; courants?: boolean }
  | { id: number; type: 'contient'; mot: string }
  | { id: number; type: 'ajustements'; ajustements: Ajustements }
  | { id: number; type: 'statut'; mot: string }
  | { id: number; type: 'idees'; partie: Partie };

export interface Resultats {
  init: { nombreMots: number };
  verifier: Verification;
  ordinateur: Coup;
  meilleurs: Extract<Coup, { type: 'pose' }>[];
  contient: boolean;
  ajustements: true;
  idees: Idee[];
  statut: { dictionnaire: boolean; courant: boolean; facile: boolean; ajoute: boolean; retire: boolean; accepte: boolean };
}

export type Reponse =
  | { id: number; ok: true; resultat: Resultats[keyof Resultats] }
  | { id: number; ok: false; erreur: string };
