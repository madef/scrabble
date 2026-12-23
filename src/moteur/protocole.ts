// Messages échangés entre la page (client.ts) et le Web Worker (travailleur.ts).
import type { Coup, Partie, Pose, Verification } from './types';

export type Requete =
  | { id: number; type: 'init'; url?: string }
  | { id: number; type: 'verifier'; partie: Partie; poses: Pose[] }
  /** niveau absent : celui du joueur au trait (1 par défaut) */
  | { id: number; type: 'ordinateur'; partie: Partie; niveau?: number }
  | { id: number; type: 'meilleurs'; partie: Partie; n: number }
  | { id: number; type: 'contient'; mot: string };

export interface Resultats {
  init: { nombreMots: number };
  verifier: Verification;
  ordinateur: Coup;
  meilleurs: Extract<Coup, { type: 'pose' }>[];
  contient: boolean;
}

export type Reponse =
  | { id: number; ok: true; resultat: Resultats[keyof Resultats] }
  | { id: number; ok: false; erreur: string };
