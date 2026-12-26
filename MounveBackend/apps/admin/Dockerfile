# Build from MounveBackend/: docker build -f apps/admin/Dockerfile .
FROM node:24-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/admin/package.json ./apps/admin/
COPY packages/shared/package.json ./packages/shared/
RUN npm ci --ignore-scripts -w @mounve/admin -w @mounve/shared
COPY tsconfig.json ./
COPY packages/shared ./packages/shared
COPY apps/admin ./apps/admin
ENV NEXT_STANDALONE=1 NEXT_TELEMETRY_DISABLED=1
# Only used when /api isn't sent to the API by the proxy in front.
ARG API_ORIGIN=http://api:4000
RUN API_ORIGIN=$API_ORIGIN npm run build -w @mounve/admin

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3001 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
COPY --from=builder --chown=node:node /app/apps/admin/.next/standalone ./
COPY --from=builder --chown=node:node /app/apps/admin/.next/static ./apps/admin/.next/static
USER node
EXPOSE 3001
CMD ["node", "apps/admin/server.js"]
