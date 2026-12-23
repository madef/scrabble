# Deux images depuis une même construction : web (le jeu, fichiers statiques servis par nginx)
# et api (petit serveur Node : corrections du dictionnaire, administration, parties à deux).
FROM node:22-bookworm-slim AS construction
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run dico && npm run build && npm run serveur

FROM nginx:1.29-alpine AS web
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=construction /app/dist /usr/share/nginx/html

FROM node:22-alpine AS api
WORKDIR /app
COPY --from=construction /app/serveur/*.mjs ./
COPY --from=construction /app/public/dico/mots.bin ./mots.bin
CMD ["node", "serveur.mjs"]
