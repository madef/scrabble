// Notifications « à toi de jouer » (Web Push), sans dépendance : identification VAPID (RFC 8292) et message chiffré
// pour le navigateur du destinataire (RFC 8291, aes128gcm). Aucun compte : un abonnement = un navigateur.
import { createECDH, createCipheriv, createPrivateKey, generateKeyPairSync, hkdfSync, randomBytes, sign } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const FICHIER = join(process.env.DONNEES ?? '/donnees', 'vapid.json');
const SUJET = (process.env.ORIGINE ?? 'https://lettre.deflotte.fr').replace(/\/+$/, '');
const b64u = (b) => Buffer.from(b).toString('base64url');

/** Clés du serveur (créées au premier démarrage, gardées avec les données). */
let cles = null;
function vapid() {
  if (cles) return cles;
  if (existsSync(FICHIER)) cles = JSON.parse(readFileSync(FICHIER, 'utf8'));
  else {
    const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const jwk = publicKey.export({ format: 'jwk' });
    // clé publique au format attendu par les navigateurs : point non compressé (0x04 || X || Y)
    const pub = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]);
    cles = { publique: b64u(pub), privee: privateKey.export({ format: 'pem', type: 'pkcs8' }) };
    writeFileSync(FICHIER, JSON.stringify(cles), { mode: 0o600 });
  }
  return cles;
}
export const clePublique = () => vapid().publique;

/** Jeton signé prouvant au service de notification que l'envoi vient de notre serveur. */
function jetonVapid(endpoint) {
  const entete = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const corps = b64u(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SUJET }));
  const signature = sign('sha256', Buffer.from(`${entete}.${corps}`), { key: createPrivateKey(vapid().privee), dsaEncoding: 'ieee-p1363' });
  return `${entete}.${corps}.${b64u(signature)}`;
}

/** Chiffre le message pour un abonnement (seul son navigateur peut le lire). Rend le corps de la requête. */
export function chiffrer(abonnement, texte, alea = {}) {
  const clientPub = Buffer.from(abonnement.keys.p256dh, 'base64url');
  const secretAuth = Buffer.from(abonnement.keys.auth, 'base64url');
  const ecdh = createECDH('prime256v1');
  if (alea.privee) ecdh.setPrivateKey(alea.privee);
  else ecdh.generateKeys();
  const serveurPub = ecdh.getPublicKey();
  const partage = ecdh.computeSecret(clientPub);
  const sel = alea.sel ?? randomBytes(16);
  const ikm = Buffer.from(hkdfSync('sha256', partage, secretAuth, Buffer.concat([Buffer.from('WebPush: info\0'), clientPub, serveurPub]), 32));
  const cle = Buffer.from(hkdfSync('sha256', ikm, sel, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(hkdfSync('sha256', ikm, sel, Buffer.from('Content-Encoding: nonce\0'), 12));
  const c = createCipheriv('aes-128-gcm', cle, nonce);
  const chiffre = Buffer.concat([c.update(Buffer.concat([Buffer.from(texte, 'utf8'), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const entete = Buffer.alloc(21);
  sel.copy(entete, 0);
  entete.writeUInt32BE(4096, 16);
  entete[20] = serveurPub.length;
  return Buffer.concat([entete, serveurPub, chiffre]);
}

/** Envoie une notification. Rend 'ok', 'perime' (abonnement à oublier) ou 'echec'. */
export async function envoyer(abonnement, message) {
  try {
    const u = new URL(abonnement.endpoint);
    if (u.protocol !== 'https:') return 'perime';
    const r = await fetch(abonnement.endpoint, {
      method: 'POST',
      headers: {
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: '86400',
        Urgency: 'high',
        Authorization: `vapid t=${jetonVapid(abonnement.endpoint)}, k=${clePublique()}`,
      },
      body: chiffrer(abonnement, JSON.stringify(message)),
      signal: AbortSignal.timeout(10000),
    });
    if (r.status === 404 || r.status === 410) return 'perime';
    return r.ok ? 'ok' : 'echec';
  } catch {
    return 'echec';
  }
}

/** Un abonnement donné par un navigateur est-il bien formé ? */
export function abonnementValide(a) {
  try {
    return (
      typeof a?.endpoint === 'string' && a.endpoint.length < 1000 && new URL(a.endpoint).protocol === 'https:' &&
      Buffer.from(a.keys?.p256dh ?? '', 'base64url').length === 65 && Buffer.from(a.keys?.auth ?? '', 'base64url').length === 16
    );
  } catch {
    return false;
  }
}

