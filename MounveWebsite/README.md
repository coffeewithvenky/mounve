# Mounve storefront

Next.js 16 (App Router) + TypeScript storefront for Mounve. The "Living Gradient" canvas sits behind an editorial homepage, with product and variant browsing plus a demo shopping bag.

## Run it

```bash
npm install
npm run dev          # http://localhost:3000
npm run build && npm start
```

| Check | Command |
| --- | --- |
| Typecheck | `npm run typecheck` |
| Lint | `npm run lint` |
| Unit tests | `npm test` (single file: `npx vitest run src/lib/variants.test.ts`) |
| E2E | `npm run build && npm run test:e2e` (single test: `npx playwright test -g "shopping journey"`). See note below |

E2E needs a browser. Run `npx playwright install chromium`, or use an installed one with `E2E_CHANNEL=msedge` / `E2E_CHANNEL=chrome`. On managed company machines, endpoint browser security may block or kill automated browsers. Run E2E in CI instead.

## Commerce

The `src/lib/commerce/` package defines a provider-neutral interface (`types.ts`) with two adapters:

- **Savenkey catalog preview** (`savenkey.ts`): set `MOUNVE_API_ORIGIN` to a dedicated Mounve API instance backed by its own database. Configure one backend product slug per neckline. The storefront combines the two products into MOVE with **Neck type**, **Colour**, and **Size**. It reads prices and availability from the API and uses imported Mounve product photos. Shopping bag and checkout are unavailable in this mode while authentication and orders are integrated.
- **Demo** (`demo.ts`, `demo-data.ts`): with no API origin, the app uses placeholder products, INR prices, stock, and a demo bag. Checkout remains disabled.

See the [Savenkey integration notes](../docs/architecture/SAVENKEY-INTEGRATION.md) for backend setup, validation and the Salesforce integration boundary.

Copy `.env.example` to `.env.local` for all configuration. No secrets reach the browser.

## Assets and content to replace before launch

- **Logo:** `public/brand/mounve-logo.jpeg` is a byte-for-byte copy of the supplied `Ref/Logo.jpeg`. The site displays `public/brand/mounve-logo.png`, the same artwork with only its white background made transparent (colour-to-alpha). Over white it matches the original to within 10/255 per channel. Please supply an official transparent PNG or SVG master and point `NEXT_PUBLIC_LOGO_SRC` at it. Never redraw the logo.
- **Photography:** drop high-resolution photos into `Ref/photos/`, named after the slots in `Ref/photos/README.md` (shot list with sizes and art direction), then run `npm run photos`. Each slot switches from placeholder to real photo automatically. Until then, slots use placeholder crops of the supplied boards (`Ref/AssetBoard.png`, `Ref/Draft.jpeg`, `Ref/Placeholders.jpeg`), regenerated with `npm run images:concept`.
- **Size guide:** `src/content/size-guide.ts` has `verified: false` and empty measurements.
- **Policy and info pages:** `src/content/pages.ts` holds draft copy (shipping, returns, privacy, terms, contact).
- **Optional:** `NEXT_PUBLIC_ANNOUNCEMENT` (verified messaging only), social URLs, `NEWSLETTER_ENDPOINT`, and `NEXT_PUBLIC_ANALYTICS_ENABLED`. Elements with no config are hidden rather than faked.

## Homepage

The layout follows the section map in `Ref/SectionBoard.png`:

- 01 Hero
- 02–04 Category cards (V-Neck and Round Neck open MOVE with the neck type preselected; Colours opens `/colours`)
- 05 Fit story
- 06 Colour story and 07 Fabric detail (side-by-side photo panels)
- 08 Product grid (flat studio shots)
- 09–10 Lifestyle

Soft washes and silk waves blend the sections. The fit points, "Soft. Breathable. Made for real life." and "premium" are product claims taken from the board. They live in `src/content/campaign.ts`; confirm them before launch. The wishlist is stored on the device (`localStorage`), shown at `/wishlist`, and toggled from collection-page cards.

## Analytics

`src/lib/analytics.ts` pushes `view_item`, `select_variant`, `add_to_cart`, `update_cart` and `begin_checkout` to `window.dataLayer`. It only does this when enabled and after `window.mounveConsent.grant()` has been called. Purchases are not tracked client-side; report them from the hosted checkout.
