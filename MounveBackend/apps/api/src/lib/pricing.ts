import {
  DEFAULT_SHIPPING_PRICES,
  FREE_SHIPPING_THRESHOLD,
  SHIPPING_RATES,
  TAX_RATE,
  includedGstPaise,
  toPaise,
} from '@mounve/shared';
import { getSetting } from './settings';

export type ShippingMethod = keyof typeof SHIPPING_RATES;

export interface PricingSettings {
  gstRate: number;
  shippingPrices: Record<ShippingMethod, number>;
  freeShippingThreshold: number;
}

export async function loadPricingSettings(): Promise<PricingSettings> {
  const [gstRate, shippingPrices, freeShippingThreshold] = await Promise.all([
    getSetting('taxRate', TAX_RATE),
    getSetting('shippingPrices', DEFAULT_SHIPPING_PRICES),
    getSetting('freeShippingThreshold', FREE_SHIPPING_THRESHOLD),
  ]);
  return { gstRate, shippingPrices, freeShippingThreshold };
}

/** All amounts in paise. Prices and shipping already include GST, so it is reported, never added. */
export function priceOrder(subtotal: number, method: ShippingMethod, settings: PricingSettings) {
  const free = subtotal >= toPaise(settings.freeShippingThreshold);
  const shipping = free ? 0 : toPaise(settings.shippingPrices[method] ?? DEFAULT_SHIPPING_PRICES[method]);
  const total = subtotal + shipping;
  return { subtotal, shipping, total, gst: includedGstPaise(total, settings.gstRate) };
}

export function buildQuote(subtotal: number, settings: PricingSettings) {
  return {
    subtotal,
    freeShippingThreshold: toPaise(settings.freeShippingThreshold),
    options: (Object.keys(SHIPPING_RATES) as ShippingMethod[]).map((method) => {
      const { shipping, gst, total } = priceOrder(subtotal, method, settings);
      return { method, label: SHIPPING_RATES[method].label, days: SHIPPING_RATES[method].days, shipping, gst, total };
    }),
  };
}
