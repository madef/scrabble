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
`lin-*` (rough_linen, cases). Table : feutrine bordeaux dessinée par le jeu (textureFeutre). Bougies : `src/vue3d/bougie.ts`.
`salle-lumiere.hdr` : warm_restaurant_night (Poly Haven, CC0), éclairage et reflets seulement (fond noir, pas de décor).
Boule de cristal : `src/vue3d/orbe.ts`.

## Dictionnaire

- `outils/mots.txt` : formes développées du dictionnaire Hunspell (Grammalecte, MPL 2.0), **chaque forme revérifiée
  par Hunspell** (l'outil `unmunch` produit des formes fausses, comme EXCELLENTTE, qui sont écartées) : 401 802 mots.
- `outils/mots-courants.txt` (157 574) : formes des mots dont le lemme a une fréquence ≥ 1 par million dans Lexique 3.83
  (films ou livres, CC BY-SA 4.0) — vocabulaire de l'ordinateur niveau 2.
- `outils/mots-faciles.txt` (28 969) : lemmes de fréquence ≥ 20, sans les temps rares (passé simple, imparfait du
  subjonctif) — vocabulaire de l'ordinateur débutant. Le niveau 3 utilise tout le dictionnaire.
- Corrections des joueurs (mot accepté / refusé pendant une partie) : `serveur/serveur.mjs`, partagées par tous,
  journal et annulation sur `/admin`. Accès : bouton « M'envoyer un lien de connexion » ; le lien (15 min, usage unique)
  part toujours à l'adresse fixée dans `serveur/serveur.mjs` et ouvre une session de 30 jours. Envoi par SMTP :
  `serveur/courriel.env` (hors Git, modèle `serveur/courriel.exemple.env`). Sans courriel (dev) : lien fabriqué à la
  main avec `docker exec lettre-dev-api node lien.mjs`. Supprimer `/donnees/acces.json` révoque toutes les sessions.


## Production sur bud

`compose.bud.yaml` (projet `lettre`, conteneurs `lettre-web` et `lettre-api`, données dans le volume `lettre_donnees`).
Dossier `/srv/prod/apps/lettre`, site Caddy `sites/lettre.caddy` dans madef/bud-edge, route `lettre.deflotte.fr` du
tunnel `bud`. Ligne de la liste blanche de bud-admin (`/etc/bud-admin/services.conf`) :

    lettre|/srv/prod/apps/lettre|main|lettre|-|--project-directory . -f compose.bud.yaml|-

Lien d'administration sans courriel : `docker exec lettre-api node lien.mjs`.

## Notifications « à toi de jouer »

Web Push sans dépendance (`serveur/push.mjs` : VAPID + chiffrement aes128gcm ; clés créées au premier démarrage dans
`/donnees/vapid.json`). Le navigateur s'abonne par la cloche de la partie (`src/ui/notifications.ts`, `public/sw.js`),
l'abonnement est attaché à la place du joueur (`POST /api/parties/ID/abonner`). Le serveur prévient l'autre joueur à
chaque coup et quand le second joueur arrive. iPhone : seulement si le jeu est sur l'écran d'accueil (`manifest.webmanifest`).
Jeu resté ouvert : son, vibration et titre de l'onglet.
