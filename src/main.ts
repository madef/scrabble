import './style.css';
import { Vue3D } from './vue3d/scene';
import { h, bouton, fenetre, icones, tuileMini, attendre } from './ui/dom';
import { stockage, type Profil } from './ui/stockage';
import { ecranReglages } from './ui/reglages';
import * as moteur from './moteur/client';
import { nouvellePartie, jouerCoup, echangePossible, rejouerPartie, JOKER } from './moteur/partie';
import { chargerCorrections, corriger, definition } from './ui/corrections';
import { ecranAdmin } from './ui/admin';
import { ouvrirRevue } from './ui/revue';
import { graineAleatoire } from './moteur/hasard';
import { valeurLettre } from './moteur/regles';
import type { Coup, Partie, Pose } from './moteur/types';

const app = document.getElementById('app')!;
const NIVEAUX = [
  { n: 1, nom: 'Débutant', desc: 'joue des coups simples' },
  { n: 2, nom: 'Moyen', desc: 'parmi ses meilleurs coups' },
  { n: 3, nom: 'Fort', desc: 'le meilleur coup' },
];
const nomNiveau = (n?: number) => NIVEAUX.find((x) => x.n === n)?.nom ?? '';

let moteurPret: Promise<void> | null = null;
function demarrerMoteur() {
  moteurPret ??= moteur.init().then(() => chargerCorrections().then(() => undefined));
  return moteurPret;
}

// ======================================================================== accueil
function accueil() {
  app.replaceChildren();
  const profil = stockage.profil();
  const ecran = h('div', { class: 'ecran accueil' });
  const logo = h('div', { class: 'logo' });
  [['L', 2, -4], ['E', 1, 2], ['T', 1, -1], ['T', 1, 3], ['R', 1, -2], ['E', 1, 1]].forEach(([l, v, r]) =>
    logo.append(h('span', { style: { '--r': `${r}deg` } as unknown as Record<string, string> }, String(l), h('small', {}, String(v)))),
  );
  ecran.append(logo, h('h1', {}, 'Lettre'));

  if (!profil) {
    ecran.append(h('p', { class: 'sous-titre' }, 'Un jeu de mots croisés contre l’ordinateur. Tout reste sur cet appareil : ni compte, ni serveur.'));
    const champ = h('input', { type: 'text', placeholder: 'Ton prénom', maxlength: '24', autocomplete: 'given-name' }) as HTMLInputElement;
    const valider = () => {
      const nom = champ.value.trim();
      if (!nom) return champ.focus();
      stockage.enregistrerProfil({ nom, creeLe: new Date().toISOString(), niveau: 1 });
      accueil();
    };
    champ.addEventListener('keydown', (e) => e.key === 'Enter' && valider());
    ecran.append(
      h('div', { class: 'panneau' },
        h('h2', {}, 'Bienvenue'),
        h('div', { class: 'champ' }, h('label', {}, 'Comment t’appelles-tu ?'), champ),
        h('div', { class: 'ligne-boutons' }, h('button', { class: 'btn principal', onclick: valider }, 'Commencer')),
      ),
    );
    app.append(ecran);
    setTimeout(() => champ.focus(), 50);
    return;
  }

  void demarrerMoteur(); // le dictionnaire se charge pendant qu'on choisit
  const parties = stockage.parties();
  const gagnees = parties.filter((p) => resultat(p) > 0).length;
  const meilleur = parties.reduce((m, p) => Math.max(m, p.joueurs[0].score), 0);
  ecran.append(h('p', { class: 'sous-titre' }, `Bonjour ${profil.nom} !`));

  const enCours = stockage.partieEnCours();
  let niveau = profil.niveau;
  const boutonsNiveau = NIVEAUX.map((x) => {
    const b = h('button', { class: x.n === niveau ? 'actif' : '', type: 'button' }, h('b', {}, x.nom), h('small', {}, x.desc));
    b.addEventListener('click', () => {
      niveau = x.n;
      boutonsNiveau.forEach((y) => y.classList.toggle('actif', y === b));
    });
    return b;
  });
  const jeu = h('div', { class: 'panneau' },
    h('h2', {}, enCours ? 'Partie en cours' : 'Nouvelle partie'),
    enCours ? h('p', { class: 'note' }, `Contre l’ordinateur (${nomNiveau(enCours.joueurs[1].niveau)}) : ${enCours.joueurs[0].score} à ${enCours.joueurs[1].score}, ${enCours.historique.length} coups joués.`) : null,
    enCours ? h('div', { class: 'ligne-boutons', style: { marginBottom: '18px' } }, h('button', { class: 'btn principal', onclick: () => ouvrirPartie(enCours) }, 'Reprendre')) : null,
    h('div', { class: 'champ' }, h('label', {}, enCours ? 'Ou en commencer une autre, contre :' : 'Contre l’ordinateur, niveau :'), h('div', { class: 'niveaux' }, ...boutonsNiveau)),
    h('div', { class: 'ligne-boutons' },
      h('button', {
        class: enCours ? 'btn' : 'btn principal',
        onclick: () => {
          if (enCours && !confirm('Abandonner la partie en cours ?')) return;
          if (enCours) stockage.archiver({ ...enCours, terminee: true, fin: new Date().toISOString() });
          stockage.enregistrerProfil({ ...profil, niveau });
          const partie = nouvellePartie(stockage.regles(), [
            { nom: profil.nom, ordinateur: false },
            { nom: 'Ordinateur', ordinateur: true, niveau },
          ], graineAleatoire());
          ouvrirPartie(partie);
        },
      }, 'Nouvelle partie'),
    ),
  );
  ecran.append(jeu);

  if (parties.length) {
    ecran.append(
      h('div', { class: 'panneau' },
        h('h2', {}, 'Mes parties'),
        h('div', { class: 'stats' },
          h('div', {}, h('b', {}, String(parties.length)), h('small', {}, 'parties')),
          h('div', {}, h('b', {}, String(gagnees)), h('small', {}, 'gagnées')),
          h('div', {}, h('b', {}, String(meilleur)), h('small', {}, 'meilleur score')),
        ),
        h('ul', { class: 'liste-parties' },
          ...parties.slice(0, 30).map((p) => {
            const r = resultat(p);
            return h('li', { class: 'cliquable', title: 'Revoir mes coups', onclick: () => void ouvrirRevue(app, p, accueil) },
              h('span', {}, new Date(p.debut).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }), ' · ', h('span', { class: 'note' }, nomNiveau(p.joueurs[1].niveau))),
              h('span', { class: r > 0 ? 'gagne' : r < 0 ? 'perdu' : '' }, `${p.joueurs[0].score} – ${p.joueurs[1].score}`, h('small', { class: 'note' }, '  revoir ›')),
            );
          }),
        ),
      ),
    );
  }
  ecran.append(
    h('div', { class: 'ligne-boutons', style: { marginTop: '14px' } },
      h('button', { class: 'lien', onclick: () => ecranReglages(app, accueil) }, 'Réglages du jeu'),
      h('button', {
        class: 'lien',
        onclick: () => {
          if (confirm('Effacer ton profil et toutes tes parties de cet appareil ?')) {
            stockage.oublierProfil();
            accueil();
          }
        },
      }, `Je ne suis pas ${profil.nom}`),
    ),
  );
  app.append(ecran);
}

