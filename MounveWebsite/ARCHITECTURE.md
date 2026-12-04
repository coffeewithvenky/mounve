# Mounve application development and technical architecture

> This document describes the earlier Shopify-backed implementation. See the [current Mounve target architecture](../docs/architecture/MOUNVE.md) for the PostgreSQL and Salesforce design.

## Application scope

Mounve is a headless storefront for the MOVE product range. The launch journey is browse → select neck type, colour and size → add to bag → continue to Shopify checkout. The existing app also includes search, collections, a device-local wishlist, editorial pages and a fit guide. The standalone coming-soon page is a separate application.

## Component design

```mermaid
flowchart LR
    Customer["Shopper"] --> Routes["Next.js App Router"]
    Routes --> Components["React UI · product, cart, editorial"]
    Routes --> Content["Editorial content and assets"]
    Routes --> Commerce["CommerceProvider"]
    Components --> Actions["Next.js server actions"]
    Actions --> Commerce
    Actions --> Cookie["HTTP-only cart cookie"]
    Components --> Wishlist["Browser-local wishlist"]
    Commerce --> Shopify["Shopify Storefront GraphQL API"]
    Commerce --> Demo["Demo catalog and cart"]
    Customer --> Checkout["Shopify-hosted checkout"]
```

| Layer | Technology and responsibility | Source |
|---|---|---|
| Routes and rendering | Next.js 16 App Router renders catalog, product, search and editorial pages. | `src/app/` |
| Interactive UI | React 19, TypeScript and CSS handle galleries, variant selection, cart drawer and wishlist. | `src/components/` |
| Commerce integration | A shared TypeScript contract provides product, collection and cart operations. The app chooses the Shopify adapter when both Shopify settings are present and otherwise uses demo mode. | `src/lib/commerce/` |
| Cart operations | Server actions validate quantities, resolve the cart from its cookie and call the commerce adapter. The UI uses totals returned by the provider. | `src/lib/cart/actions.ts` |
| Editorial content | Campaign copy, sizing and policies are maintained in the repository. Images are served from the project's assets or Shopify. | `src/content/`, `public/` |
| Production runtime | Node.js 24 on the selected Ubuntu VPS, supervised by systemd and proxied by Caddy over HTTPS. | [VPS architecture](../deploy/vps/architecture.md) |

## Purchase flow and data ownership

1. Next.js loads the product and its variants through the commerce provider. The product UI resolves the chosen options to a variant ID.
2. The client submits the variant ID and quantity to a server action. The server resolves or creates a cart, calls the provider, and sends the updated lines and totals back to the UI.
3. In production, an HTTP-only, Secure, SameSite=Lax cookie stores the cart identifier. Shopify owns live cart contents, prices and availability. Browser storage keeps wishlist product handles on the current device.
4. The checkout button opens the Shopify checkout URL. Shopify handles payment, checkout and orders. Demo mode uses fixture data and keeps checkout disabled.

The launch design requires a Next.js server and Shopify. The app has no separate application database or customer account service. Salesforce integration is outside this launch scope.

## Development sequence

| Priority | Work | Acceptance |
|---|---|---|
| 1. Establish a reproducible build | Run lint, typecheck, unit tests and a production build from a clean install. Resolve the Google Fonts build dependency, for example by self-hosting the approved fonts or allowing their official endpoints from the build host. | A fresh checkout builds and boots in production mode. |
| 2. Complete Shopify integration | Configure a test store and a supported Storefront API version. Verify product and collection handles, option names, INR prices and inventory mappings. | A real MOVE variant can be selected and added to a Shopify cart. Expired carts and unavailable variants produce recoverable UI feedback. |
| 3. Verify the purchase journey | Run the existing Playwright suite on desktop and mobile in demo mode. Exercise a test checkout with Shopify configured. | Quantity changes and removal work, cart survives reload, and test checkout reaches the intended store. No live payment is needed. |
| 4. Finalise launch content | Supply approved photography, verified fit measurements and final policy and contact details. | Product images, size guide and policy pages match approved launch content. |
| 5. Release on the VPS | Use the VPS runbook to configure HTTPS, deploy a known revision and smoke-test the public storefront. | The homepage and product pages respond over HTTPS, checkout opens the correct store, and the previous revision is available for rollback. |

## Developer workflow

Run from `MounveWebsite/` with Node.js 24 and npm.

```bash
npm ci
npm run dev
```

Use the demo catalog for everyday development. For Shopify integration work, use the settings in `.env.example` with a test store and keep real configuration in an ignored local environment file. Keep provider-specific GraphQL queries and field mapping in the Shopify adapter so UI code continues to use the shared commerce types.

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
```

Vitest covers variant selection, money formatting, image mapping and demo commerce. Playwright exercises the storefront and shopping flow, and requires a compatible browser and production build. In the last cloud check, lint, typecheck and all 21 unit tests passed. The production build was blocked by the cloud network's Google Fonts restriction. Browser tests and live Shopify checkout remain unverified.
