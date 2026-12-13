import {
  DEFAULT_ORDER_PAGE_LIMIT,
  MAX_ORDER_PAGE_LIMIT,
  type OrderPage,
  type OrderPagination,
  type OrderRepository,
} from '../application/order.repository';
import type { GeneratedOrder } from '../domain/generated-order';

export class InMemoryOrderRepository implements OrderRepository {
  private readonly orders = new Map<string, GeneratedOrder>();

  save(order: GeneratedOrder): void {
    if (this.orders.has(order.id)) {
      throw new Error(`Order already exists: ${order.id}`);
    }
    this.orders.set(order.id, structuredClone(order));
  }

  findById(id: string): GeneratedOrder | undefined {
    const order = this.orders.get(id);
    return order === undefined ? undefined : structuredClone(order);
  }

  list({
    limit = DEFAULT_ORDER_PAGE_LIMIT,
    offset = 0,
  }: OrderPagination = {}): OrderPage {
    if (
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > MAX_ORDER_PAGE_LIMIT
    ) {
      throw new RangeError(
        `Order page limit must be an integer between 1 and ${MAX_ORDER_PAGE_LIMIT}.`,
      );
    }
    if (!Number.isSafeInteger(offset) || offset < 0) {
      throw new RangeError(
        'Order page offset must be a nonnegative safe integer.',
      );
    }

    const sorted = [...this.orders.values()].sort((a, b) => {
      const timeOrder = Date.parse(b.createdAt) - Date.parse(a.createdAt);
      return timeOrder || (a.id < b.id ? -1 : Number(a.id > b.id));
    });

    return {
      items: structuredClone(sorted.slice(offset, offset + limit)),
      total: sorted.length,
      limit,
      offset,
    };
  }
}
