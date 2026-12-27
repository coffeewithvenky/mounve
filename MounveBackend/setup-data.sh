#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
unset POSTGRES_PASSWORD REDIS_PASSWORD
if [[ ! -e .env.vps ]]; then
  for volume in postgres_data redis_data; do
    if docker volume inspect "mounve-backend_$volume" >/dev/null 2>&1; then
      echo "Existing data found. Restore the original .env.vps before continuing." >&2
      exit 1
    fi
  done
  pg=$(openssl rand -hex 32)
  redis=$(openssl rand -hex 32)
  (set -C; printf 'POSTGRES_PASSWORD=%s\nREDIS_PASSWORD=%s\n' "$pg" "$redis" > .env.vps)
fi
chmod 600 .env.vps
compose=(docker compose -p mounve-backend --env-file .env.vps -f compose.vps.yml)
"${compose[@]}" up -d --wait --wait-timeout 120 postgres redis
"${compose[@]}" exec -T postgres sh -ec 'PGPASSWORD="$POSTGRES_PASSWORD" psql -h 127.0.0.1 -U mounve -d mounve -Atc "SELECT current_database()"'
"${compose[@]}" exec -T redis redis-cli ping | grep -x PONG
"${compose[@]}" ps
