# Mounve commerce platform
**Target architecture · v1.0 · 4 December 2026**

Mounve will own the storefront, catalog, stock, cart, orders and fulfilment. Reuse React and Next.js, run the commerce application and a worker on an Ubuntu VPS, and use PostgreSQL for authoritative business records. Use a hosted payment gateway and Salesforce Free Suite for CRM. This is the target architecture. A Savenkey catalog preview and local demo mode are implemented. The [integration notes](SAVENKEY-INTEGRATION.md) track the remaining cart, payment and CRM work. The existing VPS templates predate the Savenkey API integration.

## Architecture views

| View | Question answered |
|---|---|
| [System context](01-context.png) | Who uses Mounve and which external providers participate? |
| [Application and deployment](02-deployment.png) | Which components run on the VPS, and what is exposed? |
| [Checkout and payment](03-checkout.png) | Where are stock reserved, payment confirmed, and failures recovered? |
| [Salesforce integration](04-salesforce.png) | What does CRM own and how can data reach it? |

[Download all four diagrams as a PDF](mounve-architecture-diagrams.pdf).

## Scope and decisions

| Decision | Rationale and consequence |
|---|---|
| **One modular Next.js application and one worker** | Preserve the existing React storefront and `CommerceProvider` boundary. Build catalog, stock, pricing, orders, and payments as clear server-side modules. A separate API deployment or queue can be added when there is a demonstrated need. |
| **PostgreSQL as the commerce system of record** | Stock reservation, order creation, and enqueueing business events need transactional guarantees. Use private PostgreSQL, a least-privilege application role, and a separate migration role. |
| **Hosted payment page** | The gateway collects card and UPI details. Mounve records amounts, gateway references, and payment state. Razorpay is a candidate pending onboarding and verification of payment, refund, and settlement behaviour. |
| **Salesforce for CRM** | Launch with a staff-operated CRM workflow supported by the actual edition. Add async sync only after entitlement and data-handling checks. Salesforce PWA Kit is a React storefront framework built around Salesforce Commerce APIs and Managed Runtime. It is outside this design. |
| **One VPS initially** | Start evaluation at 2 vCPU and 4 GB with builds off-host. The application, worker, and database share a failure domain. Approve capacity only after a representative load and restore test. |

Launch assumptions are INR, guest checkout, one stock location, and staff-managed shipping. Confirm shipping charges, tax and invoicing rules, refunds, and product policies with the business before implementing checkout. Customer accounts, multi-warehouse inventory, and real-time CRM sync are outside the launch baseline.

## Application and data model

| Domain | Records and constraints |
|---|---|
| Catalog | Product, variant, price, image. Unique SKU per variant. Use integer minor units and ISO currency for fixed INR amounts. Archive sellable records referenced by completed orders. |
| Inventory | Balance, reservation, movement. Stock updates prevent negative available quantity. Reservations expire. A sale consumes a reservation once. Record adjustments with an actor and reason. |
| Cart | Guest cart and lines. An opaque HTTP-only, Secure, SameSite cookie identifies the cart. Authorize access server-side and recompute totals at checkout. |
| Orders | Order, immutable line snapshots, address and tax/shipping snapshots. Use separate payment and fulfilment states. Retain event history and keep order URLs unguessable or authenticated. |
| Payments | Payment attempt, gateway event, refund. Unique gateway identifiers per account, with links to the local order. Store the fields required for audit and reconciliation, without card data. |
| Operations | Staff account reference, role, audit log, outbox jobs. Require MFA for staff, authorize every privileged action, and redact secrets and sensitive payloads from logs. |

Existing code paths for implementation are `MounveWebsite/src/app`, `src/components`, `src/lib/cart/actions.ts`, and `src/lib/commerce/types.ts`. The Savenkey catalog adapter reads from a PostgreSQL-backed Hono API. To enable ordering, integrate guest cart ownership and migrate the checkout entry point to a server-owned checkout operation.

## Checkout and consistency

1. **Create an order.** Validate cart ownership and stock. In one short transaction reserve SKU quantities, calculate and persist the order total, and create a payment-attempt record. Use a conditional stock update or lock SKU balance rows in stable order. Deduplicate repeated checkout requests with a unique client request ID scoped to the cart.
2. **Create the gateway session.** Make the network call outside the transaction. Use a stable merchant reference and the gateway-supported idempotency mechanism where available. If the call times out, reconcile before starting another attempt.
3. **Confirm capture.** Validate the signature against the raw webhook body before parsing. Match the merchant account, expected gateway order, amount and currency. Confirm the gateway's final successful payment state. Persist verified events durably before acknowledging them. Idempotent processing consumes the reservation, marks payment captured, and writes the confirmation job in one transaction. A browser redirect can show pending status but cannot mark an order paid.
4. **Handle expiry and refunds.** Reconcile pending attempts against the gateway before releasing reservations. Handle late captures even if the release and capture race by placing the order in manual review. Record refunds independently of shipment and stock returns. Restock only when the business confirms stock is available for sale again.
5. **Deliver follow-up actions.** The worker claims durable jobs with bounded retries, a lease, and an operator-visible failure state. Use provider idempotency where supported. External delivery can be attempted more than once and must not repeat inventory or payment mutations.

