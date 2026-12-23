// Revue d'une partie terminée : on la reprend tour par tour, avec les mêmes tirages, et à chaque coup du joueur
// on montre ce qu'il a joué et les meilleurs coups qu'il avait. Le but : apprendre à mieux jouer.
import { Vue3D } from '../vue3d/scene';
import { h, icones, fenetre, tuileMini } from './dom';
import * as moteur from '../moteur/client';
import { rejouerPartie, JOKER } from '../moteur/partie';
import { valeurLettre } from '../moteur/regles';
import type { Coup, Partie } from '../moteur/types';
import { definition } from './corrections';

type CoupPose = Extract<Coup, { type: 'pose' }>;

export async function ouvrirRevue(app: HTMLElement, partie: Partie, retour: () => void) {
  app.replaceChildren();
  const humain = partie.moi ?? partie.joueurs.findIndex((j) => !j.ordinateur);
  const ordi = 1 - humain;
  // les tours du joueur, dans l'ordre
  const tours = partie.historique.map((t, i) => ({ t, i })).filter((x) => x.t.joueur === humain);
  // mots courants seulement si la partie était contre un ordinateur débutant ou moyen
  const courants = (partie.joueurs[ordi].niveau ?? 1) < 3;

  const toile = h('div', { class: 'toile' });
  const chargement = h('div', { class: 'chargement' }, 'Préparation de la revue…');
  const titre = h('div', { class: 'score actif' });
  const panneau = h('div', { class: 'revue' });
  let vue: Vue3D | null = null;
  const quitter = () => {
    vue?.rendu.setAnimationLoop(null);
    vue?.rendu.dispose();
    vue = null;
    retour();
  };
  const ecran = h('div', { class: 'jeu' },
    toile,
    h('div', { class: 'hud-haut' },
      h('button', { class: 'btn icone', title: 'Quitter la revue', 'aria-label': 'Quitter la revue', html: icones.menu, onclick: quitter }),
      titre,
      h('div', { class: 'espace' }),
      h('button', { class: 'btn icone', title: 'Vue de dessus / inclinée', html: icones.vue, onclick: () => vue!.basculerVue() }),
    ),
    h('div', { class: 'hud-bas' }, panneau),
    chargement,
  );
  app.append(ecran);

  vue = new Vue3D(toile, { posesChangees: () => {}, demanderJoker: async () => null });
  vue.verrouille = true;
  await Promise.all([vue.charger(), document.fonts.ready, moteur.init()]);
  vue.construirePlateau(partie.regles);
  vue.basculerVue(true);
  const majMarges = () => {
    if (!vue) return;
    const haut = (ecran.querySelector('.hud-haut') as HTMLElement).getBoundingClientRect().bottom + 8;
    vue.marges = { haut, bas: ecran.clientHeight - panneau.getBoundingClientRect().top + 6 };
    vue.cadrer();
  };
  new ResizeObserver(majMarges).observe(panneau);
  chargement.classList.add('fini');
  setTimeout(() => chargement.remove(), 600);

  if (!tours.length) {
    panneau.replaceChildren(h('p', {}, 'Tu n’as joué aucun coup dans cette partie.'), h('div', { class: 'ligne-boutons' }, h('button', { class: 'btn principal', onclick: quitter }, 'Retour')));
    return;
  }

  /** meilleurs coups de chaque tour (calculés à la demande, gardés) */
  const cache = new Map<number, CoupPose[]>();
  async function alternatives(k: number, position: Partie): Promise<CoupPose[]> {
    const deja = cache.get(k);
    if (deja) return deja;
    const tous = await moteur.meilleurs(position, 80, courants);
    // un seul coup par mot principal : on veut des idées différentes, pas dix placements du même mot
    const vus = new Set<string>();
    const choisis: CoupPose[] = [];
    for (const c of tous) {
      const mot = c.mots[0]?.mot ?? '';
      if (vus.has(mot)) continue;
      vus.add(mot);
      choisis.push(c);
      if (choisis.length === 4) break;
    }
    cache.set(k, choisis);
    return choisis;
  }

  const points = (c: Coup) => (c.type === 'pose' ? c.points : 0);
  let courant = 0;
  let jeton = 0;

  async function montrer(k: number) {
    courant = k;
    const moi = ++jeton;
    const { t, i } = tours[k];
    // la partie telle qu'elle était juste avant ce coup (mêmes tirages, coups réellement joués jusque-là)
    const position = rejouerPartie(partie, i);
    const precedent = position.historique[position.historique.length - 1];
    const v = vue!;
    v.afficherGrille(position.grille, precedent?.coup.type === 'pose' ? precedent.coup.poses.map((p) => [p.ligne, p.colonne] as [number, number]) : []);
    v.afficherChevalet([]);
    v.afficherChevaletAdverse(0);
    v.montrerFantomes(null);
    titre.replaceChildren(
      h('div', { class: 'nom' }, `Revue · coup ${k + 1} sur ${tours.length}`),
      h('div', { class: 'pts' }, `${position.joueurs[humain].score}`, h('small', {}, ` – ${position.joueurs[ordi].score}`)),
    );
    const lettres = h('div', { class: 'rang-tuiles' }, ...t.chevaletAvant.map((l) => tuileMini(l, l === JOKER ? 0 : valeurLettre(partie.regles, l))));
    const nav = h('div', { class: 'ligne-boutons' },
      h('button', { class: 'btn', disabled: k === 0, onclick: () => void montrer(k - 1) }, '← Précédent'),
      k < tours.length - 1
        ? h('button', { class: 'btn principal', onclick: () => void montrer(k + 1) }, 'Suivant →')
        : h('button', { class: 'btn principal', onclick: () => void bilan() }, 'Bilan'),
    );
    panneau.replaceChildren(lettres, h('p', { class: 'note' }, 'Je cherche ce que tu pouvais jouer…'), nav);
    majMarges();

    const alt = await alternatives(k, position);
    if (moi !== jeton) return;
    const joue = t.coup;
    const meilleur = alt[0];
    const ecart = meilleur ? meilleur.points - points(joue) : 0;
    const verdict =
      !meilleur ? 'Aucun mot n’était possible avec ces lettres.'
      : ecart <= 0 ? 'Bravo, tu as trouvé le meilleur coup.'
      : joue.type === 'pose' ? `Tu pouvais marquer ${ecart} point${ecart > 1 ? 's' : ''} de plus.`
      : `Tu pouvais marquer ${meilleur.points} points.`;

    const boutons: HTMLElement[] = [];
    const choisir = (b: HTMLElement, c: CoupPose | null) => {
      boutons.forEach((x) => x.classList.toggle('actif', x === b));
      v.montrerFantomes(c ? c.poses : null);
    };
    const option = (etiquette: string, c: CoupPose | null, texte: string, pts: string, classe = '') => {
      const b = h('button', { class: `option-revue ${classe}` }, h('small', {}, etiquette), h('b', {}, texte), h('span', {}, pts));
      b.addEventListener('click', () => choisir(b, c));
      boutons.push(b);
      return b;
    };
    const tonCoup = joue.type === 'pose'
      ? option('Ton coup', joue, joue.mots.map((m) => m.mot).join(' + '), `${joue.points} pts`, 'joue')
      : option('Ton coup', null, joue.type === 'echange' ? `Échange de ${joue.lettres.length} lettre${joue.lettres.length > 1 ? 's' : ''}` : 'Tour passé', '0 pt', 'joue');
    const cleJoue = joue.type === 'pose' ? JSON.stringify(joue.poses) : '';
    const autres = alt
      .filter((c) => JSON.stringify(c.poses) !== cleJoue)
      .map((c, n) => {
        const d = c.points - points(joue);
        return option(n === 0 && ecart > 0 ? 'Le meilleur' : 'Aussi possible', c, c.mots.map((m) => m.mot).join(' + '), `${c.points} pts${d > 0 ? ` (+${d})` : ''}`, n === 0 && ecart > 0 ? 'meilleur' : '');
      });
    const aAfficher = ecart > 0 && autres.length ? autres[0] : tonCoup;
    const motVu = (ecart > 0 && meilleur ? meilleur : joue.type === 'pose' ? joue : null)?.mots[0]?.mot;
    panneau.replaceChildren(
      lettres,
      h('p', { class: `verdict-revue ${ecart <= 0 && meilleur ? 'bravo' : ''}` }, verdict,
        motVu ? h('a', { href: definition(motVu), target: '_blank', rel: 'noopener', class: 'lien' }, ` ${motVu} ?`) : ''),
      h('div', { class: 'options-revue' }, tonCoup, ...autres),
      nav,
    );
    aAfficher.click();
    majMarges();
  }

  async function bilan() {
    panneau.replaceChildren(h('p', { class: 'note' }, 'Je fais le bilan…'));
    let perdus = 0;
    let trouves = 0;
    let pire: { k: number; ecart: number; mot: string } | null = null;
    for (let k = 0; k < tours.length; k++) {
      const alt = await alternatives(k, rejouerPartie(partie, tours[k].i));
      const ecart = alt[0] ? alt[0].points - points(tours[k].t.coup) : 0;
      if (ecart <= 0) trouves++;
      else {
        perdus += ecart;
        if (!pire || ecart > pire.ecart) pire = { k, ecart, mot: alt[0].mots[0]?.mot ?? '' };
      }
    }
    const f = fenetre(h('div', { class: 'resultat-fin' },
      h('h2', {}, 'Bilan de la partie'),
      h('table', {},
        h('tr', {}, h('td', {}, 'Coups revus'), h('td', {}, String(tours.length))),
        h('tr', {}, h('td', {}, 'Meilleur coup trouvé'), h('td', {}, `${trouves} fois`)),
        h('tr', {}, h('td', {}, 'Points laissés en route'), h('td', {}, String(perdus))),
        pire ? h('tr', {}, h('td', {}, 'Le plus gros manque'), h('td', {}, `${pire.mot} (+${pire.ecart}) au coup ${pire.k + 1}`)) : '',
      ),
      h('div', { class: 'ligne-boutons' },
        pire ? h('button', { class: 'btn', onclick: () => { f.fermer(); void montrer(pire!.k); } }, 'Voir ce coup') : '',
        h('button', { class: 'btn principal', onclick: () => { f.fermer(); quitter(); } }, 'Terminer'),
      ),
    ));
    void montrer(courant);
  }

  await montrer(0);
}
