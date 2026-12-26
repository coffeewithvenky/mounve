# Mounve ordering: design

Status: approved by the owner, 22 December 2026.

## Intent

The Mounve storefront works but cannot take an order: the catalogue is demo data and checkout is disabled. The owner wants to get it ready to deploy as a real shop. There is no Mounve backend; the owner chose to adapt an existing, tested codebase for one.

## Goals

- A shopper can buy MOVE without an account: choose, add to bag, enter details, pay online, see and receive a confirmation.
- Staff can sign in, manage products, stock, prices and shipping charges, and see, ship and refund orders.
- What the shopper is shown is what they are charged.
- Money is never taken without a visible, actionable order record.

## Non-goals

GST invoice generation (invoices are made outside the shop at launch), customer accounts, Google sign-in, reviews, cash on delivery, discount codes, multiple warehouses, the mobile app, and CRM integration.

## Anti-goals

- Mounve sharing a database, keys, customers or running services with any other shop.
- A storefront that shows invented prices or stock in production.

## Approaches considered

| Approach | Trade-off | Outcome |
|---|---|---|
| A. A separate backend and admin for Mounve | Fastest, keeps tested payment and refund code; more services to run | **Chosen by the owner** |
| B. Move the order logic into the Next.js storefront | Fewer services; payment code and admin must be rebuilt and retested | Not chosen |
| C. Share another shop's running backend | Mixes two brands' customers, orders and payments | Ruled out |

## Structure

A new `MounveBackend/` folder beside `MounveWebsite/`, an npm workspace with the package scope `@mounve`:

- `apps/api`: Hono API
- `apps/admin`: Next.js app containing only the admin and staff sign-in/password-reset screens
- `packages/db` (Prisma/PostgreSQL) and `packages/shared`

```
Shopper ── shop (Next.js) ── server-side calls ──┐
   └────── Razorpay payment window               ├── API ── PostgreSQL, Redis
Staff ──── admin (Next.js) ──────────────────────┤
Razorpay ─ webhook ──────────────────────────────┘
```

The shopper's browser talks only to the storefront and Razorpay. Storefront server actions call the API.

## Data changes

Guest ordering needs:

- **Cart:** `userId` is replaced by a unique `tokenHash`. The random token lives in the existing `mounve_cart` httpOnly cookie; only its hash is stored.
- **Order:** `userId` is removed. Add `contactName`, `contactEmail`, `contactPhone`, and the cart it came from. A guest views their order with an access token derived (HMAC) from the order ID and a dedicated server secret. Nothing token-like is stored, and the webhook can still put the link in the email after the browser has closed.
- **Address:** `userId` is removed; each order has its own address row.
- Unused customer tables (reviews) and routes (registration, OAuth, reviews, customer order history) are removed. `User` remains for staff only.

Money is stored in rupee `Float` columns. Totals are calculated in whole paise and converted at the edges, which avoids rewriting the tested refund and admin code.

## Bag

- The API gains guest cart endpoints keyed by the token. A request names only a **variant**; the server looks up its product. A mismatched product ID can therefore never lower the price.
- The storefront's `CommerceProvider` implements the cart methods against these endpoints. The provider is named `mounve`, and the product page enables add-to-bag in both modes.
- The public product endpoints return each variant's own price, so the shop price matches the charge.
- `quantityAvailable` stays null. Exact stock counts are not public; over-ordering returns a clear message.

## Checkout

`/checkout` is one page in the storefront's existing visual style:

```
Contact      name · email · phone
Delivery     address · city · state · PIN code      | MOVE, V-Neck, Black, M  x1
Shipping     ( ) Standard  ( ) Express              | Subtotal / Shipping      
                                                    | Total (includes GST of ₹__)
[ Pay ₹____ ]                                       |
```

1. **Pay** calls a storefront server action with an idempotency key. The API recalculates prices, shipping and GST, reserves stock, and creates the order in one transaction. It then creates the Razorpay order outside the transaction.
2. The Razorpay window opens. The shopper can retry a failed payment in it.
3. On success the storefront asks the API to verify. The API checks the signature, then fetches the payment from Razorpay and requires it to be captured, for this Razorpay order, with the exact amount and INR.
4. The `payment.captured` webhook makes the same checks independently, so closing the browser does not lose an order. Whichever arrives first marks the order paid, empties the bag and sends the emails, exactly once.
5. `/order/<access token>` shows the order and its status. It says "confirming payment" until the API confirms payment. It is not indexed.

