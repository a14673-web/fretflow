# syntax=docker/dockerfile:1
# FretFlow — imagem de produção (cliente compilado + API + PostgreSQL externo via DATABASE_URL)

FROM node:20-bookworm-slim AS client
WORKDIR /app/client
COPY client/package.json client/package-lock.json ./
RUN npm ci
COPY shared /app/shared
COPY client ./
RUN npm run build

FROM node:20-bookworm-slim AS runtime
ENV NODE_ENV=production \
    PORT=3000 \
    NPM_CONFIG_UPDATE_NOTIFIER=false
WORKDIR /app

# Dependências do servidor
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Código do servidor, teoria partilhada e cliente já compilado
COPY server ./server
COPY shared ./shared
COPY --from=client /app/client/dist ./client/dist

# Utilizador sem privilégios
RUN useradd --system --uid 10001 --create-home fretflow && chown -R fretflow:fretflow /app
USER fretflow

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server/src/index.js"]
