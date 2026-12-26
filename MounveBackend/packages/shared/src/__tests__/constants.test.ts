import { describe, it, expect } from 'vitest';
import {
  SIZES,
  SHIPPING_RATES,
  TAX_RATE,
  FREE_SHIPPING_THRESHOLD,
} from '../constants';

describe('SIZES', () => {
  it('has the expected values', () => {
    expect(SIZES).toEqual(['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL']);
  });

  it('has 7 sizes', () => {
    expect(SIZES).toHaveLength(7);
  });
});

describe('SHIPPING_RATES', () => {
  it('has STANDARD method with a price', () => {
    expect(SHIPPING_RATES.STANDARD).toBeDefined();
    expect(SHIPPING_RATES.STANDARD.price).toBe(99);
  });

  it('has EXPRESS method with a price', () => {
    expect(SHIPPING_RATES.EXPRESS).toBeDefined();
    expect(SHIPPING_RATES.EXPRESS.price).toBe(199);
  });

  it('all methods have price, days, and label', () => {
    for (const method of Object.values(SHIPPING_RATES)) {
      expect(method).toHaveProperty('price');
      expect(method).toHaveProperty('days');
      expect(method).toHaveProperty('label');
    }
  });
});

describe('TAX_RATE', () => {
  it('is 0.05 (GST on apparel)', () => {
    expect(TAX_RATE).toBe(0.05);
  });
});

describe('FREE_SHIPPING_THRESHOLD', () => {
  it('is 1999', () => {
    expect(FREE_SHIPPING_THRESHOLD).toBe(1999);
  });
});
