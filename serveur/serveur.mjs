// Petit serveur de Lettre : garde les corrections du dictionnaire (mots ajoutés ou retirés par les joueurs),
// partagées par tous, et leur journal pour l'administration. Sans dépendance ; données dans un fichier JSON.
//
//   GET  /api/mots                 → { ajoutes, retires, version }
//   POST /api/mots                 { mot, action: 'ajouter'|'retirer', joueur, raison? }
//   GET  /api/admin/moi            → { admin }
//   POST /api/admin/lien           envoie un lien de connexion à l'administrateur (adresse fixée ici)
//   POST /api/admin/connexion      { jeton } → cookie de session (30 jours)
//   POST /api/admin/deconnexion
//   GET  /api/admin/journal        → { entrees }            (administrateur)
//   POST /api/admin/annuler        { id }                    (administrateur)
//   POST /api/admin/mots           { mot, action, raison? }  (administrateur)
//
// Administrateur : connexion sans mot de passe, par un lien à usage unique (valable 15 minutes) envoyé à une seule
// adresse, fixée ici. Le lien ouvre une session de 30 jours (cookie HttpOnly).
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID, randomBytes, createHash } from 'node:crypto';
import { envoyerCourriel, courrielConfigure } from './courriel.mjs';
import { routeParties } from './parties.mjs';

const ADMIN = 'maxence@deflotte.fr';
/** adresse publique du site, pour fabriquer le lien (jamais déduite de la requête) */
const ORIGINE = (process.env.ORIGINE ?? 'https://dev-lettre.deflotte.fr').replace(/\/+$/, '');
const DUREE_LIEN = 15 * 60 * 1000;
const DUREE_SESSION = 30 * 24 * 3600 * 1000;

const PORT = Number(process.env.PORT ?? 8080);
const DOSSIER = process.env.DONNEES ?? '/donnees';
const FICHIER = join(DOSSIER, 'corrections.json');

mkdirSync(DOSSIER, { recursive: true });
/** @type {{ entrees: Array<{ id: string, mot: string, action: 'ajouter'|'retirer', joueur: string, email: string|null, raison: string, quand: string, annulee?: { email: string|null, quand: string } }> }} */
let donnees = { entrees: [] };
try {
  donnees = JSON.parse(readFileSync(FICHIER, 'utf8'));
} catch {
  /* premier démarrage */
}

// liens et sessions : on ne garde que l'empreinte des jetons
const FICHIER_ACCES = join(DOSSIER, 'acces.json');
/** @type {{ liens: Record<string, number>, sessions: Record<string, number> }} */
let acces = { liens: {}, sessions: {} };
try {
  acces = JSON.parse(readFileSync(FICHIER_ACCES, 'utf8'));
} catch {
  /* aucun */
}
const empreinte = (jeton) => createHash('sha256').update(String(jeton)).digest('hex');
function enregistrerAcces() {
  const maintenant = Date.now();
  for (const t of ['liens', 'sessions']) for (const [k, fin] of Object.entries(acces[t])) if (fin < maintenant) delete acces[t][k];
  writeFileSync(FICHIER_ACCES + '.tmp', JSON.stringify(acces));
  renameSync(FICHIER_ACCES + '.tmp', FICHIER_ACCES);
}
function cookie(req, nom) {
  const m = String(req.headers.cookie ?? '').match(new RegExp(`(?:^|;\\s*)${nom}=([^;]+)`));
  return m ? m[1] : null;
}
let derniersLiens = [];

function enregistrer() {
  const tmp = FICHIER + '.tmp';
  writeFileSync(tmp, JSON.stringify(donnees, null, 1));
  renameSync(tmp, FICHIER);
}

/** État courant : pour chaque mot, la dernière décision non annulée l'emporte. */
function etat() {
  const decision = new Map();
  for (const e of donnees.entrees) if (!e.annulee) decision.set(e.mot, e.action);
  const ajoutes = [];
  const retires = [];
  for (const [mot, action] of decision) (action === 'ajouter' ? ajoutes : retires).push(mot);
  return { ajoutes: ajoutes.sort(), retires: retires.sort(), version: donnees.entrees.length };
}

