# Imagen de producción del Panel de seguimiento.
# Construir:  docker compose build      (o: docker build --build-arg NEXT_PUBLIC_SUPABASE_URL=... -t panel-seguimiento .)
# Correr:     docker compose up -d      (lee las variables del archivo .env; nunca se copian dentro de la imagen)

# 1) Dependencias
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# 2) Compilación
FROM node:22-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Next copia las variables NEXT_PUBLIC_* dentro del código al compilar: esta tiene que estar acá.
# Es la URL pública de Supabase (no es un secreto). Las claves secretas se pasan recién al correr.
ARG NEXT_PUBLIC_SUPABASE_URL
ENV NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# 3) Imagen final: solo lo necesario para correr, con un usuario sin permisos de administrador
FROM node:22-alpine AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN addgroup -S app && adduser -S app -G app
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD wget -qO- http://127.0.0.1:3000/login > /dev/null || exit 1
CMD ["node", "server.js"]
