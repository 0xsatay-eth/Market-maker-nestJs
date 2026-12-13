import Decimal from 'decimal.js';

// The largest scaled share quotient has 60 digits. Multiplying it by a
// price of up to 42 digits still fits: its value is bounded by the target,
// and its exact product has at most 42 fractional and 18 integer digits.
export const OrderDecimal = Decimal.clone({ precision: 96 });

export function isSupportedStockPrice(value: string): boolean {
  return (
    typeof value === 'string' &&
    /^\d{1,18}(?:\.\d{1,24})?$/.test(value) &&
    new OrderDecimal(value).gt(0)
  );
}

export function isSupportedSharePrecision(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= 18;
}
