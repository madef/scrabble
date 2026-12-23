// Page d'administration (/admin) : ce qui a été ajouté ou retiré du dictionnaire, par qui, quand ; annuler ;
// tester un mot ; ajouter ou retirer un mot directement.
import { h } from './dom';
import * as moteur from '../moteur/client';
import { chargerCorrections, definition } from './corrections';

interface Entree {
  id: string;
  mot: string;
  action: 'ajouter' | 'retirer';
  joueur: string;
  email: string | null;
  raison: string;
  quand: string;
  annulee?: { email: string | null; quand: string };
}

async function api<T>(chemin: string, corps?: unknown): Promise<T> {
  const r = await fetch(chemin, corps === undefined ? { cache: 'no-store' } : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(corps),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.erreur ?? `erreur ${r.status}`);
  return j as T;
}

const dateCourte = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export async function ecranAdmin(app: HTMLElement) {
  app.replaceChildren();
  const ecran = h('div', { class: 'ecran reglages admin' });
  app.append(ecran);
  const entete = h('div', { class: 'entete' },
    h('a', { class: 'btn', href: '/' }, '← Jeu'),
    h('h1', {}, 'Administration du dictionnaire'),
  );
  ecran.append(entete);

  let moi: { admin: boolean; courriel: boolean };
  try {
    // arrivée par le lien reçu par courriel : on l'échange contre une session, puis on l'efface de l'adresse
    const jeton = new URLSearchParams(location.search).get('jeton');
    if (jeton) {
      history.replaceState(null, '', '/admin');
      try {
        await api('/api/admin/connexion', { jeton });
      } catch (e) {
        ecran.append(h('div', { class: 'panneau' }, h('p', {}, e instanceof Error ? e.message : String(e))));
      }
    }
    moi = await api('/api/admin/moi');
  } catch {
    ecran.append(h('div', { class: 'panneau' }, h('p', {}, 'Le serveur ne répond pas.')));
    return;
  }
  if (!moi.admin) {
    const etat = h('p', { class: 'note' }, 'Un lien de connexion va être envoyé par courriel à l’administrateur. Il est valable 15 minutes.');
    const bouton = h('button', { class: 'btn principal' }, 'M’envoyer un lien de connexion') as HTMLButtonElement;
    bouton.addEventListener('click', async () => {
      bouton.disabled = true;
      try {
        await api('/api/admin/lien', {});
        etat.textContent = 'C’est envoyé. Ouvre le lien reçu par courriel (valable 15 minutes, une seule fois).';
      } catch (e) {
        etat.textContent = `Envoi impossible : ${e instanceof Error ? e.message : e}`;
        bouton.disabled = false;
      }
    });
    ecran.append(h('div', { class: 'panneau' }, h('h2', {}, 'Connexion'), etat, h('div', { class: 'ligne-boutons' }, bouton)));
    return;
  }

  void moteur.init().then(() => chargerCorrections());
  const resume = h('div', { class: 'stats' });
  const corpsTable = h('tbody');
  const filtre = h('select', {}, ...[['tout', 'Toutes les décisions'], ['ajouter', 'Mots ajoutés'], ['retirer', 'Mots retirés'], ['annulee', 'Annulées']].map(([v, t]) => h('option', { value: v }, t))) as HTMLSelectElement;
  const recherche = h('input', { type: 'text', placeholder: 'Chercher un mot…' }) as HTMLInputElement;
  let entrees: Entree[] = [];

  async function recharger() {
    const j = await api<{ entrees: Entree[]; ajoutes: string[]; retires: string[] }>('/api/admin/journal');
    entrees = j.entrees;
    resume.replaceChildren(
      h('div', {}, h('b', {}, String(j.ajoutes.length)), h('small', {}, 'mots ajoutés')),
      h('div', {}, h('b', {}, String(j.retires.length)), h('small', {}, 'mots retirés')),
      h('div', {}, h('b', {}, String(entrees.length)), h('small', {}, 'décisions')),
    );
    dessiner();
    await chargerCorrections();
  }

  function dessiner() {
    const f = filtre.value;
    const q = recherche.value.trim().toUpperCase();
    const liste = entrees.filter((e) =>
      (f === 'tout' || (f === 'annulee' ? !!e.annulee : e.action === f && !e.annulee)) && (!q || e.mot.includes(q)),
    );
    corpsTable.replaceChildren(
      ...liste.map((e) =>
        h('tr', { class: e.annulee ? 'annulee' : '' },
          h('td', {}, dateCourte(e.quand)),
          h('td', {}, h('a', { href: definition(e.mot), target: '_blank', rel: 'noopener', class: 'mot-admin' }, e.mot)),
          h('td', {}, h('span', { class: `etiquette ${e.action}` }, e.action === 'ajouter' ? 'ajouté' : 'retiré')),
          h('td', {}, e.joueur, e.email ? h('small', { class: 'note' }, ` (${e.email})`) : ''),
          h('td', { class: 'note' }, e.raison),
          h('td', {},
            e.annulee
              ? h('button', { class: 'btn petit', onclick: () => void basculer(e, true) }, 'Rétablir')
              : h('button', { class: 'btn petit', onclick: () => void basculer(e, false) }, 'Annuler'),
          ),
        ),
      ),
    );
    if (!liste.length) corpsTable.append(h('tr', {}, h('td', { colspan: '6', class: 'note' }, 'Aucune décision pour l’instant.')));
  }

  async function basculer(e: Entree, retablir: boolean) {
    await api('/api/admin/annuler', { id: e.id, retablir });
    await recharger();
  }

  // tester un mot, puis l'ajouter ou le retirer
  const champMot = h('input', { type: 'text', placeholder: 'Un mot', autocapitalize: 'characters' }) as HTMLInputElement;
  const verdict = h('div', { class: 'verdict' });
  const normaliser = (m: string) => m.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z]/g, '');
  async function tester() {
    const mot = normaliser(champMot.value);
    if (mot.length < 2) return;
    const s = await moteur.statut(mot);
    const ligne = (ok: boolean, texte: string) => h('li', { class: ok ? 'oui' : 'non' }, ok ? '✓ ' : '✗ ', texte);
    verdict.replaceChildren(
      h('h3', {}, mot, ' ', h('a', { href: definition(mot), target: '_blank', rel: 'noopener', class: 'lien' }, 'définition')),
      h('ul', {},
        ligne(s.accepte, s.accepte ? 'accepté en partie' : 'refusé en partie'),
        ligne(s.dictionnaire, 'dans le dictionnaire de base'),
        ligne(s.courant, 'mot courant (ordinateur niveau 2)'),
        ligne(s.facile, 'mot très courant (ordinateur débutant)'),
        s.ajoute ? ligne(true, 'ajouté par un joueur') : '',
        s.retire ? ligne(false, 'retiré par un joueur') : '',
      ),
      h('div', { class: 'ligne-boutons' },
        h('button', { class: 'btn', onclick: () => void decider(mot, 'ajouter') }, 'Accepter ce mot'),
        h('button', { class: 'btn', onclick: () => void decider(mot, 'retirer') }, 'Refuser ce mot'),
      ),
    );
  }
  async function decider(mot: string, action: 'ajouter' | 'retirer') {
    await api('/api/admin/mots', { mot, action, raison: 'décision de l’administrateur' });
    await recharger();
    await tester();
  }
  champMot.addEventListener('keydown', (e) => e.key === 'Enter' && void tester());
  filtre.addEventListener('change', dessiner);
  recherche.addEventListener('input', dessiner);

  ecran.append(
    h('div', { class: 'colonnes' },
      h('div', { class: 'panneau' },
        h('h2', {}, 'Journal des corrections'),
        h('p', { class: 'note' }, 'Chaque mot accepté ou refusé par un joueur pendant une partie s’applique tout de suite à tout le monde. Annuler une décision la retire.'),
        h('div', { class: 'ligne' }, h('div', { class: 'champ' }, filtre), h('div', { class: 'champ' }, recherche)),
        h('div', { class: 'table-defile' },
          h('table', { class: 'table-admin' },
            h('thead', {}, h('tr', {}, ...['Quand', 'Mot', 'Décision', 'Qui', 'Contexte', ''].map((t) => h('th', {}, t)))),
            corpsTable,
          ),
        ),
      ),
      h('div', {},
        h('div', { class: 'panneau' }, h('h2', {}, 'En bref'), resume),
        h('div', { class: 'panneau', style: { marginTop: '16px' } },
          h('h2', {}, 'Tester un mot'),
          h('div', { class: 'ligne' }, h('div', { class: 'champ' }, champMot), h('div', { class: 'champ', style: { flex: '0' } }, h('button', { class: 'btn principal', onclick: () => void tester() }, 'Tester'))),
          verdict,
        ),
        h('div', { class: 'ligne-boutons', style: { marginTop: '12px' } },
          h('button', { class: 'btn', onclick: async () => { await api('/api/admin/deconnexion', {}); location.reload(); } }, 'Se déconnecter'),
        ),
      ),
    ),
  );
  await recharger();
}
