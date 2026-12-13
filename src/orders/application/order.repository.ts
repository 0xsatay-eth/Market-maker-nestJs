import type { GeneratedOrder } from '../domain/generated-order';

export const DEFAULT_ORDER_PAGE_LIMIT = 20;
export const MAX_ORDER_PAGE_LIMIT = 100;

export interface OrderPagination {
  readonly limit?: number;
  readonly offset?: number;
}

export interface OrderPage {
  readonly items: readonly GeneratedOrder[];
  readonly total: number;
  readonly limit: number;
  readonly offset: number;
}

export interface OrderRepository {
  save(order: GeneratedOrder): void;
  findById(id: string): GeneratedOrder | undefined;
  list(pagination?: OrderPagination): OrderPage;
}
