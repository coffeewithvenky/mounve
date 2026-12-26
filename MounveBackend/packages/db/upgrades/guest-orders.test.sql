-- Run with psql -X -v ON_ERROR_STOP=1 on a new disposable database only.
\set ON_ERROR_STOP on
DO $$
BEGIN
  IF current_database() NOT LIKE '%\_test' OR EXISTS (
    SELECT FROM pg_tables WHERE schemaname = 'public'
  ) THEN
    RAISE EXCEPTION 'Requires an empty database ending in _test';
  END IF;
END $$;
\ir ../prisma/migrations/20260731033049_init/migration.sql
\ir ../prisma/migrations/20260808132320_add_refunds/migration.sql
\ir ../prisma/migrations/20260910164500_add_shiprocket_shipment_id/migration.sql
\ir ../prisma/migrations/20260916190000_add_store_setting/migration.sql
INSERT INTO "User" (id,email,name,"passwordHash","updatedAt")
VALUES ('u','buyer@example.com','Buyer','fixture',now());
INSERT INTO "Cart" (id,"userId","updatedAt") VALUES ('c','u',now());
INSERT INTO "Address" (id,"userId",name,phone,line1,city,state,"postalCode","updatedAt")
VALUES ('a','u','Recipient','123','Street','City','State','123456',now());
INSERT INTO "Order" (id,"orderNumber","userId",subtotal,"shippingCost",tax,total,"shippingAddressId","updatedAt")
VALUES ('o','1','u',10,0,0,10,'a',now());
INSERT INTO "NewsletterSubscriber" (id,email) VALUES ('s','subscriber@example.com');
\ir guest-orders.sql
\ir ../prisma/migrations/20261224000000_refresh_token_rotated_at/migration.sql
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM "Cart" WHERE id='c' AND length("tokenHash")=64)
    OR NOT EXISTS (SELECT FROM "Order" WHERE id='o' AND total=10 AND "contactName"='Buyer'
      AND "contactEmail"='buyer@example.com' AND "contactPhone"='123')
    OR NOT EXISTS (SELECT FROM mounve_legacy."Order" WHERE id='o' AND "userId"='u')
    OR NOT EXISTS (SELECT FROM mounve_legacy."NewsletterSubscriber" WHERE id='s')
  THEN RAISE EXCEPTION 'Guest order migration lost legacy data';
  END IF;
END $$;
