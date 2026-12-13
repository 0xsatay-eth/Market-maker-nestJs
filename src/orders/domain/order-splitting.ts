import type Decimal from 'decimal.js';
import {
  isSupportedSharePrecision,
  isSupportedStockPrice,
  OrderDecimal,
} from './order-precision';
import {
  OrderSplittingError,
  type OrderSplittingInput,
  type SplitOrder,
  type SplitOrderLine,
} from './order-splitting.types';

interface PositionAllocation {
  readonly symbol: string;
  readonly allocation: Decimal;
  readonly unitPrice: Decimal;
  readonly priceSource: SplitOrderLine['priceSource'];
  cents: Decimal;
  readonly remainder: Decimal;
}

export function splitOrder(input: OrderSplittingInput): SplitOrder {
  const {
    side,
    totalAmount,
    positions,
    defaultStockPrice,
    shareQuantityPrecision,
  } = input;
  if (side !== 'BUY' && side !== 'SELL') {
    throw new OrderSplittingError('INVALID_SIDE', 'Side must be BUY or SELL.');
  }
  if (
    typeof totalAmount !== 'string' ||
    !/^\d{1,18}(?:\.\d{1,2})?$/.test(totalAmount) ||
    !new OrderDecimal(totalAmount).gt(0)
  ) {
    throw new OrderSplittingError(
      'INVALID_AMOUNT',
      'Total amount must be positive, with up to 18 integer and two fractional digits.',
    );
  }
  if (!isSupportedStockPrice(defaultStockPrice)) {
    throw new OrderSplittingError(
      'INVALID_DEFAULT_PRICE',
      'Default stock price is invalid.',
    );
  }
  if (!isSupportedSharePrecision(shareQuantityPrecision)) {
    throw new OrderSplittingError(
      'INVALID_SHARE_PRECISION',
      'Share quantity precision must be an integer between 0 and 18.',
    );
  }
  if (!Array.isArray(positions) || positions.length === 0) {
    throw new OrderSplittingError(
      'EMPTY_PORTFOLIO',
      'Portfolio must contain at least one position.',
    );
  }

  const requestedAmount = new OrderDecimal(totalAmount);
  const totalCents = requestedAmount.times(100);
  const allocations = allocateCents(
    positions,
    totalCents,
    new OrderDecimal(defaultStockPrice),
  );
  const shareScale = new OrderDecimal(10).pow(shareQuantityPrecision);
  let totalNotional = new OrderDecimal(0);
  const lines = allocations.map((position): SplitOrderLine => {
    const target = position.cents.div(100);
    // Integer division floors the positive number of share increments.
    const increments = target.times(shareScale).divToInt(position.unitPrice);
    const quantity = increments.div(shareScale);
    const notional = quantity.times(position.unitPrice);
    totalNotional = totalNotional.plus(notional);
    return {
      symbol: position.symbol,
      allocationPercent: position.allocation.toFixed(),
      targetAmount: target.toFixed(2),
      unitPrice: formatMoney(position.unitPrice),
      priceSource: position.priceSource,
      quantity: quantity.toFixed(shareQuantityPrecision),
      estimatedNotional: formatMoney(notional),
      residualAmount: formatMoney(target.minus(notional)),
    };
  });

  if (totalNotional.isZero()) {
    throw new OrderSplittingError(
      'NO_EXECUTABLE_QUANTITY',
      'Every position rounds down to zero shares.',
    );
  }

  return {
    side,
    currency: 'USD',
    requestedAmount: requestedAmount.toFixed(2),
    quantityPrecision: shareQuantityPrecision,
    estimatedNotional: formatMoney(totalNotional),
    residualAmount: formatMoney(requestedAmount.minus(totalNotional)),
    lines,
  };
}

function allocateCents(
  positions: OrderSplittingInput['positions'],
  totalCents: Decimal,
  defaultPrice: Decimal,
): PositionAllocation[] {
  const symbols = new Set<string>();
  let allocationTotal = new OrderDecimal(0);
  let remainingCents = totalCents;

  const allocations = positions.map(
    ({ symbol, allocationPercent, marketPrice }) => {
      const trimmedSymbol = typeof symbol === 'string' ? symbol.trim() : '';
      if (
        !/^[A-Za-z][A-Za-z0-9]{0,9}(?:[.-][A-Za-z0-9]{1,5})?$/.test(
          trimmedSymbol,
        )
      ) {
        throw new OrderSplittingError(
          'INVALID_SYMBOL',
          'Portfolio contains an invalid stock symbol.',
        );
      }
      const normalizedSymbol = trimmedSymbol.toUpperCase();
      if (symbols.has(normalizedSymbol)) {
        throw new OrderSplittingError(
          'DUPLICATE_SYMBOL',
          `Duplicate symbol: ${normalizedSymbol}.`,
        );
      }
      symbols.add(normalizedSymbol);

      if (
        typeof allocationPercent !== 'string' ||
        !/^\d{1,3}(?:\.\d{1,8})?$/.test(allocationPercent)
      ) {
        throw new OrderSplittingError(
          'INVALID_ALLOCATION',
          `Invalid allocation for ${normalizedSymbol}.`,
        );
      }
      const allocation = new OrderDecimal(allocationPercent);
      if (allocation.lte(0) || allocation.gt(100)) {
        throw new OrderSplittingError(
          'INVALID_ALLOCATION',
          `Invalid allocation for ${normalizedSymbol}.`,
        );
      }
      allocationTotal = allocationTotal.plus(allocation);

      if (marketPrice !== undefined && !isSupportedStockPrice(marketPrice)) {
        throw new OrderSplittingError(
          'INVALID_MARKET_PRICE',
          `Invalid market price for ${normalizedSymbol}.`,
        );
      }

      const exactCents = totalCents.times(allocation).div(100);
      const cents = exactCents.floor();
      remainingCents = remainingCents.minus(cents);
      return {
        symbol: normalizedSymbol,
        allocation,
        unitPrice:
          marketPrice === undefined
            ? defaultPrice
            : new OrderDecimal(marketPrice),
        priceSource: marketPrice === undefined ? 'DEFAULT' : 'PARTNER',
        cents,
        remainder: exactCents.minus(cents),
      } satisfies PositionAllocation;
    },
  );

  if (!allocationTotal.eq(100)) {
    throw new OrderSplittingError(
      'ALLOCATION_SUM_INVALID',
      'Allocation percentages must sum to 100.',
    );
  }

  // Rank a copy so the returned lines still follow the submitted order.
  const ranked = [...allocations].sort(
    (a, b) =>
      b.remainder.comparedTo(a.remainder) ||
      (a.symbol < b.symbol ? -1 : Number(a.symbol > b.symbol)),
  );
  for (const position of ranked) {
    if (remainingCents.isZero()) break;
    position.cents = position.cents.plus(1);
    remainingCents = remainingCents.minus(1);
  }
  return allocations;
}

function formatMoney(amount: Decimal): string {
  return amount.toFixed(Math.max(2, amount.decimalPlaces()));
}
