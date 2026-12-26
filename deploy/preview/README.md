# Preview at mounve.com/store

Runs the storefront in demo mode beside the coming-soon page, on the VPS that also hosts another live site. Checkout is disabled, a banner says orders are not open, and search engines are told not to index it. Anyone with the link can open it.

## Install

Copy `MounveWebsite/` and `deploy/` to the VPS, for example into `~/mounve`. Leave out `node_modules`, `.next` and `.env*` files.

Check free memory and disk, and that port 3100 is unused (the last command should print nothing):

```bash
free -h; df -h /
ss -ltn | grep ':3100 '
```

The build runs on the VPS and competes with the other site for memory. Aim for about 2 GB available, or build the image on another machine.

```bash
cd ~/mounve/deploy/preview
docker compose up -d --build
curl -fsS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3100/store
```

Continue only if that prints 200. Back up the Caddy config, then replace only its `mounve.com` block with the one in `Caddyfile` here. Leave every other block alone.

```bash
sudo cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.before-mounve-store
sudo nano /etc/caddy/Caddyfile
sudo caddy validate --config /etc/caddy/Caddyfile && sudo systemctl reload caddy
```

Check `https://mounve.com` (coming soon), `https://mounve.com/store`, and the other site.

## Update

Copy the new files and run `docker compose up -d --build` again.

## Remove

```bash
sudo cp /etc/caddy/Caddyfile.before-mounve-store /etc/caddy/Caddyfile
sudo caddy validate --config /etc/caddy/Caddyfile && sudo systemctl reload caddy
cd ~/mounve/deploy/preview && docker compose down
```

If the Caddyfile has changed since the backup, restore just the `mounve.com` block instead.
