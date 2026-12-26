# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Mounve is a women's fitted-tee e-commerce brand selling one product, MOVE (Neck type × Colour × Size). The storefront and backend are separate npm projects; there is no root package.

- `MounveWebsite/`: the Next.js 16 / React 19 / TypeScript storefront. **Read `MounveWebsite/CLAUDE.md` before working there**: it covers UI architecture, the image pipeline and the non-negotiable brand rules. `MounveWebsite/AGENTS.md` requires reading the relevant guide in `node_modules/next/dist/docs/` before writing Next.js code.
- `MounveBackend/`: the ordering API (Hono, Prisma, PostgreSQL, Redis, Razorpay), an npm workspace of `apps/api`, `apps/admin` (the staff admin site, Next.js), `packages/db` and `packages/shared`. **Read `MounveBackend/README.md` first**: it has the commands and the payment, stock and refund rules.
- `CommingSoonPage/`: a standalone single-file HTML page, independent of the storefront.
- `docs/superpowers/specs/2026-12-22-mounve-ordering-design.md`: the approved ordering design.
- `deploy/preview/`: Docker Compose and Caddy config for the temporary demo-mode preview at `mounve.com/store`, on a VPS shared with another live site.

## Storefront commands

Run from `MounveWebsite/` (Node.js 24):

```bash
npm ci
npm run dev                                      # http://localhost:3000
npm run lint
npm run typecheck
npm test                                         # Vitest, src/**/*.test.ts
npx vitest run src/lib/variants.test.ts          # single unit test file
npm run build                                    # needs network access to Google Fonts
npm run test:e2e                                 # Playwright on sample products; builds, serves on 3100
npm run test:e2e:shop                            # Playwright: a full purchase from the real API (see below)
npx playwright test -g "<name>" --project=desktop  # single e2e test (projects: desktop, mobile)
```

Both e2e suites build into `.next`, so run one at a time. `test:e2e` always uses the sample products. `test:e2e:shop` starts `MounveBackend`'s API with a fresh `mounve_e2e` database and a stand-in Razorpay; it needs the backend's Docker databases and `npm ci`, and shares ports with the admin's e2e tests. Set `E2E_CHANNEL=msedge` or `chrome` to use an installed browser.

`NEXT_PUBLIC_BASE_PATH` (e.g. `/store`) serves the site under a sub-path and is fixed at build time; set the same value when running e2e. `next/link` adds it automatically. Image sources, CSS `url()` and plain HTML attributes need `withBasePath()` from `src/lib/base-path.ts` (`Img` already applies it).

## Commerce modes

`src/lib/commerce/index.ts` picks one `CommerceProvider` (contract in `types.ts`) from the environment:

| | Demo (`demo.ts`) | Shop (`mounve.ts`) |
|---|---|---|
| Enabled when | `MOUNVE_API_ORIGIN` is unset. A production build also needs `MOUNVE_DEMO=true` | `MOUNVE_API_ORIGIN` and `STOREFRONT_API_KEY` are set |
| Catalog | Fixtures in `demo-data.ts` | `GET /api/products/<slug>`, cached for 60s. The API must be reachable while building |
| Bag | State is encoded in the cart id | `/api/store/cart` |
| Checkout | Disabled (`checkoutUrl` is null) | `/checkout`, then `/order/<token>` |

- `src/lib/store-api.ts` is the only caller of `/api/store/*`. It adds the storefront key and the shopper's address, and runs only on the server.
- The bag's id is a secret kept in the httpOnly `mounve_cart` cookie. Server actions return a `Bag`, which leaves it out.
- Only `CART_NOT_FOUND` means "no bag". On any other failure the shopper must keep theirs.
- The backend has one product per neckline; the adapter merges the two (`MOUNVE_MOVE_V_NECK_SLUG`, `MOUNVE_MOVE_ROUND_NECK_SLUG`) into the single MOVE product. Images come from the imported photo slots, matched by colour name, not from the API.
- Catalog prices are rupees; `/api/store/*` amounts are paise. Both become INR `Money`.
- `CommerceError.userMessage` is shown to shoppers; `message` is internal.
- Checkout lives in `src/lib/checkout/` and `src/components/checkout/`. The order page, not the browser's return from Razorpay, says whether an order is paid.

## Target architecture

`docs/superpowers/specs/2026-12-22-mounve-ordering-design.md` is the approved ordering design. CRM integration is deferred. Constraints that affect new cart, order or payment code:

- Totals and stock are always computed server-side.
- An order is marked paid only after Razorpay's API or signed webhook reports the payment captured in full, never on a browser redirect alone.
- Gateway network calls happen outside the stock-reservation transaction.
