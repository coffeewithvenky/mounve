import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { prisma } from '@mounve/db';
import { app } from '../../app';
import { resetDb } from '../../__tests__/helpers/db';
import { createUser } from '../../__tests__/helpers/fixtures';
import { json, jsonHeaders, noBodyHeaders } from '../../__tests__/helpers/http';

beforeEach(resetDb);
afterAll(async () => {
  await prisma.$disconnect();
});

async function getPublicSettings() {
  return app.request('/api/settings/public');
}
async function getAdminSettings(token: string) {
  return app.request('/api/admin/settings', { headers: noBodyHeaders({ Authorization: `Bearer ${token}` }) });
}
async function patchAdminSettings(token: string, data: Record<string, unknown>) {
  const body = JSON.stringify(data);
  return app.request('/api/admin/settings', {
    method: 'PATCH',
    headers: jsonHeaders(body, { Authorization: `Bearer ${token}` }),
    body,
  });
}

describe('GET /api/settings/public', () => {
  it('returns the compiled-in default tax rate when nothing has ever been set', async () => {
    const res = await getPublicSettings();
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.data.taxRate).toBe(0.05);
  });

  it('reflects a rate an admin has changed, with no auth required', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    await patchAdminSettings(accessToken, { taxRate: 0.12 });

    const res = await getPublicSettings();
    expect((await json(res)).data.taxRate).toBe(0.12);
  });

  it('returns the compiled-in default shipping prices and threshold when nothing has ever been set', async () => {
    const res = await getPublicSettings();
    const body = await json(res);
    expect(body.data.shippingPrices).toEqual({ STANDARD: 99, EXPRESS: 199 });
    expect(body.data.freeShippingThreshold).toBe(1999);
  });

  it('reflects shipping prices and threshold an admin has changed', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    await patchAdminSettings(accessToken, {
      shippingPrices: { STANDARD: 49, EXPRESS: 149 },
      freeShippingThreshold: 999,
    });

    const res = await getPublicSettings();
    const body = await json(res);
    expect(body.data.shippingPrices).toEqual({ STANDARD: 49, EXPRESS: 149 });
    expect(body.data.freeShippingThreshold).toBe(999);
  });
});

describe('GET /api/admin/settings', () => {
  it('returns the current tax rate', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const res = await getAdminSettings(accessToken);
    expect(res.status).toBe(200);
    expect((await json(res)).data.taxRate).toBe(0.05);
  });

  it('requires admin auth', async () => {
    const { accessToken } = await createUser(); // plain CUSTOMER
    const res = await getAdminSettings(accessToken);
    expect(res.status).toBe(403);
  });
});

describe('PATCH /api/admin/settings', () => {
  it('updates the tax rate and audit-logs the change', async () => {
    const { user, accessToken } = await createUser({ role: 'ADMIN' });
    const res = await patchAdminSettings(accessToken, { taxRate: 0.18 });
    expect(res.status).toBe(200);
    expect((await json(res)).data.taxRate).toBe(0.18);

    const stored = await prisma.storeSetting.findUniqueOrThrow({ where: { key: 'taxRate' } });
    expect(stored.value).toBe(0.18);

    const auditLog = await prisma.auditLog.findFirst({ where: { action: 'SETTINGS_UPDATED', userId: user.id } });
    expect(auditLog).not.toBeNull();
    expect((auditLog?.details as { taxRate: number }).taxRate).toBe(0.18);
  });

  it('rejects a negative rate', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const res = await patchAdminSettings(accessToken, { taxRate: -0.01 });
    expect(res.status).toBe(400);
  });

  it('rejects an implausibly high rate (the "typed 18 instead of 0.18" guard)', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const res = await patchAdminSettings(accessToken, { taxRate: 18 });
    expect(res.status).toBe(400);
  });

  it('is not reachable by a non-admin', async () => {
    const { accessToken } = await createUser();
    const res = await patchAdminSettings(accessToken, { taxRate: 0.12 });
    expect(res.status).toBe(403);

    const res2 = await getPublicSettings();
    expect((await json(res2)).data.taxRate).toBe(0.05); // unchanged
  });

  it('updates shipping prices and the free-shipping threshold independently of tax rate', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const res = await patchAdminSettings(accessToken, {
      shippingPrices: { STANDARD: 49, EXPRESS: 149 },
      freeShippingThreshold: 999,
    });
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.data.shippingPrices).toEqual({ STANDARD: 49, EXPRESS: 149 });
    expect(body.data.freeShippingThreshold).toBe(999);
    // A shipping-only save must not have touched taxRate.
    expect(body.data.taxRate).toBeUndefined();

    const settings = await getAdminSettings(accessToken);
    expect((await json(settings)).data.taxRate).toBe(0.05); // still the default
  });

  it('rejects a shipping price that looks like a typo', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const res = await patchAdminSettings(accessToken, {
      shippingPrices: { STANDARD: 99, EXPRESS: 50000 },
    });
    expect(res.status).toBe(400);
  });

  it('rejects an empty PATCH body', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const res = await patchAdminSettings(accessToken, {});
    expect(res.status).toBe(400);
  });
});
