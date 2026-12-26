#!/bin/sh
set -e

# Applies any migrations in packages/db/prisma/migrations that haven't been
# recorded in the target database yet, then hands off to the server. Safe to
# run on every deploy — a no-op when there's nothing new to apply.
npx prisma migrate deploy --schema packages/db/prisma/schema.prisma

exec node --import tsx apps/api/src/index.ts
