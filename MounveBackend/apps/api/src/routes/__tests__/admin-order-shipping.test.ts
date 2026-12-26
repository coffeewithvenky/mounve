import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';
import { prisma } from '@mounve/db';
import { app } from '../../app';
import { resetDb } from '../../__tests__/helpers/db';
import { createUser, createAddress, createProductWithVariant, createOrder } from '../../__tests__/helpers/fixtures';
import { json, jsonHeaders } from '../../__tests__/helpers/http';

// createShipment does real Shiprocket network calls — mocked so these tests
// exercise the admin.ts status-update logic (the re-ship guard, persisting
// the shipment id, the outcome flags) without hitting Shiprocket.
const createShipmentMock = vi.fn();
vi.mock('../../lib/shiprocket', () => ({
  createShipment: (...args: unknown[]) => createShipmentMock(...args),
}));

vi.mock('../../lib/order-notifications', () => ({ notifyShipped: vi.fn(), notifyCancelled: vi.fn(), notifyRefund: vi.fn(), alertStaff: vi.fn() }));

beforeEach(async () => {
  await resetDb();
  createShipmentMock.mockReset();
});
afterAll(async () => {
  await prisma.$disconnect();
});

async function setStatus(token: string, orderId: string, status: string, extra: Record<string, unknown> = {}) {
  const body = JSON.stringify({ status, ...extra });
  return app.request(`/api/admin/orders/${orderId}/status`, {
    method: 'PATCH',
    headers: jsonHeaders(body, { Authorization: `Bearer ${token}` }),
    body,
  });
}

async function paidOrder() {
  const address = await createAddress();
  const { product, variant } = await createProductWithVariant();
  const order = await createOrder({
    addressId: address.id,
    variantId: variant.id,
    productId: product.id,
    productName: product.name,
    status: 'PROCESSING',
    paymentStatus: 'PAID',
  });
  return order;
}

describe('PATCH /api/admin/orders/:id/status — Shiprocket', () => {
  it('auto-creates a shipment on the first SHIPPED, stores the AWB + shipment id, and reports the pickup', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const order = await paidOrder();
    createShipmentMock.mockResolvedValue({ shipmentId: 555, trackingNumber: 'AWB123', courierName: 'Delhivery', pickupScheduled: true });

    const res = await setStatus(accessToken, order.id, 'SHIPPED');
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.shiprocketOutcome).toBe('created');
    expect(body.pickupScheduled).toBe(true);

    const stored = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(stored.trackingNumber).toBe('AWB123');
    expect(stored.shiprocketShipmentId).toBe('555');
    expect(createShipmentMock).toHaveBeenCalledTimes(1);
  });

  it('still ships and reports created when the AWB is assigned but the pickup request failed', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const order = await paidOrder();
    createShipmentMock.mockResolvedValue({ shipmentId: 556, trackingNumber: 'AWB456', courierName: 'BlueDart', pickupScheduled: false });

    const res = await setStatus(accessToken, order.id, 'SHIPPED');
    const body = await json(res);
    expect(body.shiprocketOutcome).toBe('created');
    expect(body.pickupScheduled).toBe(false);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).trackingNumber).toBe('AWB456');
  });

  it('does NOT create a second shipment when an order is re-marked SHIPPED after moving away and back', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const order = await paidOrder();
    createShipmentMock.mockResolvedValue({ shipmentId: 777, trackingNumber: 'AWB777', courierName: null, pickupScheduled: true });

    await setStatus(accessToken, order.id, 'SHIPPED');
    await setStatus(accessToken, order.id, 'PROCESSING');
    createShipmentMock.mockClear();

    const res = await setStatus(accessToken, order.id, 'SHIPPED');
    expect(res.status).toBe(200);
    expect((await json(res)).shiprocketOutcome).toBe('skipped');
    expect(createShipmentMock).not.toHaveBeenCalled();

    const stored = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(stored.trackingNumber).toBe('AWB777'); // unchanged
    expect(stored.shiprocketShipmentId).toBe('777');
  });

  it('persists the shipment id even when AWB assignment fails, and reports it as partial', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const order = await paidOrder();
    createShipmentMock.mockResolvedValue({ shipmentId: 999, trackingNumber: null, courierName: null, pickupScheduled: false });

    const res = await setStatus(accessToken, order.id, 'SHIPPED');
    expect(res.status).toBe(200);
    expect((await json(res)).shiprocketOutcome).toBe('partial');

    const stored = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(stored.status).toBe('SHIPPED'); // status change still went through
    expect(stored.shiprocketShipmentId).toBe('999');
    expect(stored.trackingNumber).toBeNull();
  });

  it('still ships the order when Shiprocket returns nothing, reporting failed', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const order = await paidOrder();
    createShipmentMock.mockResolvedValue(null);

    const res = await setStatus(accessToken, order.id, 'SHIPPED');
    expect(res.status).toBe(200);
    expect((await json(res)).shiprocketOutcome).toBe('failed');

    const stored = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(stored.status).toBe('SHIPPED');
    expect(stored.shiprocketShipmentId).toBeNull();
  });

  it('does not call Shiprocket when the admin supplies a tracking number themselves', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const order = await paidOrder();

    const res = await setStatus(accessToken, order.id, 'SHIPPED', { trackingNumber: 'MANUAL-999' });
    expect(res.status).toBe(200);
    expect(createShipmentMock).not.toHaveBeenCalled();

    const stored = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(stored.trackingNumber).toBe('MANUAL-999');
  });

  it('refuses to mark an unpaid order SHIPPED (no Shiprocket call for merchandise nobody paid for)', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const address = await createAddress();
    const { product, variant } = await createProductWithVariant();
    const order = await createOrder({
      addressId: address.id,
      variantId: variant.id,
      productId: product.id,
      productName: product.name,
      status: 'PENDING',
      paymentStatus: 'PENDING',
    });

    const res = await setStatus(accessToken, order.id, 'SHIPPED');
    expect(res.status).toBe(400);
    expect(createShipmentMock).not.toHaveBeenCalled();
  });
});
