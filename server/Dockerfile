# syntax=docker/dockerfile:1
FROM node:22-slim AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@10.24.0 --activate
WORKDIR /app

FROM base AS builder
# Instalar dependencias para compilar módulos nativos (better-sqlite3)
RUN apt-get update && apt-get install -y python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# Usamos node-linker=hoisted para poder copiar la carpeta node_modules sin symlinks
# IMPORTANTE: No usar --ignore-scripts para que better-sqlite3 pueda compilar sus binarios
RUN pnpm install --prod --frozen-lockfile --config.node-linker=hoisted --config.ignore-scripts=false

FROM base AS runner
ENV NODE_ENV=production
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=builder /app/node_modules ./node_modules
COPY package.json server.js manage-project-token.js project-tokens.js project-auth.js team-access.js team-paths.js team-http.js team-git.js team-room.js ./
COPY team-email.js team-email-copy.json ./
EXPOSE 1234
# Health check endpoint (internal — not mapped to host)
EXPOSE 8080
RUN mkdir -p /app/data && chown -R node:node /app/data
VOLUME ["/app/data"]
# Ejecutar como usuario sin privilegios por seguridad (Estado del arte)
USER node
# Ensure Docker sends SIGTERM (not SIGKILL) so server.destroy() can flush docs
STOPSIGNAL SIGTERM
CMD ["node", "server.js"]
