# Mounve backend

The API behind the Mounve shop (`apps/api`: catalogue, stock, guest bags, checkout, payments and refunds) and the staff admin site (`apps/admin`: Next.js). The API uses Hono, Prisma, PostgreSQL and Redis. Mounve shares its database, keys and accounts with no other shop.

## Before upgrading a populated database

Fresh databases use the normal migrations. If guest orders are already applied, skip this section.
For a database still on `20260916190000_add_store_setting`, **stop automatic deployments and
writers before upgrading**. The original guest migration fails on existing carts or orders
and drops reviews, contact messages and subscribers even if those two tables are empty.

1. Back up and rehearse on a restored PostgreSQL 16 copy. Confirm the first four migrations
   succeeded and no later migration has started. For a partial migration, restore the backup
   first. Never mark a partial upgrade as applied.
2. Use the same database and public schema for psql and Prisma. Run
   `psql -X -v ON_ERROR_STOP=1 "$DATABASE_URL" -f packages/db/upgrades/guest-orders.sql`
   from MounveBackend with a libpq-compatible URL. The transaction rolls back on error.
3. Check cart and order counts against the backup, totals, and contact fields. The upgrade
   uses account email and name, plus the shipping phone. Old bags retain their lines but
   cannot be reopened with guest cookies. Retired tables and account relationships move
   to the restricted `mounve_legacy` schema. Include this data in privacy and retention reviews.
4. Only after verification, record the equivalent upgrade and apply remaining migrations.

```bash
npx prisma migrate resolve --applied 20261222000000_guest_orders --schema packages/db/prisma/schema.prisma
npm run db:deploy
```

## Run it locally

Needs Node.js 22 or newer (production uses 24) and Docker.

```bash
npm ci
cp .env.example .env
# Fill in the four secret fields in .env before starting the API.
# Run openssl rand -hex 32 separately for each value.
docker compose up -d        # PostgreSQL on 5442, Redis on 6389
npm run db:generate
npm run db:deploy
npm run seed:dev            # placeholder products; prices and stock are not real
npm run staff:create -- you@example.com "Your Name"   # prints a password once
npm run dev                 # API: http://localhost:4000/api/health
npm run dev:admin           # staff admin: http://localhost:3001
```

Checkout needs Razorpay test keys in `.env`. Without them, everything up to payment works.

## Checks

```bash
npm run test:unit -w @mounve/api  # no database, Redis or payment credentials needed
npm run typecheck
npm test                    # needs the Docker databases; uses its own mounve_test databases
npm run test:e2e            # admin in a browser, against the real API and a stand-in Razorpay
```

`npm run test:e2e:shop` in `MounveWebsite/` tests a purchase using the same setup, so don't run both at once.

The browser tests rebuild the admin and recreate the `mounve_e2e` database each time. Set `E2E_CHANNEL=msedge` or `chrome` to use an installed browser, and `E2E_SHOTS=<folder>` to save screenshots.

To run one file, from `apps/api`: `npx vitest run src/routes/__tests__/store-checkout.test.ts`

## Who calls what

| Path | Caller | Protection |
|---|---|---|
| `/api/products`, `/api/settings/public` | Storefront server | Public, never includes stock counts |
| `/api/store/*` | Storefront server only | `X-Storefront-Key`; the bag token in `X-Cart-Token`; the shopper's address in `X-Shopper-IP` |
| `/api/auth`, `/api/admin/*` | Staff admin site | Staff login, admin role |
| `/api/webhooks/razorpay` | Razorpay | Signed body |

`/api/store/*` amounts are whole paise. The database and `/api/admin/*` use rupees.

## Rules the code relies on

- An order is marked paid only by `confirmPayment` (`lib/order-payment.ts`), after Razorpay reports the payment captured, in INR, for the exact total. The webhook, the shopper's return and the expiry job all use it.
- Stock is reserved when the order is created. It returns only through `restockItems`, once per order item.
- An unpaid order is cancelled only by `closeUnpaidOrder`, after Razorpay confirms nobody paid.
- A refund that gets no answer from Razorpay stays pending until the sweep finds out what happened, so it can't be sent twice.
- `refundNeeded` marks orders holding money that must go back. Staff can filter by it, and such orders can't be shipped. If `paymentIssue` is also set, the payment isn't the order's own (wrong amount, or a second payment): staff refund it in the Razorpay dashboard, then call `resolve-payment`.
- Changing a variant's stock needs `expectedStock`, the number the form was showing, so an old form can't undo recent sales.
- Keep Razorpay's "customer pays the fee" option and offers switched off until tested. Both may change the amount paid, and a payment that doesn't match the order total is not accepted.
- Prices and shipping include GST. It is shown, never added.

The sweep runs every 10 minutes inside the API: it expires orders unpaid for two hours, resolves unanswered refunds, and deletes bags unused for 60 days. Run one API instance.

## Staff admin

- Active ADMIN and SUPER_ADMIN accounts share the same staff permissions. The API checks the current role, active flag and session on each protected request. CUSTOMER accounts cannot sign in to the admin or request staff reset links.
- Logout and recovery revoke every session. Changing a password replaces the current session and invalidates outstanding recovery links. A failed-login lock blocks new sign-ins only. New passwords must fit bcrypt’s 72-byte UTF-8 limit.
- Access tokens issued before session IDs were introduced must be refreshed. The admin client retries automatically when its refresh cookie is valid.

- The browser calls `/api` on the admin's own address, so the sign-in cookie stays first-party. In development Next.js passes those calls on. In production the proxy must send the admin host's `/api/*` to the API directly, or every member of staff shares one rate limit.
- The access token lives in memory for 15 minutes and `src/lib/api.ts` renews it. A refresh token works once (with 30 seconds' grace for a lost reply) and reusing one later signs the person out everywhere, as does signing out, so always go through that file.
- `src/lib/orders.ts` decides which buttons an order shows. The API enforces the same rules; change both together.
- Images uploaded here aren't shown in the shop, which uses its own photo set.

## Production

`docker build -f apps/api/Dockerfile .` builds the image. It applies migrations at startup, and refuses to start if a setting in `.env.example` is missing or a secret is short. `docker build -f apps/admin/Dockerfile .` builds the admin, which listens on 3001.

Keep `/app/uploads` on a volume. Set `stop_grace_period: 30s`: on shutdown the API finishes requests and emails already under way, and Docker's default of 10 seconds can cut them off. Create staff inside the container:

```bash
docker exec -w /app/apps/api <container> node --import tsx src/scripts/create-staff.ts you@example.com "Your Name"
```
