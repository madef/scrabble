// Parties à deux, sans compte : un lien à partager, un jeton secret par joueur gardé dans son navigateur.
// Le serveur est l'arbitre : il garde le sac et les chevalets, vérifie chaque coup avec le moteur du jeu,
// et ne montre à chacun que ses propres lettres.
//
//   POST /api/parties                    { nom }            → { id, jeton, partie }
//   POST /api/parties/ID/rejoindre       { nom }            → { jeton, partie }      (deuxième joueur)
//   GET  /api/parties/ID?jeton=…&version=N                  → { partie } ou { inchange: true }
//   POST /api/parties/ID/coup            { jeton, coup }    → { partie }
//   GET  /api/parties/cle-notifications                     → { cle }      (clé publique pour s'abonner)
//   POST /api/parties/ID/abonner         { jeton, abonnement } : être prévenu quand c'est son tour
import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { clePublique, envoyer, abonnementValide } from './push.mjs';
import { nouvellePartie, jouerCoup, verifierPose, Dictionnaire, Lexique, reglesParDefaut, graineAleatoire } from './moteur.mjs';

const DOSSIER = join(process.env.DONNEES ?? '/donnees', 'parties');
mkdirSync(DOSSIER, { recursive: true });
const FICHIER_DICO = process.env.DICO ?? join(import.meta.dirname, 'mots.bin');

