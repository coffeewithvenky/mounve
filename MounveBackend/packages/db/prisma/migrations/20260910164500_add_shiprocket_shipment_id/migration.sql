-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "shiprocketShipmentId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Order_shiprocketShipmentId_key" ON "Order"("shiprocketShipmentId");
