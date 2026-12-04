# Mounve production architecture

> This document describes the earlier Shopify-backed implementation. See the [current Mounve target architecture](../../docs/architecture/MOUNVE.md) for the PostgreSQL and Salesforce design.

Launch with one Ubuntu VPS running the existing Next.js storefront. Caddy terminates HTTPS and forwards requests to Next.js on loopback. Shopify holds the live catalog and carts and hosts checkout. Start with 2 vCPU and 4 GB RAM as a sizing estimate, then measure representative traffic before launch.

```mermaid
flowchart LR
    Browser["Shopper's browser"]
    subgraph VPS["Ubuntu VPS"]
        Caddy["Caddy · public HTTPS 443"]
        Next["Next.js · 127.0.0.1:3000"]
        Caddy --> Next
    end
    Shopify["Shopify Storefront API"]
    Checkout["Shopify-hosted checkout"]
    Browser -->|"HTTPS · storefront domain"| Caddy
    Next -->|"Catalog queries and cart updates"| Shopify
    Browser -->|"HTTPS · Shopify checkout URL"| Checkout
```

## Where state lives

| Data | Location |
|---|---|
| Products, variants, prices and availability | Shopify catalog |
| Cart contents and totals | Shopify cart. The browser holds its identifier in the HTTP-only `mounve_cart` cookie. |
| Checkout, payments and orders | Shopify |
| Wishlist | Browser local storage on the current device |
| Editorial content and brand assets | Git checkout and deployed storefront |
| Shopify credentials and deployment settings | Protected environment file on the VPS. Public Next.js settings are applied at build time. |

The launch architecture requires no separate application database. The standalone coming-soon page is a separate site and stays outside the storefront request path.

## Request flow

1. The storefront hostname resolves to the VPS. Caddy terminates HTTPS and forwards storefront requests to Next.js. Port 3000 listens on loopback.
2. Next.js renders the storefront, serves its assets, and requests commerce data server-side. The shopper selects a variant and adds it to the cart through a Next.js server action.
3. The server asks Shopify to update the cart and returns the new cart state. When the shopper checks out, the browser opens the checkout URL returned by Shopify.

## Releases and recovery

GitHub holds the source. Build a known revision with the npm lockfile and the target environment settings, and run it under the unprivileged `mounve` systemd service. The production build needs outbound access to Google Fonts and, with live commerce configured, the Shopify Storefront API.

For the initial single-checkout deployment, schedule a brief maintenance window for in-place updates. Record the previous revision, preserve deployment settings securely, and verify the homepage, product page, cart and Shopify checkout handoff after each release. Roll back by restoring the previous revision and rebuilding with its matching configuration.

The VPS is a single point of failure for the storefront. Monitor public HTTPS availability, response latency, Shopify API errors, memory, and disk space. Check the homepage, product routes, and cart updates under representative launch traffic before sizing up or adding another instance.

## Decisions before deployment

Choose the VPS provider and region, confirm the public storefront hostname, and verify the production Shopify store and Storefront API configuration. Follow the [VPS runbook](README.md) for provisioning and release commands.
