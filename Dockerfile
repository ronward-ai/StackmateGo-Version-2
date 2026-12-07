FROM node:20-slim
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .

# Prerender the public Learn pages after the build (scripts/prerender-site.tsx).
RUN npx vite build && npx tsx scripts/prerender-site.tsx

ENV NODE_ENV=production
EXPOSE 8080

CMD ["npx", "tsx", "server/index.ts"]