## Salesforce CRM integration

**Proposed objects:** Lead for enquiries, Contact for known customers, and Task for staff follow-up, subject to the Free Suite account and its enabled features. Mounve retains detailed order history. A CRM copy carries only approved contact details, enquiry or follow-up context, and the Mounve reference staff need. Keep marketing permission separate from transactional communications.

**Stage 1:** Demonstrate staff record creation and update in the actual org. Confirm user access, object availability, and whether import is supported. Use manual entry when import is unavailable.

**Stage 2:** Before building automation, verify edition-specific API access, supported authentication, scopes, object and field permissions, throughput limits, and ability to upsert on an external ID. If those checks pass, use a dedicated integration identity, durable outbox, stable Mounve customer identifier, and a dead-letter review queue. Launch with one-way data flow from Mounve. Establish opt-out and deletion handling before enabling sync.

## Deployment, security and recovery

- Terminate HTTPS at Caddy. Bind the app and database privately. Restrict inbound SSH. Use a managed secret store or protected service configuration and rotate compromised credentials.
- Use server-side authorization and MFA for staff, request validation and rate limits on high-risk endpoints, CSRF protections for browser writes, and signature verification for gateway callbacks. Keep customer request bodies and secrets out of production logs.
- Run CI lint, types, unit, database integration, and browser tests. Build a reproducible artifact with environment-specific public settings applied at build time. Resolve the existing Google Fonts download dependency before requiring network-independent builds.
- Apply backward-compatible migrations under a deployment lock. Deploy a versioned artifact, verify readiness, and retain the previous compatible application artifact. Document how to recover from a migration that cannot be reversed by rolling back code.
- Export encrypted PostgreSQL backups off-host. Define and approve business RPO and RTO. Where the agreed RPO requires it, use PostgreSQL base backups plus continuous WAL archiving or a managed database. Measure a restore on a separate machine and monitor backup freshness.
- Monitor public availability and latency, database locks and capacity, stock reservation expiry, payment mismatch, webhook lag, and worker backlog. The VPS size and recovery targets are unvalidated until tested.

## Launch evidence

| Gate | Evidence required |
|---|---|
| Application | Reproducible build. Existing demo flows remain useful while the replacement is implemented. Production uses Mounve's provider. |
| Commerce | One complete sandbox order through the React UI into the staff dashboard. Tests cover concurrent last-unit checkout, duplicate webhook, session timeout, late payment, and refund. |
| Security | Staff MFA and authorization verified. Browser cannot set the payable amount or mark a payment successful. Secrets and payment details are absent from logs. |
| Operations | HTTPS smoke test, agreed load target exercised, off-host restore timed, and rollback rehearsed. |
| Vendors | Business confirms gateway onboarding, reconciliation and tax/shipping policy. Staff demonstrate the manual Salesforce workflow. Automated CRM requires independent API verification. |

## Research and verification

Reviewed upstream sources available in this environment.

- Next.js self-hosting guidance supports a reverse proxy, build-time treatment of public variables, and explicit coordination if operating multiple instances. [Next.js upstream guide](https://github.com/vercel/next.js/blob/canary/docs/01-app/02-guides/self-hosting.mdx)
- PostgreSQL documents transaction and row-locking behaviour and point-in-time recovery using base backups and WAL archive. [Concurrency control](https://github.com/postgres/postgres/blob/master/doc/src/sgml/mvcc.sgml) · [Backup and recovery](https://github.com/postgres/postgres/blob/master/doc/src/sgml/backup.sgml)
- Razorpay's published SDK implements HMAC-SHA256 webhook verification. Gateway account behaviour, acknowledgement and retry details still need confirmation in the sandbox. [Razorpay SDK source](https://github.com/razorpay/razorpay-node/blob/master/lib/utils/razorpay-utils.js)
- OWASP recommends MFA for effective account protection. [OWASP Authentication Cheat Sheet](https://github.com/OWASP/CheatSheetSeries/blob/master/cheatsheets/Authentication_Cheat_Sheet.md)
- Salesforce's PWA Kit repository describes its Commerce API and Managed Runtime architecture. The Salesforce pricing and edition API pages were blocked by the cloud proxy, and Free Suite entitlement is unverified. [Salesforce PWA Kit](https://github.com/SalesforceCommerceCloud/pwa-kit) · [Salesforce plan comparison](https://www.salesforce.com/small-business/pricing/)
