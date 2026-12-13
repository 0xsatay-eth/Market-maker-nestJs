import type { MarketSchedule } from './market-scheduler';
import type { PortfolioPosition, SplitOrder } from './order-splitting.types';

export interface GeneratedOrder extends SplitOrder {
  readonly id: string;
  readonly status: 'GENERATED';
  readonly originalPositions: readonly PortfolioPosition[];
  readonly createdAt: string;
  readonly scheduledFor: string;
  readonly schedule: Omit<MarketSchedule, 'scheduledFor'>;
}
