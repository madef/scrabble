// Envoi d'un courriel par SMTP, sans dépendance : STARTTLS (port 587) ou TLS direct (465), AUTH PLAIN/LOGIN.
// Réglages par l'environnement : SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM, SMTP_FROM_NAME.
import net from 'node:net';
import tls from 'node:tls';
import { randomUUID } from 'node:crypto';

const cfg = () => ({
  hote: process.env.SMTP_HOST ?? '',
  port: Number(process.env.SMTP_PORT ?? 587),
  utilisateur: process.env.SMTP_USER ?? '',
  motDePasse: process.env.SMTP_PASS ?? '',
  de: process.env.SMTP_FROM ?? '',
  nom: process.env.SMTP_FROM_NAME ?? 'Lettre',
});

export function courrielConfigure() {
  const c = cfg();
  return Boolean(c.hote && c.de);
}

/** Lecteur de réponses SMTP (gère les réponses sur plusieurs lignes « 250-… » puis « 250 … »). */
function lecteur(socket) {
  let tampon = '';
  let attente = null;
  const recu = () => {
    const lignes = tampon.split('\r\n');
    for (let i = 0; i < lignes.length - 1; i++) {
      if (/^\d{3} /.test(lignes[i])) {
        const reponse = lignes.slice(0, i + 1).join('\n');
        tampon = lignes.slice(i + 1).join('\r\n');
        const a = attente;
        attente = null;
        a?.(reponse);
        return;
      }
    }
  };
  const brancher = (s) => s.on('data', (d) => { tampon += d.toString('utf8'); recu(); });
  brancher(socket);
  return {
    brancher,
    lire: () => new Promise((ok) => { attente = ok; recu(); }),
  };
}

const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const entete = (s) => `=?UTF-8?B?${b64(s)}?=`;

export async function envoyerCourriel({ a, sujet, texte, html }) {
  const c = cfg();
  if (!courrielConfigure()) throw new Error('envoi de courriel non configuré (SMTP_HOST, SMTP_FROM)');
  let socket = c.port === 465
    ? tls.connect({ host: c.hote, port: c.port, servername: c.hote })
    : net.connect({ host: c.hote, port: c.port });
  socket.setTimeout(20000, () => socket.destroy(new Error('délai SMTP dépassé')));
  const erreur = new Promise((_, ko) => socket.once('error', ko));
  const lec = lecteur(socket);
  const attendre = async (code) => {
    const r = await Promise.race([lec.lire(), erreur]);
    if (!r.startsWith(String(code))) throw new Error(`SMTP : attendu ${code}, reçu « ${r.slice(0, 200)} »`);
    return r;
  };
  const dire = async (ligne, code) => {
    socket.write(ligne + '\r\n');
    return attendre(code);
  };
  try {
    await attendre(220);
    let ehlo = await dire('EHLO lettre', 250);
    if (c.port !== 465 && /STARTTLS/i.test(ehlo)) {
      await dire('STARTTLS', 220);
      const clair = socket;
      socket = tls.connect({ socket: clair, servername: c.hote });
      await new Promise((ok, ko) => { socket.once('secureConnect', ok); socket.once('error', ko); });
      lec.brancher(socket);
      ehlo = await dire('EHLO lettre', 250);
    }
    if (c.utilisateur) {
      if (/AUTH[^\n]*PLAIN/i.test(ehlo)) await dire(`AUTH PLAIN ${b64(`\0${c.utilisateur}\0${c.motDePasse}`)}`, 235);
      else {
        await dire('AUTH LOGIN', 334);
        await dire(b64(c.utilisateur), 334);
        await dire(b64(c.motDePasse), 235);
      }
    }
    await dire(`MAIL FROM:<${c.de}>`, 250);
    await dire(`RCPT TO:<${a}>`, 250);
    await dire('DATA', 354);
    const frontiere = `lettre-${randomUUID()}`;
    const domaine = c.de.split('@')[1] ?? 'lettre';
    const message = [
      `From: ${entete(c.nom)} <${c.de}>`,
      `To: <${a}>`,
      `Subject: ${entete(sujet)}`,
      `Date: ${new Date().toUTCString()}`,
      `Message-ID: <${randomUUID()}@${domaine}>`,
      'MIME-Version: 1.0',
      `Content-Type: multipart/alternative; boundary="${frontiere}"`,
      '',
      `--${frontiere}`,
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      b64(texte).replace(/.{76}/g, '$&\r\n'),
      `--${frontiere}`,
      'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      b64(html).replace(/.{76}/g, '$&\r\n'),
      `--${frontiere}--`,
      '',
    ].join('\r\n');
    socket.write(message + '\r\n.\r\n');
    await attendre(250);
    socket.write('QUIT\r\n');
  } finally {
    setTimeout(() => socket.destroy(), 500);
  }
}
