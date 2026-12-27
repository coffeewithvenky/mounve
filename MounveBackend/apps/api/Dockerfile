# Build from MounveBackend/: docker build -f apps/api/Dockerfile .
FROM node:24-alpine AS base
RUN apk add --no-cache openssl
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/
COPY packages/shared/package.json ./packages/shared/
COPY packages/db/package.json ./packages/db/
RUN npm ci --omit=dev

FROM deps AS builder
COPY . .
RUN npx prisma generate --schema=packages/db/prisma/schema.prisma

FROM base AS runner
# Reports count days and months in Indian time.
ENV NODE_ENV=production UPLOAD_DIR=/app/uploads TZ=Asia/Kolkata
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 -G nodejs hono \
  && mkdir /app/uploads && chown hono:nodejs /app/uploads
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json /app/tsconfig.json ./
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/apps/api ./apps/api
RUN sed -i 's/\r$//' apps/api/docker-entrypoint.sh && chmod +x apps/api/docker-entrypoint.sh
USER hono
EXPOSE 4000
ENTRYPOINT ["apps/api/docker-entrypoint.sh"]
