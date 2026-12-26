# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Mounve is a women's fitted-tee e-commerce storefront (one product, MOVE, with options Neck type [V-Neck, Round Neck], Colour [Black, White, Brown, Rose Pink, Beige] and Size [XS–XL]) built with Next.js 16 (App Router), React 19 and TypeScript, using plain CSS. `Ref/Prompt.txt` is the authoritative brief, and `Ref/Prompt_Model.txt` is the visual brief. `Ref/Draft.jpeg` is an earlier homepage draft, superseded by SectionBoard. `Ref/Placeholders.jpeg` is the concept moodboard: use it for visual direction and as a crop source only, never as a full background. `Ref/AssetBoard.png` is a board of individual product, model and fabric tiles; current placeholders are cropped from it. `Ref/SectionBoard.png` is the TARGET homepage layout (sections 01–10). Some placeholders are cropped from its text-free areas. Skip any tile showing the lotus "MOUNVE" mark (labels, tags, packaging). `Ref/Logo.jpeg` is the original logo. `Ref/mounve_living_gradient_preview.html` is the first prototype. See README.md for setup and the list of launch assets.

## Commands

- `npm run dev` / `npm run build` / `npm start`
- `npm run typecheck`, `npm run lint` (ESLint flat config; `next lint` no longer exists in Next 16)
- `npm test` runs the Vitest unit tests (`src/**/*.test.ts`). Single file: `npx vitest run src/lib/variants.test.ts`
- `npm run test:e2e` builds and runs Playwright (`e2e/`) on sample products, port 3100. `npm run test:e2e:shop` (`e2e-shop/`) buys from the real API. Single test: `npx playwright test -g "<name>"`.
  - On this machine, corporate Browser Security Plus blocks Playwright-launched Chrome. Use `E2E_CHANNEL=msedge`. If Edge's enterprise security kills the browser in tests that open `<dialog>` modals, treat "Target page… has been closed" there as environmental and verify those flows manually.
- `npm run photos` imports real photography from `Ref/photos/`. Slot specs (size, minimum, art direction) are in `scripts/photo-slots.mjs`. It smart-crops to the exact aspect, writes WebP to `public/images/campaign/` and records them in `src/content/photo-manifest.json`. `src/content/images.ts` `photo(slot)` prefers imported photos and falls back to concept placeholders. Keep its FALLBACK map in sync with the slots.
- `npm run images:concept` (`node scripts/extract-concept-images.mjs`) regenerates the placeholder images (crops of `Ref/Placeholders.jpeg`) in `public/images/placeholders/` and the `src/content/concept-images.json` manifest, and copies `Ref/Logo.jpeg` unchanged to `public/brand/`.

## Architecture

- **Commerce boundary:** `src/lib/commerce/index.ts` exports `commerce`: the shop adapter (`mounve.ts`) when `MOUNVE_API_ORIGIN` is set, otherwise the demo adapter. UI code only uses the types in `types.ts`, and both adapters are `server-only`. The root `CLAUDE.md` compares the two.
- **Demo cart:** the cart id *is* the base64url-encoded line list (`demo.<...>`). Prices and stock are always re-derived from the catalogue, and `checkoutUrl` is null, which makes the UI disable checkout honestly.
- **Cart flow:** client `CartProvider` (context) → server actions in `src/lib/cart/actions.ts` → `commerce`. The cart id lives in the httpOnly cookie `mounve_cart`. The cart is fetched on mount, so pages stay static/ISR.
- **Variant logic** lives in pure functions in `src/lib/variants.ts` (`applyChoice`, `purchaseState`, …) and is unit-tested. Changing colour clears a size that isn't in stock in the new colour. Choosing a size never clears the colour; a sold-out pick resolves to `unavailable`.
- **Living Gradient** (`src/components/LivingGradient.tsx` + the `globals.css` section) is decorative and independent of commerce state:
  - A fixed `.living-gradient` layer holds the colour fields.
  - Section tones: sections declare `data-tone` (palette in `src/lib/tones.ts`). An IntersectionObserver sets `--amb-a/b/c`, which cross-fade via `@property`.
  - Pointer glow: a transform-only element moved by a self-stopping rAF loop, enabled only for `(hover:hover) and (pointer:fine)`, ≥768px, and when motion isn't reduced. It never triggers React renders.
  - Section seams: each section has an absolutely-positioned `.wash` with masked edges that overlaps its neighbours, plus masked images.
- **Reveals:** `[data-reveal]` elements are hidden only under `@media (scripting: enabled) and (prefers-reduced-motion: no-preference)` and revealed by `RevealObserver`.
- **Dialogs** (cart drawer, mobile nav, size guide) are native `<dialog>` + `showModal()`. While open, the rest of the page is inert, so the accessibility tree excludes the header.
- **Homepage** (`src/components/home/`) follows `Ref/SectionBoard.png` (01–10):
  - `HeroCampaign` is an art-directed `<picture>`.
  - `CategoryCards` holds sections 02–04.
  - `FitStory` is section 05.
  - `ColourFabric` holds sections 06+07 as photo panels with cream veils for legible copy.
  - `ProductGrid` is section 08 and uses `ProductCard variant="showcase"`.
  - `Lifestyle` holds sections 09+10.
  - `Silk` and `.wash` layers blend the sections.
  - The hero pulls under the transparent sticky header via a negative top margin, and `HeaderShell` toggles `data-scrolled`.
  - Copy and images live in `src/content/campaign.ts`. Images come via `photo(slot)`.
- **Wishlist:** `WishlistProvider` stores handles in localStorage, `WishlistButton` toggles them, and `/wishlist` resolves them through the `getWishlistProducts` server action.
- **Editorial content** lives in `src/content/` (campaign copy and imagery, draft info pages, size guide with a `verified` flag).

## Non-negotiable rules (from the brief)

- Never redraw, recolour or crop the logo. The original is `public/brand/mounve-logo.jpeg`. The displayed `mounve-logo.png` is the same artwork with its white made transparent (generated by the extract script), served unoptimised. The lotus/serif "MOUNVE" mark in the draft and moodboard is NOT the logo.
- Concept-image crops must exclude the board's baked-in headline and label text.
- Never invent prices, stock, promotions, shipping promises, or fabric/fit/sustainability claims. Unverified fields stay empty or marked as draft. Unconfigured features (newsletter, socials, announcement) are hidden, not faked.
- No fake checkout or purchase events, and no secrets in client code.
- Tokens: ivory `#F5F0E9` base, espresso `#4B372E` for text and controls, blush/sage/taupe as ambient accents only. Motion tokens are in `globals.css :root`.
