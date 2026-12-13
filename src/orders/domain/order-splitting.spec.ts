import Decimal from 'decimal.js';
import { splitOrder } from './order-splitting';
import {
  OrderSplittingError,
  type OrderSplittingErrorCode,
  type OrderSplittingInput,
  type SplitOrder,
} from './order-splitting.types';

const base: OrderSplittingInput = {
  side: 'BUY',
  totalAmount: '100.00',
  defaultStockPrice: '100',
  shareQuantityPrecision: 3,
  positions: [
    { symbol: ' aapl ', allocationPercent: '60' },
    { symbol: 'TSLA', allocationPercent: '40' },
  ],
};

const single = {
  ...base,
  positions: [{ symbol: 'brk.b', allocationPercent: '100' }],
};

const ExactDecimal = Decimal.clone({ precision: 100 });

function expectReconciled(order: SplitOrder): void {
  const totals = order.lines.reduce(
    (totals, line) => {
      const target = new ExactDecimal(line.targetAmount);
      const quantity = new ExactDecimal(line.quantity);
      const estimated = new ExactDecimal(line.estimatedNotional);
      const residual = new ExactDecimal(line.residualAmount);
      const price = new ExactDecimal(line.unitPrice);
      expect(quantity.times(price).eq(estimated)).toBe(true);
      expect(estimated.lte(target)).toBe(true);
      expect(estimated.plus(residual).eq(target)).toBe(true);
      const nextIncrement = new ExactDecimal(10).pow(-order.quantityPrecision);
      expect(quantity.plus(nextIncrement).times(price).gt(target)).toBe(true);
      expect(line.quantity).toBe(quantity.toFixed(order.quantityPrecision));
      return {
        target: totals.target.plus(target),
        estimated: totals.estimated.plus(estimated),
        residual: totals.residual.plus(residual),
      };
    },
    {
      target: new ExactDecimal(0),
      estimated: new ExactDecimal(0),
      residual: new ExactDecimal(0),
    },
  );
  expect(totals.target.eq(order.requestedAmount)).toBe(true);
  expect(totals.estimated.eq(order.estimatedNotional)).toBe(true);
  expect(totals.estimated.lte(order.requestedAmount)).toBe(true);
  expect(totals.residual.eq(order.residualAmount)).toBe(true);
  expect(totals.estimated.plus(totals.residual).eq(order.requestedAmount)).toBe(
    true,
  );
}

function expectOrderError(
  run: () => SplitOrder,
  code: OrderSplittingErrorCode,
): void {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(OrderSplittingError);
    expect(error).toMatchObject({ code });
    return;
  }
  throw new Error(`Expected order splitting to fail with ${code}`);
}

