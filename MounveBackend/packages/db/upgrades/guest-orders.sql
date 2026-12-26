-- One-time alternative to 20261222000000_guest_orders for a populated legacy
-- database. See the backend README before running. Requires a maintenance window.
BEGIN;
SET LOCAL search_path = public;
SET LOCAL lock_timeout = '5s';
LOCK TABLE "User", "Address", "Cart", "Order", "OrderItem", "Refund",
  "Product", "Review", "NewsletterSubscriber", "ContactMessage" IN ACCESS EXCLUSIVE MODE;

-- Preserve relationships and retired data outside the live Prisma schema.
CREATE SCHEMA mounve_legacy;
REVOKE ALL ON SCHEMA mounve_legacy FROM PUBLIC;
CREATE TABLE mounve_legacy."Address" AS SELECT id, "userId", "isDefault" FROM "Address";
CREATE TABLE mounve_legacy."Cart" AS SELECT id, "userId" FROM "Cart";
CREATE TABLE mounve_legacy."Order" AS SELECT id, "userId" FROM "Order";
CREATE TABLE mounve_legacy."Product" AS SELECT id, "averageRating", "totalReviews" FROM "Product";
ALTER TABLE "Review" DROP CONSTRAINT "Review_productId_fkey", DROP CONSTRAINT "Review_userId_fkey";
ALTER TABLE "Review" SET SCHEMA mounve_legacy;
ALTER TABLE "ContactMessage" SET SCHEMA mounve_legacy;
ALTER TABLE "NewsletterSubscriber" SET SCHEMA mounve_legacy;

-- No guest cookie existed for a legacy bag. Keep its lines, without creating
-- a reusable public token or granting access based on an old account ID.
ALTER TABLE "Cart" ADD COLUMN "tokenHash" TEXT;
UPDATE "Cart" SET "tokenHash" = encode(sha256(gen_random_uuid()::text::bytea), 'hex');
ALTER TABLE "Cart" ALTER COLUMN "tokenHash" SET NOT NULL, DROP COLUMN "userId";
CREATE UNIQUE INDEX "Cart_tokenHash_key" ON "Cart"("tokenHash");

ALTER TABLE "Order" ADD COLUMN "cartId" TEXT, ADD COLUMN "checkoutFingerprint" TEXT,
  ADD COLUMN "contactEmail" TEXT, ADD COLUMN "contactName" TEXT, ADD COLUMN "contactPhone" TEXT,
  ADD COLUMN "paymentIssue" TEXT, ADD COLUMN "refundNeeded" BOOLEAN NOT NULL DEFAULT false;
UPDATE "Order" o SET "contactEmail" = u.email, "contactName" = u.name, "contactPhone" = a.phone
FROM "User" u, "Address" a WHERE u.id = o."userId" AND a.id = o."shippingAddressId";
ALTER TABLE "Order" ALTER COLUMN "contactEmail" SET NOT NULL,
  ALTER COLUMN "contactName" SET NOT NULL, ALTER COLUMN "contactPhone" SET NOT NULL,
  DROP COLUMN "userId";
CREATE INDEX "Order_cartId_idx" ON "Order"("cartId");
ALTER TABLE "Address" DROP COLUMN "isDefault", DROP COLUMN "userId";
ALTER TABLE "OrderItem" ADD COLUMN "restockedAt" TIMESTAMP(3);
ALTER TABLE "Product" DROP COLUMN "averageRating", DROP COLUMN "totalReviews";
ALTER TABLE "Refund" ADD COLUMN "restockItemIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
COMMIT;
