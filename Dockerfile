# Etapa 1: Build del Frontend (React + Vite)
FROM node:20-alpine AS frontend-builder
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
COPY assets/koma/logos/cel.png /app/assets/koma/logos/cel.png
RUN npm run build

# Etapa 2: Build del Backend (TypeScript -> JavaScript)
FROM node:20-alpine AS backend-builder
WORKDIR /app
COPY package*.json tsconfig.json ./
RUN npm ci
COPY src/ ./src/
RUN npm run build

# Etapa 3: Imagen final de producción para Railway
FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY package*.json ./
RUN npm ci --omit=dev

COPY --from=backend-builder /app/dist ./dist
COPY --from=frontend-builder /app/frontend/dist ./frontend/dist
COPY migrations/ ./migrations/
COPY scripts/ ./scripts/

RUN mkdir -p /app/uploads && chown -R node:node /app
USER node

EXPOSE 3000
CMD ["node", "dist/index.js"]