function resultat(p: Partie) {
  return p.joueurs[0].score - p.joueurs[1].score;
}

// ======================================================================== jeu
let vue: Vue3D | null = null;

async function ouvrirPartie(depart: Partie) {
  app.replaceChildren();
  let partie = depart;
  const humain = partie.joueurs.findIndex((j) => !j.ordinateur);
  const ordi = 1 - humain;

  const toile = h('div', { class: 'toile' });
  const chargement = h('div', { class: 'chargement' }, 'Installation du plateau…');
  const scoreH = h('div', { class: 'score' });
  const scoreO = h('div', { class: 'score' });
  const sac = h('div', { class: 'sac' });
  const message = h('div', { class: 'message' });
  const journal = h('div', { class: 'journal', hidden: true });
  const boutonJouer = h('button', { class: 'btn principal', disabled: true, onclick: () => void jouerHumain() }) as HTMLButtonElement;
  const btnEchanger = bouton('', icones.echanger, 'Échanger', () => echanger());
  const btnPasser = bouton('', icones.passer, 'Passer', () => passer(), 'Passer mon tour');
  const btnRappeler = bouton('', icones.rappeler, 'Reprendre', () => vue!.rappeler(), 'Reprendre les lettres posées');
  const btnMelanger = bouton('', icones.melanger, 'Mélanger', () => { vue!.melanger(); rendreChevalet2d(); });
  // mode débutant : un bouton d'aide, sans limite
  const debutant = (partie.joueurs[ordi].niveau ?? 1) <= 1;
  const btnIndice = bouton('indice', icones.indice, 'Indice', () => void ouvrirIdees(), 'Des idées de mots');
  const barre = h('div', { class: 'barre' }, btnRappeler, btnMelanger, btnEchanger, btnPasser, debutant ? btnIndice : null, boutonJouer);
  const panneauIdees = h('div', { class: 'idees', hidden: true });
  const chevalet2d = h('div', { class: 'chevalet2d', hidden: true });
  const bulle = h('div', { class: 'bulle-plateau', hidden: true });
  const ecran = h('div', { class: 'jeu' },
    toile,
    h('div', { class: 'hud-haut' },
      h('button', { class: 'btn icone', title: 'Accueil', 'aria-label': 'Accueil', html: icones.menu, onclick: () => { vue?.rendu.setAnimationLoop(null); vue?.rendu.dispose(); vue = null; accueil(); } }),
      scoreH, scoreO, h('div', { class: 'espace' }), sac,
      h('button', { class: 'btn icone', title: 'Vue de dessus / inclinée', html: icones.vue, onclick: () => { localStorage.setItem('lettre.vue', vue!.basculerVue() ? 'dessus' : '3d'); rendreChevalet2d(); majMarges(); } }),
      h('button', { class: 'btn icone', title: 'Journal des coups', html: icones.journal, onclick: () => (journal.hidden = !journal.hidden) }),
    ),
    message, journal, panneauIdees, bulle,
    h('div', { class: 'hud-bas' }, chevalet2d, barre),
    chargement,
  );
  app.append(ecran);

  let verifSeq = 0;
  let avant2d: Set<number> | null = null; // lettres présentes dans le chevalet 2D au dernier affichage
  let bulleAncre: Pose[] = [];
  let bandeauReplie = localStorage.getItem('lettre.bandeau-replie') === '1';
  let dernierOrdi: Array<Node | string> = []; // ce que l'ordinateur vient de faire, rappelé dans le bandeau
  let coupPret: Extract<Coup, { type: 'pose' }> | null = null;
  vue = new Vue3D(toile, {
    posesChangees: (poses) => { rendreChevalet2d(); void apercu(poses); },
    demanderJoker: choisirJoker,
    appuiLong: (l, c) => menuTuile(l, c),
    cameraBougee: () => placerBulle(),
  });
  await Promise.all([vue.charger(), document.fonts.ready, demarrerMoteur()]);
  vue.construirePlateau(partie.regles);
  // la 3D est la vue d'ouverture ; si le joueur est passé en vue de dessus, il y reste d'une partie à l'autre
  vue.basculerVue(localStorage.getItem('lettre.vue') === 'dessus');
  if (params.has('maquette')) Object.assign(window, { vue, partieTest: () => partie, meilleur: () => moteur.meilleurs(partie, 1), grille: () => partie.grille.map((l) => l.map((c) => (c ? (c.joker ? c.lettre.toLowerCase() : c.lettre) : '.')).join(' ')) });
  const hudHaut = ecran.querySelector('.hud-haut') as HTMLElement;
  function majMarges() {
    if (!vue) return;
    const hEcran = ecran.clientHeight;
    const bas = (chevalet2d.hidden ? barre : chevalet2d).getBoundingClientRect().top;
    vue.marges = { haut: hudHaut.getBoundingClientRect().bottom + 40, bas: hEcran - bas + 6 };
    vue.cadrer();
  }
  new ResizeObserver(majMarges).observe(ecran);
  majMarges();
  dessiner(true);
  chargement.classList.add('fini');
  setTimeout(() => chargement.remove(), 600);
  consigne();
  if (partie.joueurs[partie.tour].ordinateur && !partie.terminee) void jouerOrdinateur();
  else if (partie.terminee) finDePartie();

  function dernieresCases(): Array<[number, number]> {
    const t = partie.historique[partie.historique.length - 1];
    return t && t.coup.type === 'pose' ? t.coup.poses.map((p) => [p.ligne, p.colonne] as [number, number]) : [];
  }

  function dessiner(chevaletAussi: boolean, ordreGarde?: string[]) {
    const v = vue!;
    const posees = dernieresCases();
    const dernierTour = partie.historique[partie.historique.length - 1];
    // les autres lettres des mots formés par le dernier coup (déjà sur le plateau avant lui)
    const duMot: Array<[number, number]> = [];
    if (dernierTour?.coup.type === 'pose') {
      for (const m of dernierTour.coup.mots.slice(0, 1))
        for (const [a, b] of m.cases) if (!posees.some(([x, y]) => x === a && y === b)) duMot.push([a, b]);
    }
    v.afficherGrille(partie.grille, posees, duMot);
    if (chevaletAussi) {
      let lettres = partie.joueurs[humain].chevalet.slice();
      if (ordreGarde) {
        // on garde l'ordre choisi par le joueur pour les lettres restées, les nouvelles à la fin
        const reste = lettres.slice();
        const debut: string[] = [];
        for (const l of ordreGarde) {
          const i = reste.indexOf(l);
          if (i >= 0) { debut.push(l); reste.splice(i, 1); }
        }
        lettres = [...debut, ...reste];
      }
      v.afficherChevalet(lettres);
      rendreChevalet2d();
    }
    v.afficherChevaletAdverse(partie.joueurs[ordi].chevalet.length);
    const dernier = (j: number) => {
      for (let i = partie.historique.length - 1; i >= 0; i--) {
        const t = partie.historique[i];
        if (t.joueur === j) return t.coup.type === 'pose' ? t.coup.points : null;
      }
      return null;
    };
    const carte = (el: HTMLElement, j: number, nom: string) => {
      const d = dernier(j);
      el.className = `score${partie.tour === j && !partie.terminee ? ' actif' : ''}`;
      el.replaceChildren(
        h('div', { class: 'nom' }, h('span', { class: 'point-trait' }), nom),
        h('div', { class: 'pts' }, String(partie.joueurs[j].score), d ? h('small', {}, `+${d}`) : null),
      );
    };
    carte(scoreH, humain, partie.joueurs[humain].nom);
    carte(scoreO, ordi, innerWidth < 640 ? 'Ordinateur' : `Ordinateur · ${nomNiveau(partie.joueurs[ordi].niveau)}`);
    sac.replaceChildren(h('b', {}, String(partie.sac.length)), 'dans le sac');
    btnEchanger.disabled = !echangePossible(partie) || partie.tour !== humain;
    btnPasser.disabled = partie.tour !== humain || partie.terminee;
    btnIndice.disabled = partie.tour !== humain || partie.terminee;
    if (partie.tour !== humain) fermerIdees();
    remplirJournal();
  }

  function remplirJournal() {
    const ol = h('ol', {});
    partie.historique.forEach((t, i) => {
      const qui = partie.joueurs[t.joueur].ordinateur ? '🖥' : '✍';
      const c = t.coup;
      const texte = c.type === 'pose' ? c.mots.map((m) => m.mot).join(', ') : c.type === 'echange' ? `échange (${c.lettres.length})` : 'passe';
      const libelle = c.type === 'pose'
        ? h('span', { class: 'mot' }, ...c.mots.flatMap((m, k) => [k ? ', ' : '', h('a', { href: definition(m.mot), target: '_blank', rel: 'noopener', title: 'Définition' }, m.mot)]))
        : h('span', { class: 'note' }, texte);
      ol.prepend(h('li', { title: `Coup ${i + 1}` }, h('span', { class: 'qui' }, qui), libelle, h('span', { class: 'pt' }, c.type === 'pose' ? String(c.points) : '')));
    });
    journal.replaceChildren(h('h3', {}, 'Journal'), partie.historique.length ? ol : h('p', { class: 'note' }, 'Aucun coup pour l’instant.'));
  }

  /** Bandeau du haut : à qui c'est le tour, en gros, et ce qu'il se passe, en dessous. */
  /** Bandeau : peut être replié (préférence gardée) ; replié, il ne montre que le titre, touché il se déplie. */
  function replier(oui: boolean) {
    bandeauReplie = oui;
    localStorage.setItem('lettre.bandeau-replie', oui ? '1' : '0');
    message.classList.toggle('replie', oui);
  }
  message.addEventListener('click', (e) => {
    if (bandeauReplie && !(e.target as HTMLElement).closest('a,button')) replier(false);
  });
  function annonce(qui: 'toi' | 'ordi' | 'fin', titre: string, ...detail: Array<Node | string>) {
    message.className = `message ${qui}${bandeauReplie ? ' replie' : ''}`;
    const fermer = h('button', { class: 'fermer-bandeau', 'aria-label': 'Replier', title: 'Replier', onclick: (e: Event) => { e.stopPropagation(); replier(true); } }, '×');
    message.replaceChildren(h('div', { class: 'titre-bandeau' }, h('strong', {}, titre), fermer), detail.length ? h('span', {}, ...detail) : '');
  }

  function consigne() {
    if (partie.terminee) return;
    if (partie.tour !== humain) return;
    const premier = partie.grille.every((l) => l.every((c) => !c));
    // la consigne ne sert qu'au tout début : après un premier mot posé, on ne la répète plus
    const aDejaJoue = localStorage.getItem('lettre.a-joue') === '1';
    annonce('toi', 'À toi de jouer', ...dernierOrdi, dernierOrdi.length ? ' ' : '',
      premier
        ? 'Glisse des lettres de ton chevalet sur le plateau, en passant par l’étoile du centre.'
        : aDejaJoue ? '' : 'Glisse des lettres de ton chevalet sur le plateau pour former un mot.');
  }

  function etatJouer(texte: string, actif: boolean, erreur = false) {
    boutonJouer.disabled = !actif;
    boutonJouer.classList.toggle('erreur', erreur);
    boutonJouer.innerHTML = `${actif ? icones.jouer : ''}<span>${texte}</span>`;
  }
  etatJouer('Jouer', false);

  async function apercu(poses: Pose[]) {
    const seq = ++verifSeq;
    coupPret = null;
    if (partie.tour !== humain || partie.terminee) return etatJouer('Jouer', false);
    bulle.hidden = true;
    if (!poses.length) {
      consigne();
      return etatJouer('Jouer', false);
    }
    const v = await moteur.verifier(partie, poses);
    if (seq !== verifSeq) return;
    if (v.ok) {
      coupPret = v.coup;
      etatJouer(`Jouer · ${v.coup.points}`, true);
      annonce('toi', 'À toi de jouer', v.coup.mots.map((m) => m.mot).join(' + '), ' → ', h('b', {}, `${v.coup.points} pts`), v.coup.primeTout ? ' (toutes les lettres !)' : '', '. Appuie sur « Jouer » pour valider.');
    } else {
      etatJouer(v.motsInconnus?.length ? 'Mot inconnu' : 'Pose invalide', false, true);
      consigne();
      if (v.motsInconnus?.length) {
        const inconnus = v.motsInconnus;
        montrerBulle(poses,
          h('b', {}, inconnus.join(', ')), inconnus.length > 1 ? ' n’existent pas dans le dictionnaire.' : ' n’existe pas dans le dictionnaire.',
          h('button', { class: 'lien-bulle', onclick: () => accepterMots(inconnus) }, 'Accepter quand même'));
      } else montrerBulle(poses, `${v.erreur[0].toUpperCase()}${v.erreur.slice(1)}.`);
    }
  }

  // ------------------------------------------------------------ bulle posée sur le plateau
  function montrerBulle(poses: Pose[], ...contenu: Array<Node | string>) {
    bulleAncre = poses;
    bulle.replaceChildren(h('div', {}, ...contenu));
    bulle.hidden = false;
    placerBulle();
  }
  function placerBulle() {
    if (bulle.hidden || !vue || !bulleAncre.length) return;
    // au-dessus de la lettre posée la plus haute à l'écran
    const points = bulleAncre.map((p) => vue!.ecran({ ligne: p.ligne, colonne: p.colonne }));
    const haut = points.reduce((a, b) => (b.y < a.y ? b : a));
    const bas = points.reduce((a, b) => (b.y > a.y ? b : a));
    const x = points.reduce((s, p) => s + p.x, 0) / points.length;
    const r = ecran.getBoundingClientRect();
    const demi = bulle.offsetWidth / 2 + 8;
    bulle.style.left = `${Math.max(demi, Math.min(r.width - demi, x - r.left))}px`;
    // au-dessus des lettres, sauf s'il n'y a pas la place sous le bandeau : alors en dessous
    const limite = message.getBoundingClientRect().bottom - r.top + 8;
    const dessus = haut.y - r.top - 26 - bulle.offsetHeight > limite;
    bulle.classList.toggle('dessous', !dessus);
    bulle.style.top = dessus ? `${haut.y - r.top - 26}px` : `${bas.y - r.top + 26}px`;
    // la flèche reste pointée sur les lettres même quand la bulle est décalée sur le côté
    bulle.style.setProperty('--fleche', `${x - r.left - parseFloat(bulle.style.left) + bulle.offsetWidth / 2}px`);
  }

  // ------------------------------------------------------------ chevalet en 2D (vue de dessus)
  function rendreChevalet2d() {
    const v = vue;
    const actif = !!v && v.dessus;
    const change = chevalet2d.hidden === actif;
    chevalet2d.hidden = !actif;
    if (change) requestAnimationFrame(majMarges);
    if (!v || !actif) return;
    const choisi = v.indexSelectionne;
    const presentes = v.tuilesChevalet();
    // une lettre qui revient du plateau : on la voit grandir à sa place dans le chevalet
    const revenues = new Set(presentes.map((x) => x.index).filter((i) => avant2d !== null && !avant2d.has(i)));
    avant2d = new Set(presentes.map((x) => x.index));
    chevalet2d.replaceChildren(
      ...presentes.map(({ index, lettre }) => {
        const t = tuileMini(lettre, lettre === JOKER ? 0 : valeurLettre(partie.regles, lettre));
        if (index === choisi) t.classList.add('choisie');
        if (revenues.has(index)) t.classList.add('revient');
        t.addEventListener('pointerdown', (e) => glisser2d(e, t, index));
        return t;
      }),
    );
  }

  function glisser2d(e: PointerEvent, el: HTMLElement, index: number) {
    if (v_verrouillee()) return;
    e.preventDefault();
    const depart = { x: e.clientX, y: e.clientY };
    let fantome: HTMLElement | null = null;
    // la tuile qui suit le doigt a la taille d'une case du plateau et flotte au-dessus du doigt, sur la case visée
    const a0 = vue!.ecran({ ligne: 0, colonne: 0 });
    const a1 = vue!.ecran({ ligne: 0, colonne: 1 });
    const caseEcran = Math.max(14, Math.hypot(a1.x - a0.x, a1.y - a0.y));
    const decalage = Math.max(56, caseEcran * 2.2);
    const bouge = (m: PointerEvent) => {
      if (!fantome && Math.hypot(m.clientX - depart.x, m.clientY - depart.y) < 6) return;
      if (!fantome) {
        fantome = el.cloneNode(true) as HTMLElement;
        fantome.classList.add('tuile-volante');
        fantome.style.setProperty('--cote', `${caseEcran}px`);
        document.body.append(fantome);
        el.style.opacity = '0.3';
      }
      fantome.style.left = `${m.clientX}px`;
      fantome.style.top = `${m.clientY - decalage}px`;
      vue!.survolEcran(m.clientX, m.clientY - decalage);
    };
    const fin = (u: PointerEvent) => {
      window.removeEventListener('pointermove', bouge);
      window.removeEventListener('pointerup', fin);
      window.removeEventListener('pointercancel', fin);
      if (fantome) {
        fantome.remove();
        el.style.opacity = '';
        if (!vue!.poserDepuisEcran(index, u.clientX, u.clientY - decalage)) vue!.survolEcran(null);
      } else {
        // simple appui : sélection, puis appui sur une case du plateau
        vue!.selectionnerIndex(vue!.indexSelectionne === index ? null : index);
      }
      rendreChevalet2d();
    };
    window.addEventListener('pointermove', bouge);
    window.addEventListener('pointerup', fin);
    window.addEventListener('pointercancel', fin);
  }
  const v_verrouillee = () => !vue || vue.verrouille || partie.tour !== humain;

  // ------------------------------------------------------------ appui sur une lettre jouée
  function menuTuile(l: number, c: number) {
    const dans = (coup: Extract<Coup, { type: 'pose' }>) => coup.mots.some((m) => m.cases.some(([a, b]) => a === l && b === c));
    const dernier = partie.historique[partie.historique.length - 1];
    // le mot que l'ordinateur vient de jouer : on peut le refuser
    if (dernier?.joueur === ordi && dernier.coup.type === 'pose' && partie.tour === humain && !partie.terminee && dans(dernier.coup)) {
      const coup = dernier.coup;
      const f = fenetre(h('div', {},
        h('h2', {}, `${coup.mots[0]?.mot ?? ''} : ${coup.points} points`),
        h('p', {}, `L’ordinateur a posé ${coup.poses.length} lettre${coup.poses.length > 1 ? 's' : ''}${coup.mots.length > 1 ? ` et formé aussi ${coup.mots.slice(1).map((m) => m.mot).join(', ')}` : ''}.`),
        ...coup.mots.map((m) =>
          h('div', { class: 'ligne-mot' },
            h('b', {}, m.mot),
            h('a', { href: definition(m.mot), target: '_blank', rel: 'noopener', class: 'lien' }, 'définition'),
            h('button', { class: 'btn petit refuser', onclick: () => { f.fermer(); void refuserMot(m.mot); } }, 'Refuser ce mot'),
          ),
        ),
        h('p', { class: 'note', style: { marginTop: '10px' } }, 'Un mot refusé est retiré du dictionnaire pour tout le monde : l’ordinateur reprend ses lettres et rejoue.'),
        h('div', { class: 'ligne-boutons' }, h('button', { class: 'btn', onclick: () => f.fermer() }, 'Fermer')),
      ));
      return;
    }
    // ailleurs : seulement ce que le coup a rapporté, sans rien pouvoir changer
    let coup: Extract<Coup, { type: 'pose' }> | null = null;
    for (const t of partie.historique) if (t.coup.type === 'pose' && t.coup.poses.some((p) => p.ligne === l && p.colonne === c)) coup = t.coup;
    if (!coup) return;
    const f = fenetre(h('div', {},
      h('h2', {}, `${coup.mots[0]?.mot ?? ''} : ${coup.points} points`),
      coup.mots.length > 1 ? h('p', {}, `Avec ${coup.mots.slice(1).map((m) => `${m.mot} (${m.points})`).join(', ')}.`) : '',
      h('p', {}, ...coup.mots.map((m) => h('a', { href: definition(m.mot), target: '_blank', rel: 'noopener', class: 'lien' }, `définition de ${m.mot}`))),
      h('div', { class: 'ligne-boutons' }, h('button', { class: 'btn', onclick: () => f.fermer() }, 'Fermer')),
    ));
  }

  /** Mot refusé : retiré pour tout le monde ; si l'ordinateur vient de le jouer, il reprend son coup et rejoue. */
  async function refuserMot(mot: string) {
    try {
      await corriger(mot, 'retirer', partie.joueurs[humain].nom, 'refusé par appui long');
    } catch (e) {
      alert(`Impossible d’enregistrer : ${e instanceof Error ? e.message : e}`);
      return;
    }
    const d = partie.historique[partie.historique.length - 1];
    if (d?.joueur === ordi && d.coup.type === 'pose' && d.coup.mots.some((m) => m.mot === mot) && partie.tour === humain) {
      const ordre = vue!.ordreChevalet().concat(vue!.poses().map((p) => (p.joker ? JOKER : p.lettre)));
      partie = rejouerPartie(partie, partie.historique.length - 1);
      stockage.enregistrerPartieEnCours(partie);
      dernierOrdi = [];
      dessiner(true, ordre);
      annonce('ordi', 'Au tour de l’ordinateur', `${mot} est refusé : l’ordinateur reprend son coup.`);
      await attendre(900);
      await jouerOrdinateur();
    } else {
      annonce('toi', 'À toi de jouer', `${mot} ne sera plus accepté dans les prochains coups (il reste sur le plateau).`);
    }
  }

  /** Le joueur affirme que ces mots existent : ils sont ajoutés pour tout le monde (visible par l'administrateur). */
  function accepterMots(mots: string[]) {
    const liste = mots.join(', ');
    const f = fenetre(h('div', {},
      h('h2', {}, mots.length > 1 ? 'Accepter ces mots ?' : 'Accepter ce mot ?'),
      h('p', {}, `${liste} sera ajouté au dictionnaire du jeu, pour tous les joueurs. L’administrateur verra cet ajout et pourra l’annuler.`),
      h('p', {}, ...mots.map((m) => h('a', { href: definition(m), target: '_blank', rel: 'noopener', class: 'lien' }, `Chercher ${m} dans le Wiktionnaire`))),
      h('div', { class: 'ligne-boutons' },
        h('button', { class: 'btn', onclick: () => f.fermer() }, 'Annuler'),
        h('button', {
          class: 'btn principal',
          onclick: async () => {
            f.fermer();
            try {
              for (const m of mots) await corriger(m, 'ajouter', partie.joueurs[humain].nom, `refusé pendant une partie`);
            } catch (e) {
              alert(`Impossible d’enregistrer : ${e instanceof Error ? e.message : e}`);
            }
            void apercu(vue!.poses());
          },
        }, 'Accepter'),
      ),
    ));
  }

  // ------------------------------------------------------------ aide (mode débutant)
  const NOM_BONUS: Record<string, string> = { L2: 'Lettre ×2', L3: 'Lettre ×3', M2: 'Mot ×2', M3: 'Mot ×3' };
  const TITRES: Record<string, string> = {
    facile: 'Un mot facile',
    bonus: 'Sur une case bonus',
    garde: 'En gardant tes bonnes lettres',
    beau: 'Le plus beau coup',
  };

  function fermerIdees() {
    panneauIdees.hidden = true;
    panneauIdees.classList.remove('replie');
    vue?.montrerFantomes(null);
  }

  function noterAide(genre: string, montree: boolean) {
    const aides = [...(partie.aides ?? [])];
    const tour = partie.historique.length;
    const deja = aides.find((a) => a.tour === tour && a.genre === genre);
    if (deja) deja.montree ||= montree;
    else aides.push({ tour, genre, montree });
    partie = { ...partie, aides };
    stockage.enregistrerPartieEnCours(partie);
  }

  async function ouvrirIdees() {
    if (partie.tour !== humain || partie.terminee) return;
    if (!panneauIdees.hidden) return fermerIdees();
    panneauIdees.hidden = false;
    const fermer = h('button', { class: 'btn icone fermer', 'aria-label': 'Fermer', onclick: fermerIdees }, '×');
    panneauIdees.replaceChildren(h('div', { class: 'entete-idees' }, h('h3', {}, 'Des idées'), fermer), h('p', { class: 'note' }, 'Je cherche…'));
    const liste = await moteur.idees(partie);
    if (panneauIdees.hidden) return;
    if (!liste.length) {
      panneauIdees.replaceChildren(h('div', { class: 'entete-idees' }, h('h3', {}, 'Des idées'), fermer),
        h('p', {}, 'Je ne trouve aucun mot avec ces lettres. Tu peux échanger des lettres.'));
      return;
    }
    const cartes = liste.map((idee) => {
      const n = idee.mot.length;
      const sens = idee.horizontal ? 'à l’horizontale' : 'à la verticale';
      const avec = idee.lettreCle ? `, avec ton ${idee.lettreCle}` : '';
      const surBonus = idee.bonus ? `, qui passe sur une case ${NOM_BONUS[idee.bonus]}` : '';
      const garde = idee.garde.includes('?') ? 'ton joker' : idee.garde.includes('S') ? 'ton S' : 'tes bonnes lettres';
      const texte =
        idee.genre === 'facile' ? `Un petit mot de ${n} lettres${avec}, ${sens}.`
        : idee.genre === 'bonus' ? `Un mot de ${n} lettres${surBonus}${avec}.`
        : idee.genre === 'garde' ? `Un mot de ${n} lettres qui garde ${garde} pour plus tard.`
        : `Un mot de ${n} lettres${avec}${surBonus}.`;
      const corps = h('div', { class: 'corps-idee' }, h('p', {}, texte));
      const carte = h('div', { class: `idee ${idee.genre}` },
        h('div', { class: 'haut-idee' }, h('b', {}, TITRES[idee.genre]), h('span', { class: 'points-idee' }, `${idee.coup.points} pts`)),
        corps,
      );
      const montrer = h('button', { class: 'btn petit' }, 'Montrer');
      montrer.addEventListener('click', () => {
        // une seule idée montrée à la fois ; le panneau se replie pour laisser voir le plateau
        panneauIdees.querySelectorAll('.idee.ouverte').forEach((x) => x !== carte && x.classList.remove('ouverte'));
        carte.classList.add('ouverte');
        panneauIdees.classList.add('replie');
        vue!.montrerFantomes(idee.coup.poses);
        noterAide(idee.genre, true);
        corps.replaceChildren(
          h('div', { class: 'mot-idee' }, ...idee.mot.split('').map((l) => h('span', {}, l)),
            idee.coup.mots.length > 1 ? h('small', { class: 'note' }, ` + ${idee.coup.mots.slice(1).map((m) => m.mot).join(', ')}`) : ''),
          h('div', { class: 'ligne-boutons' },
            h('button', { class: 'btn petit', onclick: () => { panneauIdees.classList.remove('replie'); carte.classList.remove('ouverte'); vue!.montrerFantomes(null); corps.replaceChildren(h('p', {}, texte), montrer); } }, 'Autres idées'),
            h('button', { class: 'btn principal petit', onclick: () => { vue!.poserCoup(idee.coup.poses); fermerIdees(); } }, 'Le poser'),
          ),
        );
      });
      corps.append(montrer);
      noterAide(idee.genre, false);
      return carte;
    });
    panneauIdees.replaceChildren(h('div', { class: 'entete-idees' }, h('h3', {}, 'Des idées'), fermer), ...cartes);
  }

  async function appliquer(coup: Coup) {
    partie = jouerCoup(partie, coup);
    stockage.enregistrerPartieEnCours(partie.terminee ? null : partie);
    if (partie.terminee) stockage.archiver(partie);
  }

  async function jouerHumain() {
    if (!coupPret || partie.tour !== humain) return;
    fermerIdees();
    const ordre = vue!.ordreChevalet();
    const coup = coupPret;
    coupPret = null;
    etatJouer('Jouer', false);
    await appliquer(coup);
    localStorage.setItem('lettre.a-joue', '1');
    dessiner(true, ordre);
    if (partie.terminee) return finDePartie();
    await jouerOrdinateur();
  }

  async function jouerOrdinateur() {
    const v = vue!;
    v.verrouille = true;
    barre.style.opacity = '0.6';
    annonce('ordi', 'Au tour de l’ordinateur', 'Il cherche son mot', h('span', { class: 'reflexion' }, h('i'), h('i'), h('i')));
    const debut = performance.now();
    const coup = await moteur.coupOrdinateur(partie, partie.joueurs[ordi].niveau);
    await attendre(Math.max(0, 1400 - (performance.now() - debut)));
    if (coup.type === 'pose') {
      annonce('ordi', 'Au tour de l’ordinateur', 'Il pose ', h('b', {}, coup.mots[0]?.mot ?? ''), '…');
      await v.animerPoseAdverse(coup.poses);
      await attendre(300);
    }
    const ordre = v.ordreChevalet();
    const posesEnCours = v.poses();
    await appliquer(coup);
    dernierOrdi =
      coup.type === 'pose'
        ? ['L’ordinateur a joué ', h('b', {}, coup.mots.map((m) => m.mot).join(', ')), ` (${coup.points} pts).`]
        : coup.type === 'echange'
          ? [`L’ordinateur a échangé ${coup.lettres.length} lettre${coup.lettres.length > 1 ? 's' : ''}.`]
          : ['L’ordinateur a passé son tour.'];
    dessiner(true, [...ordre, ...posesEnCours.map((p) => (p.joker ? JOKER : p.lettre))]);
    consigne();
    v.verrouille = false;
    barre.style.opacity = '';
    if (partie.terminee) finDePartie();
  }

  function echanger() {
    if (!echangePossible(partie)) return;
    const lettres = vue!.ordreChevalet().concat(vue!.poses().map((p) => (p.joker ? JOKER : p.lettre)));
    const choisies = new Set<number>();
    const rang = h('div', { class: 'rang-tuiles' });
    const ok = h('button', { class: 'btn principal', disabled: true }, 'Échanger') as HTMLButtonElement;
    lettres.forEach((l, i) => {
      const t = tuileMini(l, l === JOKER ? 0 : valeurLettre(partie.regles, l));
      t.addEventListener('click', () => {
        if (choisies.has(i)) choisies.delete(i);
        else choisies.add(i);
        t.classList.toggle('choisie', choisies.has(i));
        ok.disabled = !choisies.size;
        ok.textContent = choisies.size ? `Échanger ${choisies.size} lettre${choisies.size > 1 ? 's' : ''}` : 'Échanger';
      });
      rang.append(t);
    });
    const f = fenetre(h('div', {},
      h('h2', {}, 'Échanger des lettres'),
      h('p', {}, 'Choisis les lettres à remettre dans le sac. Tu passes ton tour.'),
      rang,
      h('div', { class: 'ligne-boutons' }, h('button', { class: 'btn', onclick: () => f.fermer() }, 'Annuler'), ok),
    ));
    ok.addEventListener('click', async () => {
      f.fermer();
      const garde = lettres.filter((_, i) => !choisies.has(i));
      await appliquer({ type: 'echange', lettres: [...choisies].map((i) => lettres[i]) });
      dessiner(true, garde);
      if (partie.terminee) return finDePartie();
      await jouerOrdinateur();
    });
  }

  function passer() {
    const f = fenetre(h('div', {},
      h('h2', {}, 'Passer ton tour ?'),
      h('p', {}, `La partie s’arrête après ${partie.regles.passesFin} tours passés ou échangés de suite.`),
      h('div', { class: 'ligne-boutons' },
        h('button', { class: 'btn', onclick: () => f.fermer() }, 'Annuler'),
        h('button', {
          class: 'btn principal',
          onclick: async () => {
            f.fermer();
            const ordre = vue!.ordreChevalet().concat(vue!.poses().map((p) => (p.joker ? JOKER : p.lettre)));
            await appliquer({ type: 'passe' });
            dessiner(true, ordre);
            if (partie.terminee) return finDePartie();
            await jouerOrdinateur();
          },
        }, 'Passer'),
      ),
    ));
  }

  function finDePartie() {
    dessiner(false);
    const r = resultat(partie);
    annonce('fin', 'Partie terminée', r > 0 ? 'Tu as gagné !' : r < 0 ? 'L’ordinateur a gagné.' : 'Égalité.');
    const aj = partie.ajustementsFin ?? [0, 0];
    const f = fenetre(h('div', { class: 'resultat-fin' },
      h('h2', {}, r > 0 ? 'Victoire !' : r < 0 ? 'L’ordinateur gagne' : 'Égalité'),
      h('div', { class: 'grand' }, `${partie.joueurs[humain].score} – ${partie.joueurs[ordi].score}`),
      h('table', {},
        h('tr', {}, h('td', {}, 'Coups joués'), h('td', {}, String(partie.historique.length))),
        h('tr', {}, h('td', {}, 'Ton meilleur coup'), h('td', {}, meilleurCoup(humain))),
        h('tr', {}, h('td', {}, 'Lettres restantes (toi / ordi)'), h('td', {}, `${aj[humain] >= 0 ? '+' : ''}${aj[humain]} / ${aj[ordi] >= 0 ? '+' : ''}${aj[ordi]}`)),
      ),
      h('div', { class: 'ligne-boutons' },
        h('button', { class: 'btn', onclick: () => { f.fermer(); } }, 'Voir le plateau'),
        h('button', { class: 'btn', onclick: () => { f.fermer(); const p = partie; vue?.rendu.setAnimationLoop(null); vue?.rendu.dispose(); vue = null; void ouvrirRevue(app, p, accueil); } }, 'Revoir mes coups'),
        h('button', { class: 'btn principal', onclick: () => { f.fermer(); vue?.rendu.setAnimationLoop(null); vue?.rendu.dispose(); vue = null; accueil(); } }, 'Accueil'),
      ),
    ));
  }

  function meilleurCoup(j: number) {
    let best: Extract<Coup, { type: 'pose' }> | null = null;
    for (const t of partie.historique) if (t.joueur === j && t.coup.type === 'pose' && (!best || t.coup.points > best.points)) best = t.coup;
    return best ? `${best.mots[0]?.mot} (${best.points})` : '—';
  }
}