describe('splitOrder', () => {
  it.each(['BUY', 'SELL'] as const)(
    'splits a 60/40 %s at the default price',
    (side) => {
      const result = splitOrder({ ...base, side });
      expect(result).toEqual({
        side,
        currency: 'USD',
        requestedAmount: '100.00',
        quantityPrecision: 3,
        estimatedNotional: '100.00',
        residualAmount: '0.00',
        lines: [
          {
            symbol: 'AAPL',
            allocationPercent: '60',
            targetAmount: '60.00',
            unitPrice: '100.00',
            priceSource: 'DEFAULT',
            quantity: '0.600',
            estimatedNotional: '60.00',
            residualAmount: '0.00',
          },
          {
            symbol: 'TSLA',
            allocationPercent: '40',
            targetAmount: '40.00',
            unitPrice: '100.00',
            priceSource: 'DEFAULT',
            quantity: '0.400',
            estimatedNotional: '40.00',
            residualAmount: '0.00',
          },
        ],
      });
      expectReconciled(result);
    },
  );

  it('uses the configured default and prioritizes an explicit price', () => {
    const result = splitOrder({
      ...base,
      defaultStockPrice: '50',
      positions: [
        base.positions[0],
        { ...base.positions[1], marketPrice: '80.00' },
      ],
    });
    expect(result.lines).toMatchObject([
      { unitPrice: '50.00', priceSource: 'DEFAULT', quantity: '1.200' },
      { unitPrice: '80.00', priceSource: 'PARTNER', quantity: '0.500' },
    ]);
    expectReconciled(result);
  });

  it.each([
    [3, '0.333', '0.999', '0.001'],
    [7, '0.3333333', '0.9999999', '0.0000001'],
  ])(
    'floors recurring quantities at %i decimals and preserves sub-cent notionals',
    (precision, quantity, notional, residual) => {
      const result = splitOrder({
        ...single,
        totalAmount: '1',
        defaultStockPrice: '3',
        shareQuantityPrecision: precision,
      });
      expect(result.lines[0]).toMatchObject({ symbol: 'BRK.B', quantity });
      expect(result).toMatchObject({
        estimatedNotional: notional,
        residualAmount: residual,
      });
      expectReconciled(result);
    },
  );

  it('awards cents by remainder, then by normalized symbol regardless of input order', () => {
    const positions = [
      { symbol: 'Z', allocationPercent: '33.34' },
      { symbol: 'B', allocationPercent: '33.33' },
      { symbol: ' a ', allocationPercent: '33.33' },
    ];
    for (const ordered of [positions, [...positions].reverse()]) {
      const result = splitOrder({
        ...base,
        positions: ordered,
        totalAmount: '1.01',
        defaultStockPrice: '1',
      });
      const expected = { Z: '0.34', B: '0.33', A: '0.34' };
      expect(
        result.lines.map((line) => [line.symbol, line.targetAmount]),
      ).toEqual(
        ordered.map(({ symbol }) => {
          const normalized = symbol
            .trim()
            .toUpperCase() as keyof typeof expected;
          return [normalized, expected[normalized]];
        }),
      );
      expectReconciled(result);
    }
  });

  it('retains zero-share lines with and without an allocated cent', () => {
    const result = splitOrder({
      ...base,
      totalAmount: '0.02',
      positions: [
        { symbol: 'A', allocationPercent: '60', marketPrice: '10' },
        { symbol: 'B', allocationPercent: '30' },
        { symbol: 'C', allocationPercent: '10' },
      ],
    });
    expect(result.lines).toMatchObject([
      { targetAmount: '0.01', quantity: '0.001', residualAmount: '0.00' },
      { targetAmount: '0.01', quantity: '0.000', residualAmount: '0.01' },
      { targetAmount: '0.00', quantity: '0.000', residualAmount: '0.00' },
    ]);
    expectReconciled(result);
  });

  it('supports an executable one-cent order', () => {
    const result = splitOrder({
      ...single,
      totalAmount: '0.01',
      defaultStockPrice: '10',
    });
    expect(result.lines[0].quantity).toBe('0.001');
    expectReconciled(result);
  });

  it('keeps full precision at the maximum supported amount and minimum price', () => {
    const result = splitOrder({
      ...single,
      totalAmount: '999999999999999999.99',
      defaultStockPrice: '0.000000000000000000000001',
      shareQuantityPrecision: 18,
    });
    expect(result.lines[0].quantity).toBe(
      '999999999999999999990000000000000000000000.000000000000000000',
    );
    expectReconciled(result);
  });

  it('floors a quotient just below a share increment at 18 places', () => {
    const result = splitOrder({
      ...single,
      totalAmount: '1.00',
      defaultStockPrice: '1.000000000000000000000001',
      shareQuantityPrecision: 18,
    });
    expect(result.lines[0].quantity).toBe('0.999999999999999999');
    expectReconciled(result);
  });

  it('supports whole-share quantities and leaves the unused balance', () => {
    const result = splitOrder({
      ...single,
      totalAmount: '5',
      defaultStockPrice: '3',
      shareQuantityPrecision: 0,
    });
    expect(result.lines[0].quantity).toBe('1');
    expect(result.residualAmount).toBe('2.00');
    expectReconciled(result);
  });

  const invalidInputs: ReadonlyArray<
    readonly [OrderSplittingErrorCode, object]
  > = [
    ['INVALID_SIDE', { side: 'HOLD' }],
    ['EMPTY_PORTFOLIO', { positions: [] }],
    ['INVALID_AMOUNT', { totalAmount: '0' }],
    ['INVALID_AMOUNT', { totalAmount: '-1' }],
    ['INVALID_AMOUNT', { totalAmount: '0.001' }],
    ['INVALID_AMOUNT', { totalAmount: '1e2' }],
    ['INVALID_AMOUNT', { totalAmount: '1000000000000000000' }],
    ['INVALID_AMOUNT', { totalAmount: 100 }],
    ['INVALID_DEFAULT_PRICE', { defaultStockPrice: '0' }],
    ['INVALID_DEFAULT_PRICE', { defaultStockPrice: '-1' }],
    ['INVALID_DEFAULT_PRICE', { defaultStockPrice: '1000000000000000000' }],
    ['INVALID_SHARE_PRECISION', { shareQuantityPrecision: -1 }],
    ['INVALID_SHARE_PRECISION', { shareQuantityPrecision: 19 }],
    ['INVALID_SHARE_PRECISION', { shareQuantityPrecision: 3.5 }],
    ['INVALID_SHARE_PRECISION', { shareQuantityPrecision: '3' }],
    ['NO_EXECUTABLE_QUANTITY', { totalAmount: '0.01' }],
  ];
  it.each(invalidInputs)('rejects %s for %j', (code, changes) => {
    expectOrderError(() => splitOrder({ ...base, ...changes }), code);
  });

  it.each(['0', '-1', '101', 'NaN', '99.999999999', '1e2'])(
    'rejects invalid allocation %s',
    (allocationPercent) => {
      expectOrderError(
        () =>
          splitOrder({
            ...single,
            positions: [{ symbol: 'X', allocationPercent }],
          }),
        'INVALID_ALLOCATION',
      );
    },
  );

  it.each(['99.99999999', '100.00000001'])(
    'rejects a total weight of %s',
    (total) => {
      const positions = [
        { symbol: 'A', allocationPercent: '60' },
        {
          symbol: 'B',
          allocationPercent:
            total === '99.99999999' ? '39.99999999' : '40.00000001',
        },
      ];
      expectOrderError(
        () => splitOrder({ ...base, positions }),
        'ALLOCATION_SUM_INVALID',
      );
    },
  );

  it.each(['0', '-1', '', 'Infinity', '0.0000000000000000000000001', null])(
    'rejects a supplied invalid market price %j',
    (marketPrice) => {
      const input = {
        ...single,
        positions: [{ ...single.positions[0], marketPrice }],
      } as OrderSplittingInput;
      expectOrderError(() => splitOrder(input), 'INVALID_MARKET_PRICE');
    },
  );

  it.each(['', 'A A', '$A', 'A..B', 'ß', '1XYZ'])(
    'rejects symbol %j',
    (symbol) => {
      expectOrderError(
        () =>
          splitOrder({
            ...single,
            positions: [{ ...single.positions[0], symbol }],
          }),
        'INVALID_SYMBOL',
      );
    },
  );

  it('rejects duplicate symbols after trimming and normalization', () => {
    expectOrderError(
      () =>
        splitOrder({
          ...base,
          positions: [
            base.positions[0],
            { symbol: 'AAPL', allocationPercent: '40' },
          ],
        }),
      'DUPLICATE_SYMBOL',
    );
  });
});
