// API côté page du moteur : tout passe par un Web Worker (le dictionnaire et le générateur n'encombrent pas la page).
import { fichier } from '../version';
import type { Requete, Reponse, Resultats } from './protocole';
import type { Coup, Partie, Pose, Verification } from './types';

type SansId<T> = T extends unknown ? Omit<T, 'id'> : never;

let travailleur: Worker | null = null;
let prochainId = 1;
const enAttente = new Map<number, { resoudre: (v: unknown) => void; rejeter: (e: Error) => void }>();
let initialisation: Promise<void> | null = null;

function demarrer(): Worker {
  if (travailleur) return travailleur;
  const w = new Worker(new URL('./travailleur.ts', import.meta.url), { type: 'module' });
  w.onmessage = (ev: MessageEvent<Reponse>) => {
    const r = ev.data;
    const attente = enAttente.get(r.id);
    if (!attente) return;
    enAttente.delete(r.id);
    if (r.ok) attente.resoudre(r.resultat);
    else attente.rejeter(new Error(r.erreur));
  };
  w.onerror = (ev) => {
    const erreur = new Error(`moteur : ${ev.message || 'erreur du worker'}`);
    for (const a of enAttente.values()) a.rejeter(erreur);
    enAttente.clear();
  };
  travailleur = w;
  return w;
}

function envoyer<K extends Requete['type']>(requete: SansId<Extract<Requete, { type: K }>>): Promise<Resultats[K]> {
  const w = demarrer();
  const id = prochainId++;
  return new Promise<Resultats[K]>((resoudre, rejeter) => {
    enAttente.set(id, { resoudre: resoudre as (v: unknown) => void, rejeter });
    w.postMessage({ ...requete, id });
  });
}

/**
 * Démarre le worker et charge le dictionnaire (à appeler une fois au lancement ; les autres appels l'attendent).
 * url : adresse de mots.bin, par défaut `${BASE_URL}dico/mots.bin`, résolue par rapport à la page.
 */
export function init(url?: string): Promise<void> {
  if (!initialisation || url) {
    const adresse = new URL(url ?? fichier('dico/mots.bin'), location.href).href;
    const courants = new URL(fichier('dico/courants.bin'), location.href).href;
    const faciles = new URL(fichier('dico/faciles.bin'), location.href).href;
    initialisation = envoyer<'init'>({ type: 'init', url: adresse, urlCourants: courants, urlFaciles: faciles }).then(() => undefined);
    initialisation.catch(() => (initialisation = null));
  }
  return initialisation;
}

async function pret(): Promise<void> {
  await (initialisation ?? init());
}

/** Vérifie une pose du joueur au trait (règles, dictionnaire, points). */
export async function verifier(partie: Partie, poses: Pose[]): Promise<Verification> {
  await pret();
  return envoyer<'verifier'>({ type: 'verifier', partie, poses });
}

/** Coup de l'ordinateur pour le joueur au trait (niveau : celui du joueur si absent). Reproductible pour une même partie. */
export async function coupOrdinateur(partie: Partie, niveau?: number): Promise<Coup> {
  await pret();
  return envoyer<'ordinateur'>(niveau === undefined ? { type: 'ordinateur', partie } : { type: 'ordinateur', partie, niveau });
}

/** Les n meilleurs coups (par points) du joueur au trait. */
export async function meilleurs(partie: Partie, n: number, courants = false): Promise<Extract<Coup, { type: 'pose' }>[]> {
  await pret();
  return envoyer<'meilleurs'>({ type: 'meilleurs', partie, n, courants });
}

/** Le mot est-il dans le dictionnaire ? */
export async function contient(mot: string): Promise<boolean> {
  await pret();
  return envoyer<'contient'>({ type: 'contient', mot });
}

/** Mots ajoutés ou retirés par les joueurs (partagés par le serveur). */
export async function ajuster(ajustements: { ajoutes: string[]; retires: string[] }): Promise<void> {
  await pret();
  await envoyer<'ajustements'>({ type: 'ajustements', ajustements });
}

/** D'où vient un mot (dictionnaire, courant, ajouté, retiré) : pour la page d'administration. */
export async function statut(mot: string) {
  await pret();
  return envoyer<'statut'>({ type: 'statut', mot });
}

/** Idées pour le joueur au trait (mode débutant). */
export async function idees(partie: Partie) {
  await pret();
  return envoyer<'idees'>({ type: 'idees', partie });
}

/** Arrête le worker (les promesses en cours sont rejetées). */
export function arreter(): void {
  travailleur?.terminate();
  travailleur = null;
  initialisation = null;
  for (const a of enAttente.values()) a.rejeter(new Error('moteur arrêté'));
  enAttente.clear();
}