function choisirJoker(): Promise<string | null> {
  return new Promise((resolve) => {
    const grille = h('div', { class: 'alphabet' });
    let fini = false;
    const f = fenetre(h('div', {}, h('h2', {}, 'Lettre blanche'), h('p', {}, 'Quelle lettre doit-elle remplacer ?'), grille, h('div', { class: 'ligne-boutons' }, h('button', { class: 'btn', onclick: () => { fini = true; f.fermer(); resolve(null); } }, 'Annuler'))), false);
    for (const l of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
      const t = tuileMini(l);
      t.addEventListener('click', () => {
        if (fini) return;
        fini = true;
        f.fermer();
        resolve(l);
      });
      grille.append(t);
    }
  });
}

// ======================================================================== départ
for (const ev of ['gesturestart', 'gesturechange']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });

const params = new URLSearchParams(location.search);
if (params.has('maquette')) void maquette(Number(params.get('maquette')) || 0);
else if (location.pathname.replace(/\/+$/, '') === '/admin') void ecranAdmin(app);
else accueil();

/** Pour les maquettes et les essais : une partie avancée de n coups (joués par l'ordinateur des deux côtés). */
async function maquette(coups: number) {
  if (!stockage.profil()) stockage.enregistrerProfil({ nom: 'Maxence', creeLe: new Date().toISOString(), niveau: 2 });
  await demarrerMoteur();
  let p = nouvellePartie(stockage.regles(), [{ nom: stockage.profil()!.nom, ordinateur: false }, { nom: 'Ordinateur', ordinateur: true, niveau: Number(params.get('niveau')) || 2 }], 20261223);
  for (let i = 0; i < coups && !p.terminee; i++) p = jouerCoup(p, await moteur.coupOrdinateur(p, 3));
  if (p.tour !== 0 && !p.terminee) p = jouerCoup(p, await moteur.coupOrdinateur(p, 3));
  if (params.has('revue')) return ouvrirRevue(app, p, accueil); // essai de la revue sur cette partie
  await ouvrirPartie(p);
}

export type { Profil };
