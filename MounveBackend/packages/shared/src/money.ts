/** Order money is stored in rupees; all arithmetic happens in whole paise. */
export const toPaise = (rupees: number): number => Math.round(rupees * 100);
export const toRupees = (paise: number): number => paise / 100;

/** GST contained in a GST-inclusive total. `rate` is a fraction, e.g. 0.05. */
export const includedGstPaise = (totalPaise: number, rate: number): number =>
  Math.round(totalPaise - totalPaise / (1 + rate));
