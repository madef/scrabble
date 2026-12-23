// « Me prévenir quand c'est mon tour » : notification du navigateur (même jeu fermé), et, quand le jeu est resté
// ouvert, un petit son, une vibration et le titre de l'onglet.
import type { Salle } from './enligne';

export type EtatNotif = 'active' | 'possible' | 'refusee' | 'indisponible';

const CLE = 'lettre.notifs';
const actives = (): Record<string, true> => {
  try {
    return JSON.parse(localStorage.getItem(CLE) ?? '{}');
  } catch {
    return {};
  }
};

/** iPhone / iPad hors écran d'accueil : les notifications n'existent pas dans Safari, seulement dans le jeu « installé ». */
export const iosNonInstalle = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) && !(navigator as unknown as { standalone?: boolean }).standalone;

export function etat(salle: Salle): EtatNotif {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'indisponible';
  if (Notification.permission === 'denied') return 'refusee';
  return Notification.permission === 'granted' && actives()[salle.id] ? 'active' : 'possible';
}

function cleBinaire(b64: string) {
  const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

/** Demande l'autorisation, abonne ce navigateur et l'attache à la place du joueur dans la partie. */
export async function activer(salle: Salle): Promise<EtatNotif> {
  if (etat(salle) === 'indisponible') return 'indisponible';
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'refusee' : 'possible';
  const reg = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;
  const { cle } = (await (await fetch('/api/parties/cle-notifications', { cache: 'no-store' })).json()) as { cle: string };
  let abonnement = await reg.pushManager.getSubscription();
  abonnement ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cleBinaire(cle) });
  const r = await fetch(`/api/parties/${salle.id}/abonner`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jeton: salle.jeton, abonnement: abonnement.toJSON() }),
  });
  if (!r.ok) throw new Error('le serveur a refusé l’abonnement');
  localStorage.setItem(CLE, JSON.stringify({ ...actives(), [salle.id]: true }));
  return 'active';
}

// ------------------------------------------------------------ quand le jeu est resté ouvert
const TITRE = document.title;
let audio: AudioContext | null = null;

/** Deux notes douces, une vibration, et le titre de l'onglet tant qu'on n'y est pas revenu. */
export function signalerMonTour(texte = 'À toi de jouer') {
  try {
    audio ??= new AudioContext();
    const t0 = audio.currentTime;
    for (const [i, f] of [660, 880].entries()) {
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0, t0 + i * 0.16);
      g.gain.linearRampToValueAtTime(0.18, t0 + i * 0.16 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + i * 0.16 + 0.45);
      o.connect(g).connect(audio.destination);
      o.start(t0 + i * 0.16);
      o.stop(t0 + i * 0.16 + 0.5);
    }
  } catch {
    /* pas de son : tant pis */
  }
  navigator.vibrate?.([60, 80, 60]);
  if (document.hidden) {
    document.title = `● ${texte} — Lettre`;
    const retour = () => {
      if (document.hidden) return;
      document.title = TITRE;
      document.removeEventListener('visibilitychange', retour);
    };
    document.addEventListener('visibilitychange', retour);
  }
}
