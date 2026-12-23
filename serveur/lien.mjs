// Fabrique un lien de connexion à l'administration (usage unique, 15 minutes) et l'affiche, sans courriel.
// Usage : docker exec lettre-dev-api node lien.mjs
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes, createHash } from 'node:crypto';

const FICHIER = join(process.env.DONNEES ?? '/donnees', 'acces.json');
const ORIGINE = (process.env.ORIGINE ?? 'https://dev-lettre.deflotte.fr').replace(/\/+$/, '');
let acces = { liens: {}, sessions: {} };
try {
  acces = JSON.parse(readFileSync(FICHIER, 'utf8'));
} catch {
  /* premier lien */
}
const jeton = randomBytes(32).toString('base64url');
acces.liens[createHash('sha256').update(jeton).digest('hex')] = Date.now() + 15 * 60 * 1000;
writeFileSync(FICHIER + '.tmp', JSON.stringify(acces));
renameSync(FICHIER + '.tmp', FICHIER);
console.log(`${ORIGINE}/admin?jeton=${jeton}`);
