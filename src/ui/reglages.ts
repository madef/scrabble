// Page « Réglages du jeu » : grille, cases bonus, lettres, chevalet. Tout est libre.
import { h } from './dom';
import { stockage } from './stockage';
import { reglesParDefaut, type Bonus, type Regles } from '../moteur/regles';
import { COULEURS_BONUS } from '../vue3d/textures';

const TYPES: Array<{ b: Bonus; nom: string; fond: string; texte: string }> = [
  { b: '', nom: 'Case simple', fond: '#2f4539', texte: '#cfd8cc' },
  ...(['L2', 'L3', 'M2', 'M3'] as const).map((b) => ({ b, nom: COULEURS_BONUS[b].nom.replace('\n', ' '), fond: COULEURS_BONUS[b].fond, texte: COULEURS_BONUS[b].texte })),
];

export function ecranReglages(app: HTMLElement, retour: () => void) {
  let r: Regles = structuredClone(stockage.regles());
  let pinceau: Bonus = 'M2';
  let symetrie = true;
  let modeDepart = false;
  app.replaceChildren();
  const ecran = h('div', { class: 'ecran reglages' });
  app.append(ecran);

  const grille = h('div', { class: 'grille-edit' });
  const tableLettres = h('tbody');
  const total = h('span');
  const infoGrille = h('p', { class: 'note' });

  function redessinerGrille() {
    const n = r.taille;
    grille.style.gridTemplateColumns = `repeat(${n}, 1fr)`;
    grille.replaceChildren();
    const compte: Record<string, number> = {};
    for (let l = 0; l < n; l++)
      for (let c = 0; c < n; c++) {
        const b = r.bonus[l][c];
        compte[b] = (compte[b] ?? 0) + 1;
        const t = TYPES.find((x) => x.b === b)!;
        const d = h('div', { style: { background: t.fond, color: t.texte }, 'data-l': l, 'data-c': c }, b ? b.replace('L', 'L').replace('M', 'M') : '');
        if (l === r.depart[0] && c === r.depart[1]) d.textContent = '★';
        grille.append(d);
      }
    infoGrille.textContent = `${n} × ${n} — ${['M3', 'M2', 'L3', 'L2'].map((b) => `${compte[b] ?? 0} ${b}`).join(', ')}. Départ en ligne ${r.depart[0] + 1}, colonne ${r.depart[1] + 1}.`;
  }

  function peindre(l: number, c: number) {
    if (modeDepart) {
      r.depart = [l, c];
      modeDepart = false;
      btnDepart.classList.remove('actif');
    } else {
      const n = r.taille - 1;
      const cases = symetrie ? [[l, c], [c, l], [l, n - c], [n - l, c], [n - l, n - c], [c, n - l], [n - c, l], [n - c, n - l]] : [[l, c]];
      for (const [x, y] of cases) r.bonus[x][y] = pinceau;
    }
    redessinerGrille();
  }
  let peint = false;
  grille.addEventListener('pointerdown', (e) => {
    const d = (e.target as HTMLElement).closest('[data-l]') as HTMLElement | null;
    if (!d) return;
    peint = true;
    peindre(+d.dataset.l!, +d.dataset.c!);
  });
  grille.addEventListener('pointermove', (e) => {
    if (!peint || modeDepart) return;
    const d = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest('[data-l]') as HTMLElement | null;
    if (d && r.bonus[+d.dataset.l!][+d.dataset.c!] !== pinceau) peindre(+d.dataset.l!, +d.dataset.c!);
  });
  window.addEventListener('pointerup', () => (peint = false));

  const palette = h('div', { class: 'palette' });
  const btnDepart = h('button', { style: { background: '#3b2a1c', color: '#f1e8d4' }, onclick: () => { modeDepart = !modeDepart; btnDepart.classList.toggle('actif', modeDepart); } }, '★ Case de départ');
  for (const t of TYPES) {
    const b = h('button', { style: { background: t.fond, color: t.texte }, class: t.b === pinceau ? 'actif' : '' }, t.nom);
    b.addEventListener('click', () => {
      pinceau = t.b;
      modeDepart = false;
      btnDepart.classList.remove('actif');
      palette.querySelectorAll('button').forEach((x) => x.classList.toggle('actif', x === b));
    });
    palette.append(b);
  }
  palette.append(btnDepart);

  const champTaille = h('input', { type: 'number', min: '7', max: '21', value: String(r.taille) }) as HTMLInputElement;
  champTaille.addEventListener('change', () => {
    const n = Math.max(7, Math.min(21, Math.round(+champTaille.value || 15)));
    champTaille.value = String(n);
    const ancien = r.bonus;
    r.taille = n;
    r.bonus = Array.from({ length: n }, (_, l) => Array.from({ length: n }, (_, c) => ancien[l]?.[c] ?? ''));
    const m = (n - 1) >> 1;
    if (r.depart[0] >= n || r.depart[1] >= n) r.depart = [m, m];
    redessinerGrille();
  });
  const caseSym = h('input', { type: 'checkbox', checked: true }) as HTMLInputElement;
  caseSym.addEventListener('change', () => (symetrie = caseSym.checked));

  function redessinerLettres() {
    tableLettres.replaceChildren();
    let nb = 0;
    r.lettres.forEach((lt, i) => {
      nb += lt.nombre;
      const nombre = h('input', { type: 'number', min: '0', max: '40', value: String(lt.nombre) }) as HTMLInputElement;
      const valeur = h('input', { type: 'number', min: '0', max: '50', value: String(lt.valeur) }) as HTMLInputElement;
      nombre.addEventListener('change', () => { r.lettres[i].nombre = Math.max(0, +nombre.value | 0); redessinerLettres(); });
      valeur.addEventListener('change', () => { r.lettres[i].valeur = Math.max(0, +valeur.value | 0); });
      tableLettres.append(h('tr', {}, h('td', { class: 'lt' }, lt.lettre === '?' ? 'Blanche' : lt.lettre), h('td', {}, nombre), h('td', {}, valeur)));
    });
    total.textContent = `${nb} lettres dans le sac`;
  }

  const champChevalet = h('input', { type: 'number', min: '4', max: '10', value: String(r.chevalet) }) as HTMLInputElement;
  champChevalet.addEventListener('change', () => (r.chevalet = Math.max(4, Math.min(10, +champChevalet.value | 0))));
  const champPrime = h('input', { type: 'number', min: '0', max: '200', value: String(r.primeTout) }) as HTMLInputElement;
  champPrime.addEventListener('change', () => (r.primeTout = Math.max(0, +champPrime.value | 0)));

  function enregistrer() {
    stockage.enregistrerRegles(r);
    retour();
  }
  function exporter() {
    const blob = new Blob([JSON.stringify(r, null, 1)], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: 'lettre-reglages.json' });
    a.click();
  }
  function importer() {
    const f = h('input', { type: 'file', accept: 'application/json,.json' }) as HTMLInputElement;
    f.addEventListener('change', async () => {
      try {
        const lu = JSON.parse(await f.files![0].text()) as Regles;
        if (!lu.bonus || !lu.lettres || !lu.taille) throw new Error('format');
        r = { ...reglesParDefaut(), ...lu };
        champTaille.value = String(r.taille);
        champChevalet.value = String(r.chevalet);
        champPrime.value = String(r.primeTout);
        redessinerGrille();
        redessinerLettres();
      } catch {
        alert('Ce fichier ne contient pas de réglages valides.');
      }
    });
    f.click();
  }

  ecran.append(
    h('div', { class: 'entete' },
      h('button', { class: 'btn', onclick: retour }, '← Retour'),
      h('h1', {}, 'Réglages du jeu'),
      h('button', { class: 'btn principal', onclick: enregistrer }, 'Enregistrer'),
    ),
    h('div', { class: 'colonnes' },
      h('div', { class: 'panneau' },
        h('h2', {}, 'Grille'),
        h('div', { class: 'ligne' },
          h('div', { class: 'champ' }, h('label', {}, 'Taille'), champTaille),
          h('div', { class: 'champ' }, h('label', {}, 'Symétrie'), h('label', { style: { display: 'flex', gap: '8px', alignItems: 'center', paddingTop: '10px' } }, caseSym, 'peindre en miroir')),
        ),
        palette,
        grille,
        infoGrille,
      ),
      h('div', {},
        h('div', { class: 'panneau' },
          h('h2', {}, 'Lettres'),
          h('p', { class: 'note' }, total),
          h('table', { class: 'table-lettres' }, h('thead', {}, h('tr', {}, h('th', {}, 'Lettre'), h('th', {}, 'Nombre'), h('th', {}, 'Points'))), tableLettres),
        ),
        h('div', { class: 'panneau', style: { marginTop: '16px' } },
          h('h2', {}, 'Règles'),
          h('div', { class: 'ligne' },
            h('div', { class: 'champ' }, h('label', {}, 'Lettres sur le chevalet'), champChevalet),
            h('div', { class: 'champ' }, h('label', {}, 'Prime si toutes posées'), champPrime),
          ),
          h('p', { class: 'note' }, 'Les réglages s’appliquent aux nouvelles parties. Ils restent sur cet appareil ; exporte-les pour les garder ou les copier ailleurs.'),
          h('div', { class: 'ligne-boutons' },
            h('button', { class: 'btn', onclick: exporter }, 'Exporter'),
            h('button', { class: 'btn', onclick: importer }, 'Importer'),
            h('button', { class: 'btn', onclick: () => { if (confirm('Revenir aux réglages d’origine ?')) { r = reglesParDefaut(); champTaille.value = '15'; champChevalet.value = String(r.chevalet); champPrime.value = String(r.primeTout); redessinerGrille(); redessinerLettres(); } } }, 'Origine'),
          ),
        ),
      ),
    ),
  );
  redessinerGrille();
  redessinerLettres();
}
