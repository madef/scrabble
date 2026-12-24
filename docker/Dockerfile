# Deux images depuis une même construction : web (le jeu, fichiers statiques servis par nginx)
# et api (petit serveur Node : corrections du dictionnaire, administration, parties à deux).
FROM node:22-bookworm-slim AS construction
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run dico && npm run build && npm run serveur

# 1.30 = branche stable de nginx, republiée régulièrement (le tag 1.29 n'est plus mis à jour).
# apk upgrade prend les correctifs système parus depuis la dernière publication de l'image.
FROM nginx:1.30-alpine AS web
RUN apk upgrade --no-cache
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=construction /app/dist /usr/share/nginx/html

FROM node:22-alpine AS api
# Le serveur n'utilise ni npm ni yarn : on les retire (leurs dépendances remontaient dans la veille).
RUN apk upgrade --no-cache \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn-* \
      /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg
WORKDIR /app
COPY --from=construction /app/serveur/*.mjs ./
COPY --from=construction /app/public/dico/mots.bin ./mots.bin
CMD ["node", "serveur.mjs"]
