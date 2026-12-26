FROM node:24-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Public settings are fixed at build time. The build also reads the catalogue, so it needs
# MOUNVE_API_ORIGIN, or MOUNVE_DEMO=true for a preview. Set the same one when running.
ARG MOUNVE_API_ORIGIN
ARG MOUNVE_DEMO
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_BASE_PATH
ARG NEXT_PUBLIC_NOINDEX
ARG NEXT_PUBLIC_ANNOUNCEMENT
ENV MOUNVE_API_ORIGIN=$MOUNVE_API_ORIGIN MOUNVE_DEMO=$MOUNVE_DEMO \
    NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL \
    NEXT_PUBLIC_BASE_PATH=$NEXT_PUBLIC_BASE_PATH \
    NEXT_PUBLIC_NOINDEX=$NEXT_PUBLIC_NOINDEX \
    NEXT_PUBLIC_ANNOUNCEMENT=$NEXT_PUBLIC_ANNOUNCEMENT
RUN npm run build && npm prune --omit=dev && rm -rf .next/cache && mkdir -p .next/cache && chown -R node:node .next

FROM node:24-slim
WORKDIR /app
# next.config.ts is read again at startup, so it needs these a second time.
ARG NEXT_PUBLIC_BASE_PATH
ARG NEXT_PUBLIC_NOINDEX
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 \
    NEXT_PUBLIC_BASE_PATH=$NEXT_PUBLIC_BASE_PATH NEXT_PUBLIC_NOINDEX=$NEXT_PUBLIC_NOINDEX
COPY --from=build --chown=node:node /app ./
USER node
EXPOSE 3000
CMD ["node", "node_modules/next/dist/bin/next", "start", "--port", "3000"]