If the final total differs from the total the shopper saw, no payment starts: the page shows the new total and asks them to confirm.

**Pressing Pay again after closing the window:** a bag has at most one open order. If the bag, details and total are unchanged, the same order and Razorpay order are reused. Otherwise the API first asks Razorpay whether the old order was paid. If it was, the shopper goes to that order. If not, the old order is cancelled, its stock released, and a new one created. If Razorpay cannot be reached, the shopper is asked to try again. A late payment on the replaced order follows the late-payment rule below.

Shipping offers Standard and Express. The free-shipping threshold is kept and shown to shoppers. Product images continue to come from the storefront's own photo slots.

**GST:** product prices and shipping charges include GST (owner's decision for prices; shipping is treated the same way as the builder's call). Total = subtotal + shipping. GST is never added on top. Checkout, the order page and emails show "Includes GST of ₹X", calculated in paise as `total - total / (1 + rate)`, and that amount is stored on the order. The rate stays editable in the admin; the owner's accountant confirms it before launch.

## Payment failures and expiry

- `payment.failed` is logged and leaves the order pending, so a retry can succeed.
- Unpaid orders expire after 2 hours. Before cancelling and restoring stock, the job asks Razorpay whether the order was paid. If Razorpay cannot be reached, the order is left for the next run.
- A payment that arrives for a cancelled order, whatever its payment status, is recorded, shown in the admin as needing a refund, and emailed to staff.

## Staff admin

Orders, products, stock, analytics and settings read customer details from the order. Two rules protect cancellations:

- **Cancelling an unpaid order** checks Razorpay first, then restores its stock automatically.
- **Cancelling a paid, undispatched order** asks staff to confirm the refund and whether the items go back into stock. A refund after dispatch asks the same stock question. Stock returns at most once per item.
- Cancelled and refunded orders cannot be moved back to an active status.

The Customers page is dropped because guests have no accounts. The first staff account is created by a command run on the server. Marking an order shipped uses Shiprocket when configured; otherwise staff type a tracking number.

## Emails

Mounve-branded, through Resend: customer order confirmation with the order link, customer shipping details (promised by the published shipping page), customer cancellation or refund notice, staff new-order alert, and staff alert for a payment needing a refund. Email failure never fails an order.

## Security

- The storefront authenticates to the API with a shared secret. Only then does the API trust the shopper IP it forwards, so rate limits apply per shopper instead of to the whole shop.
- Order numbers start with `MV-`. Bag tokens are random and stored only as hashes; order tokens are derived as described above.
- Staff routes have a login, lockout, role checks and audit log. Staff MFA is deferred.
- Production startup fails if a required secret is missing, or if the storefront has no API configured. Demo mode is for development and tests, or an explicit preview flag.

## Deployment

One Ubuntu server with Docker Compose for the API, admin, PostgreSQL and Redis. The storefront runs in its own container, as in `deploy/preview/`. Caddy serves the shop, admin and API hostnames; all other ports stay private.

Mounve runs on a VPS that already hosts another live site (owner's decision). Until development finishes, the storefront is served at `mounve.com/store` and the coming-soon page stays at `mounve.com`. Keeping the two apart requires: a distinct Compose project name, database, volumes, container names and host ports. Host ports 3000 and 4000 are taken. The runbook covers nightly database backups with a tested restore.

## Testing

- API tests use real PostgreSQL and Redis.
- Add tests for: guest cart isolation, price integrity, last-unit race, failed-then-successful payment, late payment on a cancelled order, wrong amount, duplicate webhook, expiry reconciliation, order access tokens, reopening payment with a changed and unchanged bag, and cancelling with and without restocking.
- Add a storefront browser test of the full purchase against a fake Razorpay server.
- The existing demo-mode tests keep passing.
- Before launch, a person completes one Razorpay test-mode order and refund.

## Order of work

1. Set up the backend and get its tests passing
2. Guest data model, bag, checkout and payment fixes in the API
3. Admin app
4. Storefront bag, checkout and order pages
5. Deployment files and runbook

## Needed from the owner before launch

Razorpay account and keys, Resend account and sending domain, optional Shiprocket API user, real prices and stock, product photos, size measurements, contact details, and approval of the policy pages. Development does not wait for these.

## Left to the builder

File layout within the packages, endpoint names, component structure, exact form copy, and test organisation.
