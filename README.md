# Lettre

Jeu de mots croisés en 3D, humain contre ordinateur, entièrement dans le navigateur
(profil, parties et réglages en localStorage, aucun serveur applicatif).

- `src/moteur/` : règles, dictionnaire (DAWG), générateur de coups, ordinateur (niveaux 1 à 3), Web Worker.
- `src/vue3d/` : scène three.js (plateau, tuiles, chevalet, glisser-déposer).
- `src/ui/` : écrans, stockage local, page de réglages (grille, cases bonus, lettres : tout est modifiable).
- `blender/modeles.py` : fabrique `public/modeles/` (tuile, chevalet, textures de bois) :
  `~/bin/blender -b -P blender/modeles.py -- public/modeles`
- `outils/mots.txt` : 434 743 formes françaises tirées du dictionnaire Hunspell de Grammalecte
  (MPL 2.0, voir `outils/LICENCE-dictionnaire.txt`) ; `npm run dico` construit `public/dico/mots.bin`.

## Développement

```sh
npm ci && npm run dico
npm run dev      # vite
npm test         # vitest
npm run build
```

Maquette d'une partie avancée de n coups : `/?maquette=10`.

## Dev sur bud

`docker compose -p lettre-dev -f compose.dev.yaml up -d --build` → conteneur `lettre-dev-web`
sur le réseau `dev-proxy`, publié par le tunnel Cloudflare `bud-dev` :
`https://dev-lettre.deflotte.fr` → `http://lettre-dev-web:80`.

## Textures

`public/textures/` : textures Poly Haven (CC0) — `noyer-*` (wood_table_001, plateau et chevalet),
`table-*` (oak_veneer_01), `erable-*` (white_maple_veneer, tuiles), `lin-*` (rough_linen, cases),
`salon.hdr` (anniversary_lounge 1k, éclairage).
