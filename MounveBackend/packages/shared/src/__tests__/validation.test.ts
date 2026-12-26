import { describe, it, expect } from 'vitest';
import {
  loginSchema,
  passwordSchema,
  addToCartSchema,
  checkoutSchema,
  productQuerySchema,
} from '../validation';

describe('loginSchema', () => {
  it('accepts valid data', () => {
    const result = loginSchema.safeParse({
      email: 'user@example.com',
      password: 'somepassword',
    });
    expect(result.success).toBe(true);
  });

  it('fails with empty email', () => {
    const result = loginSchema.safeParse({
      email: '',
      password: 'somepassword',
    });
    expect(result.success).toBe(false);
  });

  it('fails with empty password', () => {
    const result = loginSchema.safeParse({
      email: 'user@example.com',
      password: '',
    });
    expect(result.success).toBe(false);
  });
});

describe('addToCartSchema', () => {
  const validData = {
    variantId: '550e8400-e29b-41d4-a716-446655440001',
    quantity: 2,
  };

  it('accepts valid data', () => {
    const result = addToCartSchema.safeParse(validData);
    expect(result.success).toBe(true);
  });

  it('fails when quantity is less than 1', () => {
    const result = addToCartSchema.safeParse({
      ...validData,
      quantity: 0,
    });
    expect(result.success).toBe(false);
  });

  it('fails when variantId is missing', () => {
    const result = addToCartSchema.safeParse({
      quantity: 1,
    });
    expect(result.success).toBe(false);
  });
});

describe('checkoutSchema', () => {
  const valid = {
    contact: { name: 'Asha Rao', email: ' Asha@Example.com ', phone: '+91 98765 43210' },
    address: { line1: '123 Main Street', city: 'Mumbai', state: 'Maharashtra', postalCode: '400001' },
    shippingMethod: 'STANDARD',
    expectedTotal: 149000,
  };

  it('accepts a guest and tidies the email address', () => {
    expect(checkoutSchema.parse(valid).contact.email).toBe('asha@example.com');
  });

  it.each([
    ['a short PIN code', { address: { ...valid.address, postalCode: '4000' } }],
    ['a phone number with letters', { contact: { ...valid.contact, phone: 'call me maybe' } }],
    ['a phone number without digits', { contact: { ...valid.contact, phone: '----------' } }],
    ['a missing email', { contact: { name: 'Asha Rao', phone: '9876543210' } }],
    ['overnight shipping', { shippingMethod: 'OVERNIGHT' }],
    ['a fractional total', { expectedTotal: 1490.5 }],
  ])('rejects %s', (_case, change) => {
    expect(checkoutSchema.safeParse({ ...valid, ...change }).success).toBe(false);
  });
});

describe('productQuerySchema', () => {
  it('applies defaults when no params provided', () => {
    const result = productQuerySchema.parse({});
    expect(result.page).toBe(1);
    expect(result.limit).toBe(12);
    expect(result.sort).toBe('newest');
  });

  it('parses pagination params correctly', () => {
    const result = productQuerySchema.parse({
      page: '3',
      limit: '24',
    });
    expect(result.page).toBe(3);
    expect(result.limit).toBe(24);
  });

  it('rejects invalid page number', () => {
    const result = productQuerySchema.safeParse({ page: '0' });
    expect(result.success).toBe(false);
  });

  it('rejects limit exceeding max', () => {
    const result = productQuerySchema.safeParse({ limit: '100' });
    expect(result.success).toBe(false);
  });
});

it('limits new passwords by bcrypt byte length without changing existing logins', () => {
  const value = 'Ab1!' + 'é'.repeat(34);
  expect(passwordSchema.safeParse(value).success).toBe(true);
  expect(passwordSchema.safeParse(value + 'x').success).toBe(false);
  expect(loginSchema.safeParse({ email: 'user@example.com', password: value + 'x' }).success).toBe(true);
});
