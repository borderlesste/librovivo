# Trabajador de Libro Vivo para Vercel Daemons (contexto de compilación: raíz del repositorio).
FROM node:22-slim
ENV CI=true
# Certificados del sistema (Vercel apunta a /etc/ssl/certs; la imagen slim no los trae).
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
RUN corepack enable
WORKDIR /app

# Manifiestos del espacio de trabajo primero (caché de capas) y solo las dependencias del trabajador.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/core/package.json packages/core/
COPY apps/worker/package.json apps/worker/
COPY apps/web/package.json apps/web/
COPY apps/mobile/package.json apps/mobile/
RUN pnpm install --frozen-lockfile --filter "@libro-vivo/worker..."

COPY packages/core packages/core
COPY apps/worker apps/worker
# Certificado raíz público de Supabase (DATABASE_SSL_ROOT_CERT=certs/prod-ca-2021.crt).
COPY certs certs

USER node
WORKDIR /app/apps/worker
CMD ["node", "--import", "tsx", "src/main.ts"]
