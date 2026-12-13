import { randomUUID } from 'node:crypto';
import type { GeneratedOrder } from '../domain/generated-order';
import type { MarketScheduler } from '../domain/market-scheduler';
import { splitOrder } from '../domain/order-splitting';
import type { OrderSplittingInput } from '../domain/order-splitting.types';
import type {
  OrderPage,
  OrderPagination,
  OrderRepository,
} from './order.repository';

type SizingSettings = Pick<
  OrderSplittingInput,
  'defaultStockPrice' | 'shareQuantityPrecision'
>;

export type CreateOrderInput = Omit<OrderSplittingInput, keyof SizingSettings>;

export class OrderNotFoundError extends Error {
  readonly code = 'ORDER_NOT_FOUND';

  constructor(id: string) {
    super(`Order ${id} was not found.`);
    this.name = 'OrderNotFoundError';
  }
}

export class OrdersService {
  constructor(
    private readonly settings: SizingSettings,
    private readonly scheduler: MarketScheduler,
    private readonly repository: OrderRepository,
    private readonly now: () => Date,
  ) {
    this.settings = { ...settings };
  }

  create(input: CreateOrderInput): GeneratedOrder {
    const { side, totalAmount, positions } = input;
    const split = splitOrder({
      ...this.settings,
      side,
      totalAmount,
      positions,
    });
    const now = this.now();
    const { scheduledFor, ...schedule } = this.scheduler.schedule(now);
    const order: GeneratedOrder = {
      ...split,
      id: randomUUID(),
      status: 'GENERATED',
      originalPositions: positions.map(
        ({ symbol, allocationPercent, marketPrice }) => ({
          symbol,
          allocationPercent,
          ...(marketPrice === undefined ? {} : { marketPrice }),
        }),
      ),
      createdAt: now.toISOString(),
      scheduledFor,
      schedule,
    };

    this.repository.save(order);
    return order;
  }

  getById(id: string): GeneratedOrder {
    const order = this.repository.findById(id);
    if (order === undefined) throw new OrderNotFoundError(id);
    return order;
  }

  list(pagination?: OrderPagination): OrderPage {
    return this.repository.list(pagination);
  }
}
