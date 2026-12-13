export type OrderSide = 'BUY' | 'SELL';

export interface PortfolioPosition {
  readonly symbol: string;
  readonly allocationPercent: string;
  readonly marketPrice?: string;
}

export interface OrderSplittingInput {
  readonly totalAmount: string;
  readonly side: OrderSide;
  readonly positions: readonly PortfolioPosition[];
  readonly defaultStockPrice: string;
  readonly shareQuantityPrecision: number;
}

export interface SplitOrderLine {
  readonly symbol: string;
  readonly allocationPercent: string;
  readonly targetAmount: string;
  readonly unitPrice: string;
  readonly priceSource: 'DEFAULT' | 'PARTNER';
  readonly quantity: string;
  readonly estimatedNotional: string;
  readonly residualAmount: string;
}

export interface SplitOrder {
  readonly side: OrderSide;
  readonly currency: 'USD';
  readonly requestedAmount: string;
  readonly quantityPrecision: number;
  readonly estimatedNotional: string;
  readonly residualAmount: string;
  readonly lines: readonly SplitOrderLine[];
}

export type OrderSplittingErrorCode =
  | 'INVALID_SIDE'
  | 'INVALID_AMOUNT'
  | 'EMPTY_PORTFOLIO'
  | 'INVALID_SYMBOL'
  | 'DUPLICATE_SYMBOL'
  | 'INVALID_ALLOCATION'
  | 'ALLOCATION_SUM_INVALID'
  | 'INVALID_MARKET_PRICE'
  | 'INVALID_DEFAULT_PRICE'
  | 'INVALID_SHARE_PRECISION'
  | 'NO_EXECUTABLE_QUANTITY';

export class OrderSplittingError extends Error {
  constructor(
    public readonly code: OrderSplittingErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'OrderSplittingError';
  }
}
