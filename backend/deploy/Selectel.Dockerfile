FROM node:22-bookworm-slim AS build
WORKDIR /app
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && npm install --global npm@11.19.1 --no-fund --no-audit
COPY package.json package-lock.json ./
RUN npm ci --no-fund --no-audit
COPY . .
RUN DATABASE_URL=postgresql://unused:unused@127.0.0.1:5432/unused npx prisma generate --config prisma7.config.ts \
 && npm run build -- main-server \
 && npm run build -- ai-analysis-worker

FROM node:22-bookworm-slim AS runtime
RUN apt-get update \
 && apt-get install -y --no-install-recommends libreoffice-writer fonts-liberation openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma7.config.ts ./
COPY --from=build /app/libs/database/prisma ./libs/database/prisma
USER node
CMD ["node", "dist/apps/main-server/main.js"]