const MOT = /^[A-Z]{2,15}$/;
function normaliser(mot) {
  return String(mot ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/œ/gi, 'OE')
    .replace(/æ/gi, 'AE')
    .toUpperCase()
    .trim();
}

// limite simple : 40 corrections par minute et par adresse
const compteurs = new Map();
function tropDeDemandes(ip) {
  const minute = Math.floor(Date.now() / 60000);
  const c = compteurs.get(ip);
  if (!c || c.minute !== minute) {
    compteurs.set(ip, { minute, n: 1 });
    return false;
  }
  return ++c.n > 40;
}

function emailDe(req) {
  const e = req.headers['cf-access-authenticated-user-email'];
  return typeof e === 'string' && e ? e.toLowerCase() : null;
}
/** Relit les accès sur le disque (un lien a pu être fabriqué à la main avec `node lien.mjs`). */
function relireAcces() {
  try {
    acces = JSON.parse(readFileSync(FICHIER_ACCES, 'utf8'));
  } catch {
    acces = { liens: {}, sessions: {} }; // fichier supprimé = tous les accès révoqués
  }
}

function estAdmin(req) {
  relireAcces();
  const jeton = cookie(req, 'lettre_admin');
  if (!jeton) return false;
  const fin = acces.sessions[empreinte(jeton)];
  return Boolean(fin && fin > Date.now());
}

function repondre(res, code, corps, entetes = {}) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...entetes });
  res.end(JSON.stringify(corps));
}

async function lireCorps(req) {
  let s = '';
  for await (const morceau of req) {
    s += morceau;
    if (s.length > 10_000) throw new Error('trop long');
  }
  return s ? JSON.parse(s) : {};
}

function ajouterEntree(mot, action, joueur, email, raison) {
  const e = {
    id: randomUUID(),
    mot,
    action,
    joueur: String(joueur ?? '').slice(0, 40) || 'inconnu',
    email,
    raison: String(raison ?? '').slice(0, 300),
    quand: new Date().toISOString(),
  };
  donnees.entrees.push(e);
  enregistrer();
  return e;
}

createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', 'http://x');
    const ip = String(req.headers['cf-connecting-ip'] ?? req.socket.remoteAddress ?? '');
    if (req.method === 'GET' && url.pathname === '/api/mots') return repondre(res, 200, etat());

    if (url.pathname.startsWith('/api/parties')) {
      if (req.method === 'POST' && tropDeDemandes(ip)) return repondre(res, 429, { erreur: 'trop de demandes, réessaie dans une minute' });
      const r = await routeParties(req, url, lireCorps, etat);
      if (r) return repondre(res, r[0], r[1]);
    }

    if (req.method === 'POST' && url.pathname === '/api/mots') {
      if (tropDeDemandes(ip)) return repondre(res, 429, { erreur: 'trop de demandes, réessaie dans une minute' });
      const c = await lireCorps(req);
      const mot = normaliser(c.mot);
      if (!MOT.test(mot)) return repondre(res, 400, { erreur: 'mot invalide' });
      if (c.action !== 'ajouter' && c.action !== 'retirer') return repondre(res, 400, { erreur: 'action invalide' });
      ajouterEntree(mot, c.action, c.joueur, emailDe(req), c.raison);
      return repondre(res, 200, etat());
    }

    if (url.pathname.startsWith('/api/admin/')) {
      if (url.pathname === '/api/admin/moi') return repondre(res, 200, { admin: estAdmin(req), courriel: courrielConfigure() });

      if (req.method === 'POST' && url.pathname === '/api/admin/lien') {
        if (!courrielConfigure()) return repondre(res, 503, { erreur: 'l’envoi de courriels n’est pas encore configuré' });
        relireAcces();
        // au plus 3 liens par quart d'heure, quel que soit le demandeur
        const maintenant = Date.now();
        derniersLiens = derniersLiens.filter((t) => t > maintenant - DUREE_LIEN);
        if (derniersLiens.length >= 3) return repondre(res, 429, { erreur: 'trop de demandes, réessaie dans un quart d’heure' });
        derniersLiens.push(maintenant);
        const jeton = randomBytes(32).toString('base64url');
        acces.liens[empreinte(jeton)] = maintenant + DUREE_LIEN;
        enregistrerAcces();
        const lien = `${ORIGINE}/admin?jeton=${jeton}`;
        await envoyerCourriel({
          a: ADMIN,
          sujet: 'Lettre : ton lien de connexion à l’administration',
          texte: `Bonjour,\n\nPour ouvrir l'administration de Lettre, suis ce lien (valable 15 minutes, une seule fois) :\n${lien}\n\nSi tu n'as rien demandé, ignore ce message.`,
          html: `<p>Bonjour,</p><p>Pour ouvrir l'administration de Lettre :</p><p><a href="${lien}" style="display:inline-block;padding:10px 18px;background:#c9a45c;color:#2a2118;border-radius:999px;text-decoration:none;font-weight:600">Ouvrir l’administration</a></p><p style="color:#777">Lien valable 15 minutes, utilisable une seule fois. Si tu n'as rien demandé, ignore ce message.</p>`,
        });
        return repondre(res, 200, { envoye: true });
      }

      if (req.method === 'POST' && url.pathname === '/api/admin/connexion') {
        relireAcces();
        const c = await lireCorps(req);
        const cle = empreinte(c.jeton ?? '');
        const fin = acces.liens[cle];
        if (!fin || fin < Date.now()) return repondre(res, 403, { erreur: 'lien expiré ou déjà utilisé : demande-en un nouveau' });
        delete acces.liens[cle]; // usage unique
        const session = randomBytes(32).toString('base64url');
        acces.sessions[empreinte(session)] = Date.now() + DUREE_SESSION;
        enregistrerAcces();
        return repondre(res, 200, { admin: true }, {
          'Set-Cookie': `lettre_admin=${session}; Path=/api/admin; Max-Age=${DUREE_SESSION / 1000}; HttpOnly; Secure; SameSite=Strict`,
        });
      }

      if (req.method === 'POST' && url.pathname === '/api/admin/deconnexion') {
        const jeton = cookie(req, 'lettre_admin');
        if (jeton) delete acces.sessions[empreinte(jeton)];
        enregistrerAcces();
        return repondre(res, 200, { admin: false }, { 'Set-Cookie': 'lettre_admin=; Path=/api/admin; Max-Age=0; HttpOnly; Secure; SameSite=Strict' });
      }

      if (!estAdmin(req)) return repondre(res, 403, { erreur: 'réservé à l’administrateur' });
      if (req.method === 'GET' && url.pathname === '/api/admin/journal') {
        return repondre(res, 200, { entrees: [...donnees.entrees].reverse(), ...etat() });
      }
      if (req.method === 'POST' && url.pathname === '/api/admin/annuler') {
        const c = await lireCorps(req);
        const e = donnees.entrees.find((x) => x.id === c.id);
        if (!e) return repondre(res, 404, { erreur: 'entrée inconnue' });
        if (c.retablir) delete e.annulee;
        else e.annulee = { email: ADMIN, quand: new Date().toISOString() };
        enregistrer();
        return repondre(res, 200, etat());
      }
      if (req.method === 'POST' && url.pathname === '/api/admin/mots') {
        const c = await lireCorps(req);
        const mot = normaliser(c.mot);
        if (!MOT.test(mot)) return repondre(res, 400, { erreur: 'mot invalide' });
        if (c.action !== 'ajouter' && c.action !== 'retirer') return repondre(res, 400, { erreur: 'action invalide' });
        ajouterEntree(mot, c.action, 'administrateur', ADMIN, c.raison);
        return repondre(res, 200, etat());
      }
    }
    repondre(res, 404, { erreur: 'inconnu' });
  } catch (e) {
    repondre(res, 400, { erreur: e instanceof Error ? e.message : String(e) });
  }
}).listen(PORT, () => console.log(`lettre-api sur le port ${PORT}, données ${FICHIER}`));