let dico = null;
function dictionnaire() {
  if (!dico) {
    const b = readFileSync(FICHIER_DICO);
    dico = new Dictionnaire(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  }
  return dico;
}

const ID = /^[a-z0-9]{10}$/;
const empreinte = (j) => createHash('sha256').update(String(j)).digest();
const chemin = (id) => join(DOSSIER, `${id}.json`);
function lire(id) {
  if (!ID.test(id) || !existsSync(chemin(id))) return null;
  return JSON.parse(readFileSync(chemin(id), 'utf8'));
}
function ecrire(id, salle) {
  writeFileSync(chemin(id) + '.tmp', JSON.stringify(salle));
  renameSync(chemin(id) + '.tmp', chemin(id));
}
const nomPropre = (n) => String(n ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 24) || 'Joueur';

/** Quel joueur porte ce jeton ? (-1 : aucun) */
function joueurDe(salle, jeton) {
  const e = empreinte(jeton ?? '');
  return salle.jetons.findIndex((x) => x && timingSafeEqual(Buffer.from(x, 'hex'), e));
}

/** Ce qu'un joueur a le droit de voir : pas les lettres de l'autre, pas l'ordre du sac, tant que la partie dure. */
function vue(salle, moi) {
  const p = structuredClone(salle.partie);
  if (!p.terminee) {
    p.graine = 0;
    p.sac = p.sac.map(() => '');
    p.joueurs.forEach((j, i) => {
      if (i !== moi) j.chevalet = j.chevalet.map(() => '');
    });
    for (const t of p.historique) {
      if (t.joueur !== moi) {
        t.chevaletAvant = [];
        t.tirage = t.tirage.map(() => '');
        if (t.coup.type === 'echange') t.coup = { type: 'echange', lettres: t.coup.lettres.map(() => '') };
      }
    }
  }
  p.moi = moi;
  return { partie: p, version: salle.partie.historique.length + (salle.jetons[1] ? 1000 : 0), complet: Boolean(salle.jetons[1]) };
}

const ORIGINE = (process.env.ORIGINE ?? 'https://lettre.deflotte.fr').replace(/\/+$/, '');

/** Prévient un joueur (toutes ses notifications abonnées), sans faire attendre la réponse au coup. */
function prevenir(id, salle, joueur, titre, corps) {
  const abos = salle.abonnements?.[joueur] ?? [];
  if (!abos.length) return;
  const message = { titre, corps, url: `${ORIGINE}/?partie=${id}`, partie: id };
  void Promise.all(abos.map((a) => envoyer(a, message))).then((res) => {
    if (!res.includes('perime')) return;
    // abonnements résiliés par le navigateur : on les oublie
    const actuelle = lire(id);
    if (!actuelle?.abonnements?.[joueur]) return;
    const perimes = new Set(abos.filter((_, i) => res[i] === 'perime').map((a) => a.endpoint));
    actuelle.abonnements[joueur] = actuelle.abonnements[joueur].filter((a) => !perimes.has(a.endpoint));
    ecrire(id, actuelle);
  });
}

/** Traite une requête /api/parties… ; rend [code, corps] ou null si la route n'est pas la nôtre. */
export async function routeParties(req, url, lireCorps, ajustements) {
  if (url.pathname === '/api/parties/cle-notifications') return [200, { cle: clePublique() }];
  const m = url.pathname.match(/^\/api\/parties(?:\/([a-z0-9]+))?(?:\/(rejoindre|coup|abonner))?$/);
  if (!m) return null;
  const [, id, action] = m;

  if (!id && req.method === 'POST') {
    const c = await lireCorps(req);
    const nouvelId = randomBytes(8).toString('hex').slice(0, 10).replace(/[^a-z0-9]/g, 'a');
    const jeton = randomBytes(24).toString('base64url');
    const partie = nouvellePartie(reglesParDefaut(), [
      { nom: nomPropre(c.nom), ordinateur: false },
      { nom: 'En attente…', ordinateur: false },
    ], graineAleatoire());
    const salle = { partie, jetons: [empreinte(jeton).toString('hex'), null], cree: new Date().toISOString() };
    ecrire(nouvelId, salle);
    return [200, { id: nouvelId, jeton, ...vue(salle, 0) }];
  }

  const salle = id ? lire(id) : null;
  if (!salle) return [404, { erreur: 'partie introuvable' }];

  if (action === 'rejoindre' && req.method === 'POST') {
    if (salle.jetons[1]) return [409, { erreur: 'cette partie a déjà ses deux joueurs' }];
    const c = await lireCorps(req);
    const jeton = randomBytes(24).toString('base64url');
    salle.jetons[1] = empreinte(jeton).toString('hex');
    salle.partie.joueurs[1].nom = nomPropre(c.nom);
    ecrire(id, salle);
    prevenir(id, salle, 0, 'Lettre', `${salle.partie.joueurs[1].nom} a rejoint ta partie.${salle.partie.tour === 0 ? ' À toi de jouer !' : ''}`);
    return [200, { jeton, ...vue(salle, 1) }];
  }

  if (!action && req.method === 'GET') {
    const moi = joueurDe(salle, url.searchParams.get('jeton'));
    if (moi < 0) return [403, { erreur: 'ce lien ne correspond pas à un joueur de la partie', complet: Boolean(salle.jetons[1]), createur: salle.partie.joueurs[0].nom }];
    const v = vue(salle, moi);
    if (String(v.version) === url.searchParams.get('version')) return [200, { inchange: true }];
    return [200, v];
  }

  if (action === 'coup' && req.method === 'POST') {
    const c = await lireCorps(req);
    const moi = joueurDe(salle, c.jeton);
    if (moi < 0) return [403, { erreur: 'jeton invalide' }];
    const p = salle.partie;
    if (p.terminee) return [409, { erreur: 'la partie est terminée' }];
    if (p.tour !== moi) return [409, { erreur: 'ce n’est pas ton tour' }];
    let coup = c.coup;
    if (coup?.type === 'pose') {
      // le serveur recalcule tout : alignement, lettres du chevalet, mots du dictionnaire (avec les corrections), points
      const lx = new Lexique(dictionnaire(), null, ajustements());
      const v = verifierPose(p, coup.poses ?? [], lx);
      if (!v.ok) return [400, { erreur: v.erreur, motsInconnus: v.motsInconnus }];
      coup = v.coup;
    } else if (coup?.type === 'echange') {
      coup = { type: 'echange', lettres: (coup.lettres ?? []).map(String) };
    } else if (coup?.type === 'passe') {
      coup = { type: 'passe' };
    } else return [400, { erreur: 'coup invalide' }];
    try {
      salle.partie = jouerCoup(p, coup);
    } catch (e) {
      return [400, { erreur: e instanceof Error ? e.message : String(e) }];
    }
    ecrire(id, salle);
    {
      const np = salle.partie;
      const nom = np.joueurs[moi].nom;
      const quoi = coup.type === 'pose' ? `a joué ${coup.mots[0]?.mot ?? ''} (${coup.points} pts)` : coup.type === 'echange' ? 'a échangé des lettres' : 'a passé son tour';
      const autre = 1 - moi;
      if (np.terminee) prevenir(id, salle, autre, 'Lettre : partie terminée', `${nom} ${quoi}. Score final : ${np.joueurs[autre].score} à ${np.joueurs[moi].score}.`);
      else if (np.tour === autre) prevenir(id, salle, autre, 'Lettre : à toi de jouer', `${nom} ${quoi}.`);
    }
    return [200, vue(salle, moi)];
  }

  if (action === 'abonner' && req.method === 'POST') {
    const c = await lireCorps(req);
    const moi = joueurDe(salle, c.jeton);
    if (moi < 0) return [403, { erreur: 'jeton invalide' }];
    salle.abonnements ??= [[], []];
    if (c.abonnement === null) salle.abonnements[moi] = salle.abonnements[moi].filter((a) => a.endpoint !== c.endpoint);
    else {
      if (!abonnementValide(c.abonnement)) return [400, { erreur: 'abonnement invalide' }];
      const a = { endpoint: c.abonnement.endpoint, keys: { p256dh: c.abonnement.keys.p256dh, auth: c.abonnement.keys.auth } };
      // au plus 3 appareils par joueur ; le même appareil remplace son ancien abonnement
      salle.abonnements[moi] = [...salle.abonnements[moi].filter((x) => x.endpoint !== a.endpoint), a].slice(-3);
    }
    ecrire(id, salle);
    return [200, { abonne: salle.abonnements[moi].length > 0 }];
  }
  return [405, { erreur: 'méthode non prévue' }];
}
