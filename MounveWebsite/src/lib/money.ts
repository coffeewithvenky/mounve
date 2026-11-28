import type { Money } from "./commerce/types";

const formatters = new Map<string, Intl.NumberFormat>();

/** "₹1,199" for whole amounts, "₹1,199.50" otherwise (never "₹1,199.5"). */
export function formatMoney(money: Money, locale = "en-GB"): string {
  const value = Number(money.amount);
  const digits = Number.isInteger(value) ? 0 : 2;
  const key = `${locale}:${money.currencyCode}:${digits}`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat(locale, {
      style: "currency",
      currency: money.currencyCode,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
    formatters.set(key, f);
  }
  return f.format(value);
}

/** Integer minor units avoid float drift when summing prices. */
export function toMinor(amount: string): number {
  return Math.round(Number(amount) * 100);
}

export function fromMinor(minor: number, currencyCode: string): Money {
  return { amount: (minor / 100).toFixed(2), currencyCode };
}

export function multiplyMoney(money: Money, qty: number): Money {
  return fromMinor(toMinor(money.amount) * qty, money.currencyCode);
}
