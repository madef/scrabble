// Petit serveur de Lettre : garde les corrections du dictionnaire (mots ajoutés ou retirés par les joueurs),
// partagées par tous, et leur journal pour l'administration. Sans dépendance ; données dans un fichier JSON.
//
//   GET  /api/mots                 → { ajoutes, retires, version }
//   POST /api/mots                 { mot, action: 'ajouter'|'retirer', joueur, raison? }
//   GET  /api/admin/moi            → { admin, email }
//   GET  /api/admin/journal        → { entrees }            (administrateur)
//   POST /api/admin/annuler        { id }                    (administrateur)
//   POST /api/admin/mots           { mot, action, raison? }  (administrateur)
//
// Administrateur : le site passe par Cloudflare Access, qui transmet l'adresse de la personne connectée
// (en-tête Cf-Access-Authenticated-User-Email). ADMINS = liste d'adresses séparées par des virgules ;
// vide = toute personne connectée par Access est administrateur (cas du site de dev, réservé au propriétaire).
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

const PORT = Number(process.env.PORT ?? 8080);
const DOSSIER = process.env.DONNEES ?? '/donnees';
const FICHIER = join(DOSSIER, 'corrections.json');
const ADMINS = (process.env.ADMINS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);

mkdirSync(DOSSIER, { recursive: true });
/** @type {{ entrees: Array<{ id: string, mot: string, action: 'ajouter'|'retirer', joueur: string, email: string|null, raison: string, quand: string, annulee?: { email: string|null, quand: string } }> }} */
let donnees = { entrees: [] };
try {
  donnees = JSON.parse(readFileSync(FICHIER, 'utf8'));
} catch {
  /* premier démarrage */
}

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
function estAdmin(req) {
  const e = emailDe(req);
  if (!e) return false;
  return ADMINS.length === 0 || ADMINS.includes(e);
}

function repondre(res, code, corps) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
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
      if (url.pathname === '/api/admin/moi') return repondre(res, 200, { admin: estAdmin(req), email: emailDe(req) });
      if (!estAdmin(req)) return repondre(res, 403, { erreur: 'réservé à l’administrateur' });
      if (req.method === 'GET' && url.pathname === '/api/admin/journal') {
        return repondre(res, 200, { entrees: [...donnees.entrees].reverse(), ...etat() });
      }
      if (req.method === 'POST' && url.pathname === '/api/admin/annuler') {
        const c = await lireCorps(req);
        const e = donnees.entrees.find((x) => x.id === c.id);
        if (!e) return repondre(res, 404, { erreur: 'entrée inconnue' });
        if (c.retablir) delete e.annulee;
        else e.annulee = { email: emailDe(req), quand: new Date().toISOString() };
        enregistrer();
        return repondre(res, 200, etat());
      }
      if (req.method === 'POST' && url.pathname === '/api/admin/mots') {
        const c = await lireCorps(req);
        const mot = normaliser(c.mot);
        if (!MOT.test(mot)) return repondre(res, 400, { erreur: 'mot invalide' });
        if (c.action !== 'ajouter' && c.action !== 'retirer') return repondre(res, 400, { erreur: 'action invalide' });
        ajouterEntree(mot, c.action, 'administrateur', emailDe(req), c.raison);
        return repondre(res, 200, etat());
      }
    }
    repondre(res, 404, { erreur: 'inconnu' });
  } catch (e) {
    repondre(res, 400, { erreur: e instanceof Error ? e.message : String(e) });
  }
}).listen(PORT, () => console.log(`lettre-api sur le port ${PORT}, données ${FICHIER}`));
