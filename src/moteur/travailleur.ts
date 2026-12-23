// Web Worker du moteur : garde le dictionnaire en mémoire et fait les calculs lourds hors de la page.
// Création : new Worker(new URL('./moteur/travailleur.ts', import.meta.url), { type: 'module' })
import { chargerDictionnaire } from './dico';
import { Lexique } from './lexique';
import { creerHasard, deriverGraine } from './hasard';
import { choisirCoup, meilleursCoups } from './ordinateur';
import { idees } from './indices';
import { verifierPose } from './partie';
import type { Reponse, Requete } from './protocole';

interface Portee {
  onmessage: ((ev: MessageEvent<Requete>) => void) | null;
  postMessage(message: Reponse): void;
}
const portee = self as unknown as Portee;

const URL_PAR_DEFAUT = `${import.meta.env.BASE_URL}dico/mots.bin`;
let lexique: Promise<Lexique> | null = null;

function charger(url?: string, urlCourants?: string, urlFaciles?: string): Promise<Lexique> {
  if (!lexique || url) {
    lexique = Promise.all([
      chargerDictionnaire(url ?? URL_PAR_DEFAUT),
      urlCourants ? chargerDictionnaire(urlCourants) : Promise.resolve(null),
      urlFaciles ? chargerDictionnaire(urlFaciles) : Promise.resolve(null),
    ]).then(([complet, courants, faciles]) => new Lexique(complet, courants, undefined, faciles));
    lexique.catch(() => (lexique = null));
  }
  return lexique;
}

/** Hasard de l'ordinateur : dérivé de la graine et du numéro de tour, pour qu'un rejeu redonne les mêmes choix. */
const SEL_ORDINATEUR = 0x0d1;

async function traiter(r: Requete): Promise<Reponse> {
  const lx = await charger(r.type === 'init' ? r.url : undefined, r.type === 'init' ? r.urlCourants : undefined, r.type === 'init' ? r.urlFaciles : undefined);
  const d = lx.complet;
  switch (r.type) {
    case 'init':
      return { id: r.id, ok: true, resultat: { nombreMots: d.nombreMots } };
    case 'ajustements':
      lx.ajuster(r.ajustements);
      return { id: r.id, ok: true, resultat: true };
    case 'verifier':
      return { id: r.id, ok: true, resultat: verifierPose(r.partie, r.poses, lx) };
    case 'ordinateur': {
      const p = r.partie;
      const niveau = r.niveau ?? p.joueurs[p.tour].niveau ?? 1;
      const hasard = creerHasard(deriverGraine(p.graine, SEL_ORDINATEUR, p.historique.length));
      // vocabulaire selon le niveau : très courant (1), courant (2), tout le dictionnaire (3) ; jamais un mot retiré
      const filtre =
        niveau <= 1 && lx.faciles
          ? (m: string) => lx.facile(m)
          : niveau === 2 && lx.courants
            ? (m: string) => lx.courant(m)
            : lx.aDesRetraits
              ? (m: string) => lx.contient(m)
              : undefined;
      return { id: r.id, ok: true, resultat: choisirCoup(p, d, niveau, hasard, filtre) };
    }
    case 'meilleurs':
      return {
        id: r.id,
        ok: true,
        resultat: meilleursCoups(r.partie, d, r.n, r.courants && lx.courants ? (m) => lx.courant(m) : lx.aDesRetraits ? (m) => lx.contient(m) : undefined),
      };
    case 'contient':
      return { id: r.id, ok: true, resultat: lx.contient(r.mot) };
    case 'idees':
      // l'aide ne propose que des mots courants, que le joueur débutant a des chances de connaître
      return { id: r.id, ok: true, resultat: idees(r.partie, d, lx.courants ? (m) => lx.courant(m) : (m) => lx.contient(m)) };
    case 'statut':
      return { id: r.id, ok: true, resultat: lx.statut(r.mot) };
  }
}

portee.onmessage = (ev) => {
  const r = ev.data;
  traiter(r).then(
    (reponse) => portee.postMessage(reponse),
    (e: unknown) => portee.postMessage({ id: r.id, ok: false, erreur: e instanceof Error ? e.message : String(e) }),
  );
};
