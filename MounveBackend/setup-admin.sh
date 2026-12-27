#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
unset POSTGRES_PASSWORD REDIS_PASSWORD
compose=(docker compose -p mounve-backend --env-file .env.vps -f compose.vps.yml -f compose.api.yml -f compose.admin.yml)
"${compose[@]}" config -q
# Check the running API first. Never rebuild or restart it for an admin rollout.
"${compose[@]}" exec -T api node -e "fetch('http://127.0.0.1:4000/api/health').then(r => process.exit(r.ok ? 0 : 1))"
"${compose[@]}" up -d --no-deps --build --wait --wait-timeout 120 admin
"${compose[@]}" exec -T admin node --input-type=module <<'NODE'
const base = 'http://127.0.0.1:3001';
const login = await fetch(base + '/sign-in', {redirect:'manual'});
if (login.status !== 200 || !login.headers.get('x-robots-tag')?.includes('noindex')) {
  throw Error('Check admin sign-in page and noindex header');
}
const api = await fetch(base + '/api/health');
if (!api.ok || (await api.json()).checks.database !== 'healthy') throw Error('Check admin API connection');
console.log('Admin sign-in and API connection verified');
NODE
curl -fsS --max-time 10 -o /dev/null -w 'VPS sign-in HTTP %{http_code}\n' http://127.0.0.1:3101/sign-in
"${compose[@]}" ps
echo 'Admin DNS IPv4 addresses:'
getent ahostsv4 admin.mounve.com | awk '{print $1}' | sort -u || echo 'No IPv4 record found'
