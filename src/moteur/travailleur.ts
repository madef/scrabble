// Web Worker du moteur : garde le dictionnaire en mémoire et fait les calculs lourds hors de la page.
// Création : new Worker(new URL('./moteur/travailleur.ts', import.meta.url), { type: 'module' })
import { chargerDictionnaire, type Dictionnaire } from './dico';
import { creerHasard, deriverGraine } from './hasard';
import { choisirCoup, meilleursCoups } from './ordinateur';
import { verifierPose } from './partie';
import type { Reponse, Requete } from './protocole';

interface Portee {
  onmessage: ((ev: MessageEvent<Requete>) => void) | null;
  postMessage(message: Reponse): void;
}
const portee = self as unknown as Portee;

const URL_PAR_DEFAUT = `${import.meta.env.BASE_URL}dico/mots.bin`;
let dico: Promise<Dictionnaire> | null = null;

function charger(url?: string): Promise<Dictionnaire> {
  if (!dico || url) {
    dico = chargerDictionnaire(url ?? URL_PAR_DEFAUT);
    dico.catch(() => (dico = null));
  }
  return dico;
}

/** Hasard de l'ordinateur : dérivé de la graine et du numéro de tour, pour qu'un rejeu redonne les mêmes choix. */
const SEL_ORDINATEUR = 0x0d1;

async function traiter(r: Requete): Promise<Reponse> {
  const d = await charger(r.type === 'init' ? r.url : undefined);
  switch (r.type) {
    case 'init':
      return { id: r.id, ok: true, resultat: { nombreMots: d.nombreMots } };
    case 'verifier':
      return { id: r.id, ok: true, resultat: verifierPose(r.partie, r.poses, d) };
    case 'ordinateur': {
      const p = r.partie;
      const niveau = r.niveau ?? p.joueurs[p.tour].niveau ?? 1;
      const hasard = creerHasard(deriverGraine(p.graine, SEL_ORDINATEUR, p.historique.length));
      return { id: r.id, ok: true, resultat: choisirCoup(p, d, niveau, hasard) };
    }
    case 'meilleurs':
      return { id: r.id, ok: true, resultat: meilleursCoups(r.partie, d, r.n) };
    case 'contient':
      return { id: r.id, ok: true, resultat: d.contient(r.mot) };
  }
}

portee.onmessage = (ev) => {
  const r = ev.data;
  traiter(r).then(
    (reponse) => portee.postMessage(reponse),
    (e: unknown) => portee.postMessage({ id: r.id, ok: false, erreur: e instanceof Error ? e.message : String(e) }),
  );
};
