// Parties à deux par lien, sans compte : le serveur arbitre, le navigateur garde le jeton secret de son joueur.
import type { Coup, Partie } from '../moteur/types';

export interface Salle {
  id: string;
  jeton: string;
}
export interface Vue {
  partie: Partie;
  version: number;
  /** le deuxième joueur a rejoint la partie */
  complet: boolean;
}

const CLE = 'lettre.en-ligne';
type Garde = Record<string, { jeton: string; cree: string; adversaire?: string; finie?: boolean }>;
const lireGarde = (): Garde => {
  try {
    return JSON.parse(localStorage.getItem(CLE) ?? '{}') as Garde;
  } catch {
    return {};
  }
};

export const sallesGardees = () => lireGarde();
export function garderSalle(s: Salle, infos: { adversaire?: string; finie?: boolean } = {}) {
  const g = lireGarde();
  g[s.id] = { ...g[s.id], cree: g[s.id]?.cree ?? new Date().toISOString(), jeton: s.jeton, ...infos };
  localStorage.setItem(CLE, JSON.stringify(g));
}
export function oublierSalle(id: string) {
  const g = lireGarde();
  delete g[id];
  localStorage.setItem(CLE, JSON.stringify(g));
}

async function api<T>(chemin: string, corps?: unknown): Promise<T> {
  const r = await fetch(chemin, corps === undefined ? { cache: 'no-store' } : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(corps),
  });
  const j = await r.json();
  if (!r.ok) throw Object.assign(new Error(j.erreur ?? `erreur ${r.status}`), { code: r.status, corps: j });
  return j as T;
}

export const lienDe = (id: string) => `${location.origin}/?partie=${id}`;
export const creer = (nom: string) => api<Vue & Salle>('/api/parties', { nom });
export const rejoindre = (id: string, nom: string) => api<Vue & { jeton: string }>(`/api/parties/${id}/rejoindre`, { nom });
export const lire = (s: Salle) => api<Vue>(`/api/parties/${s.id}?jeton=${encodeURIComponent(s.jeton)}`);
/** null si rien n'a changé depuis cette version */
export async function lireSiChange(s: Salle, version: number): Promise<Vue | null> {
  const r = await api<Vue | { inchange: true }>(`/api/parties/${s.id}?jeton=${encodeURIComponent(s.jeton)}&version=${version}`);
  return 'inchange' in r ? null : r;
}
export const jouer = (s: Salle, coup: Coup | { type: 'pose'; poses: unknown[] }) => api<Vue>(`/api/parties/${s.id}/coup`, { jeton: s.jeton, coup });
