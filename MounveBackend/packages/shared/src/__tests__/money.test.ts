import { describe, expect, it } from 'vitest';
import { includedGstPaise, toPaise } from '../money';

describe('money', () => {
  it('extracts GST from an inclusive total', () => {
    expect(includedGstPaise(149000, 0.05)).toBe(7095);
    expect(includedGstPaise(0, 0.05)).toBe(0);
    expect(includedGstPaise(149000, 0)).toBe(0);
  });

  it('converts rupees without floating-point drift', () => {
    expect(toPaise(19.99)).toBe(1999);
    expect(toPaise(1490)).toBe(149000);
  });
});
