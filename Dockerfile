FROM node:22-slim
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .

# Prerender the public Learn pages after the build (scripts/prerender-site.tsx).
# Then drop the build and test tools: the server needs only express, tsx and what
# they pull in, and a test runner has no business on a public machine.
RUN npx vite build && npx tsx scripts/prerender-site.tsx && npm prune --omit=dev

ENV NODE_ENV=production
EXPOSE 8080

# Not root. The server writes nothing to disk.
USER node
CMD ["node_modules/.bin/tsx", "server/index.ts"]
