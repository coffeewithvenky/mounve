import { describe, expect, it } from 'vitest';
import { orderConfirmationEmail, type OrderForEmail } from '../email-templates';
import { assertProductionEnv } from '../env';

describe('assertProductionEnv', () => {
  it('names every missing setting in production and stays quiet elsewhere', () => {
    expect(() => assertProductionEnv({ NODE_ENV: 'production', JWT_SECRET: ' ' })).toThrow(/JWT_SECRET.*ORDER_TOKEN_SECRET/);
    expect(() => assertProductionEnv({ NODE_ENV: 'development' })).not.toThrow();
  });

  it('rejects short or repeated secrets', () => {
    const names = [
      'DATABASE_URL', 'REDIS_URL', 'RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET', 'RESEND_API_KEY',
      'FROM_EMAIL', 'ADMIN_EMAIL', 'STORE_URL', 'ADMIN_URL', 'API_PUBLIC_URL',
    ];
    const env = { NODE_ENV: 'production' as const, ...Object.fromEntries(names.map((name) => [name, 'x'])) };
    const secrets = (value: (i: number) => string) =>
      Object.fromEntries(['JWT_SECRET', 'JWT_REFRESH_SECRET', 'STOREFRONT_API_KEY', 'ORDER_TOKEN_SECRET'].map((n, i) => [n, value(i)]));
    expect(() => assertProductionEnv({ ...env, ...secrets(() => 'short') })).toThrow(/32 random/);
    expect(() => assertProductionEnv({ ...env, ...secrets(() => 'a'.repeat(32)) })).toThrow(/different/);
    expect(() => assertProductionEnv({ ...env, ...secrets((i) => String(i).repeat(32)) })).not.toThrow();
  });
});

describe('orderConfirmationEmail', () => {
  it('escapes what the customer typed', () => {
    const { html } = orderConfirmationEmail({
      id: 'o1', orderNumber: 'MV-1', contactName: '<img src=x>', subtotal: 1490, shippingCost: 99, tax: 75.67, total: 1589, items: [],
      shippingAddress: { name: 'A', line1: '<script>', line2: null, city: 'B', state: 'C', postalCode: '1' },
    } as unknown as OrderForEmail);
    expect(html).not.toMatch(/<img|<script/);
    expect(html).toContain('₹1,589');
    expect(html).toContain('₹75.67');
  });
});
