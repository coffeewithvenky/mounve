# Mounve integration with the Savenkey backend

## Current milestone

Mounve's storefront can read the MOVE catalog from a dedicated deployment of the Savenkey API. It combines two Savenkey products into one MOVE product with neckline, colour and size choices. The preview uses the original variant IDs, prices and boolean availability returned by the API. Mounve photography comes from its own imported image slots.

Cart, orders and payments are still separate integration work. The storefront leaves checkout unavailable in catalog preview mode. With no API origin, the demo catalog and demo bag continue to work in local development.

## Backend setup

The independent local backend repository is `/workspace/mounve-backend`. It was copied from Savenkey commit `81233b55316a66f43e8e644d8685a382aa734a13` and has no Git remote. Its local Compose stack starts a dedicated Mounve PostgreSQL database, Redis, upload storage, and a loopback-only API.

```bash
cd /workspace/mounve-backend
docker compose up --build -d
curl -fsS http://127.0.0.1:4100/api/health
```

The API image applies the copied Prisma migrations at startup. Use approved Mounve product data with the fresh database. The copied seed scripts and the original deployment configuration are outside this workflow.

Create one active product per neckline in the new catalog. Use `move-v-neck` and `move-round-neck`, or set the corresponding slug overrides in `MounveWebsite/.env.local`. Set `MOUNVE_API_ORIGIN` to that instance's origin. The adapter rejects the original Savenkey domain and its subdomains. Start Mounve with `npm run dev` and open `/products/move`. Compare a price, colour, size and sold-out variant against the backend. The catalog preview uses a 60-second revalidation window, and the API remains authoritative for stock at checkout.

## Local validation

The dedicated PostgreSQL and Redis services passed health checks. All four inherited migration SQL files executed in order against PostgreSQL and produced 18 tables in a verification transaction. The transaction was rolled back so Prisma can initialize the database from a clean state once the API image is available.

## Checkout and Salesforce

The reusable cart and checkout routes in Savenkey currently require an authenticated user. To deliver the agreed guest experience, add guest cart ownership to the backend and migrate the cart and order data model before connecting those routes. Then test a sandbox Razorpay payment, a replayed webhook, and order visibility in the admin. Test on the new Mounve database with Mounve's own provider accounts.

Start Salesforce with a staff-operated workflow in the Mounve Free Suite org. Use a Lead for an enquiry, a Contact for a known customer when available, and a Task for follow-up. Staff can carry over approved contact details and a Mounve order reference. Keep payment data, addresses and detailed order lines in Mounve. Verify Salesforce object permissions and API entitlement before building automated upserts. No Salesforce account or API access was supplied for this milestone.
