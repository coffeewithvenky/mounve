#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
unset POSTGRES_PASSWORD REDIS_PASSWORD
if [[ ! -s .env.vps ]]; then
  echo 'Missing database settings. Check setup-data.sh first.' >&2
  exit 1
fi
if [[ ! -e .env.api ]]; then
  (
    set -C
    for name in JWT_SECRET JWT_REFRESH_SECRET STOREFRONT_API_KEY ORDER_TOKEN_SECRET; do
      value=$(openssl rand -hex 32)
      printf '%s=%s\n' "$name" "$value"
    done > .env.api
  )
fi
chmod 600 .env.api
compose=(docker compose -p mounve-backend --env-file .env.vps -f compose.vps.yml -f compose.api.yml)
"${compose[@]}" config -q
"${compose[@]}" up -d --build --wait --wait-timeout 150 api
"${compose[@]}" exec -T api node --input-type=module <<'NODE'
const api = 'http://127.0.0.1:4000/api';
const health = await fetch(api + '/health');
if (!health.ok) throw Error('API unhealthy');
console.log(await health.json());
const response = await fetch(api + '/store/checkout', {method: 'POST', body: '{}'});
if (response.status !== 503 || (await response.json()).error !== 'Catalog only') throw Error('Check checkout restriction');
console.log('Checkout disabled');
NODE
"${compose[@]}" ps
