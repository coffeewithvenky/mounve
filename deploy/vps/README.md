# Run Mounve on a VPS

> This document describes the earlier Shopify-backed implementation. See the [current Mounve target architecture](../../docs/architecture/MOUNVE.md) for the PostgreSQL and Salesforce design.

This setup runs the Next.js storefront on a single Ubuntu VPS. Caddy serves HTTPS and forwards requests to Next.js on the loopback interface. Shopify supplies live commerce when configured.

## Prepare the VPS

Start with 2 vCPU and 4 GB RAM. Install Node.js 24 LTS with npm system-wide, with Node available at `/usr/bin/node`, and install [Caddy](https://caddyserver.com/docs/install). Choose a storefront hostname, point its DNS A record at the VPS, and allow inbound TCP 80 and 443. Add an AAAA record only if the server accepts public IPv6 traffic. Keep port 3000 private.

Create an unprivileged account for the app and deploy a release checkout.

```bash
sudo useradd --system --create-home --shell /usr/sbin/nologin mounve
sudo install -d -o mounve -g mounve -m 0750 /srv/mounve
sudo -u mounve -H git clone --branch main https://github.com/coffeewithvenky/mounve.git /srv/mounve
```

If the repository is private, configure read-only repository access for the deployment account before cloning. The templates must be included in the checkout or copied from the prepared branch.

## Configure and build

```bash
cd /srv/mounve/MounveWebsite
sudo -u mounve -H install -m 0600 .env.example .env.production.local
sudo -u mounve -H nano .env.production.local
```

Create the environment file once. Set `NEXT_PUBLIC_SITE_URL` to the final HTTPS URL. Set both `SHOPIFY_STORE_DOMAIN` and `SHOPIFY_STOREFRONT_ACCESS_TOKEN` for live commerce. Use a supported `SHOPIFY_API_VERSION` for the store. Review the public contact details and other settings in the file. Keep the environment file out of Git.

```bash
sudo -u mounve -H npm ci
sudo -u mounve -H npm run build
```

The build requires outbound access to Google Fonts (`fonts.googleapis.com` and `fonts.gstatic.com`) and, when configured, the Shopify store. Rebuild after changing public environment variables, which Next.js embeds at build time.

## Start and verify

```bash
cd /srv/mounve
sudo install -m 0644 deploy/vps/mounve.service /etc/systemd/system/mounve.service
sudo systemctl daemon-reload
sudo systemctl enable --now mounve
curl --fail --silent --show-error --output /dev/null http://127.0.0.1:3000/
```

Add the site block in the supplied Caddyfile to `/etc/caddy/Caddyfile`, replacing `shop.example.com` with your hostname and preserving any existing sites. Then validate and load it.

```bash
sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
sudo systemctl enable --now caddy
sudo systemctl reload caddy
curl --fail --silent --show-error --output /dev/null https://shop.example.com/
```

Replace the example hostname in the curl command. For a live release, also open the product page, add an available variant to the cart, and confirm the checkout button opens the correct Shopify store.

Use `sudo journalctl -u mounve -n 100` to inspect storefront logs. For updates, use a maintenance window. Stop the service before updating dependencies or rebuilding the active checkout, then start it and repeat the checks. Record the previous commit so you can redeploy it if validation fails.
