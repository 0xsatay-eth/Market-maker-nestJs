import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { OrderPage } from '../application/order.repository';
import type { GeneratedOrder } from '../domain/generated-order';
import type { MarketSchedule } from '../domain/market-scheduler';
import type {
  OrderSide,
  PortfolioPosition,
  SplitOrderLine,
} from '../domain/order-splitting.types';

class OriginalPositionDto implements PortfolioPosition {
  @ApiProperty({ example: 'AAPL' })
  symbol!: string;

  @ApiProperty({ example: '60' })
  allocationPercent!: string;

  @ApiPropertyOptional({ example: '185.00' })
  marketPrice?: string;
}

class OrderLineDto implements SplitOrderLine {
  @ApiProperty({ example: 'AAPL' })
  symbol!: string;

  @ApiProperty({
    example: '60',
    description: 'Percentage as a decimal string.',
  })
  allocationPercent!: string;

  @ApiProperty({
    example: '60.00',
    description: 'USD allocation after whole-cent apportionment.',
  })
  targetAmount!: string;

  @ApiProperty({
    example: '185.00',
    description: 'USD per share as a decimal string.',
  })
  unitPrice!: string;

  @ApiProperty({ enum: ['DEFAULT', 'PARTNER'] })
  priceSource!: SplitOrderLine['priceSource'];

  @ApiProperty({
    example: '0.324',
    description: 'Share quantity rounded down, displayed at order precision.',
  })
  quantity!: string;

  @ApiProperty({
    example: '59.94',
    description: 'Exact estimated USD notional, including any sub-cent digits.',
  })
  estimatedNotional!: string;

  @ApiProperty({
    example: '0.06',
    description:
      'Target minus estimated notional, with sub-cent digits preserved.',
  })
  residualAmount!: string;
}

class OrderScheduleDto implements Omit<MarketSchedule, 'scheduledFor'> {
  @ApiProperty({ example: 'America/New_York' })
  marketTimezone!: string;

  @ApiProperty({
    example: '09:30',
    description: 'Configured local opening time (inclusive).',
  })
  marketOpenTime!: string;

  @ApiProperty({
    example: '16:00',
    description: 'Configured local closing time (exclusive).',
  })
  marketCloseTime!: string;

  @ApiProperty({
    enum: ['IMMEDIATE', 'NEXT_OPEN'],
    description:
      'Eligibility at creation. Outside the weekday session, the order becomes eligible at the next opening. The model uses weekdays only.',
  })
  eligibility!: MarketSchedule['eligibility'];
}

export class OrderResponseDto implements GeneratedOrder {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: ['BUY', 'SELL'] })
  side!: OrderSide;

  @ApiProperty({ enum: ['USD'] })
  currency!: 'USD';

  @ApiProperty({
    enum: ['GENERATED'],
    description:
      'The service generated an instruction. It does not submit trades or confirm fills.',
  })
  status!: 'GENERATED';

  @ApiProperty({ type: [OriginalPositionDto] })
  originalPositions!: readonly OriginalPositionDto[];

  @ApiProperty({ example: '2026-03-06T21:00:00.000Z', format: 'date-time' })
  createdAt!: string;

  @ApiProperty({
    example: '2026-03-09T13:30:00.000Z',
    format: 'date-time',
    description: 'UTC execution eligibility timestamp.',
  })
  scheduledFor!: string;

  @ApiProperty({ type: OrderScheduleDto })
  schedule!: OrderScheduleDto;

  @ApiProperty({ type: 'integer', minimum: 0, maximum: 18, example: 3 })
  quantityPrecision!: number;

  @ApiProperty({
    example: '100.00',
    description: 'Requested USD amount, displayed to cents.',
  })
  requestedAmount!: string;

  @ApiProperty({
    example: '99.94',
    description: 'Total exact estimated USD notional.',
  })
  estimatedNotional!: string;

  @ApiProperty({
    example: '0.06',
    description: 'Requested amount minus estimated notional.',
  })
  residualAmount!: string;

  @ApiProperty({ type: [OrderLineDto] })
  lines!: readonly OrderLineDto[];
}

export class OrderPageResponseDto implements OrderPage {
  @ApiProperty({
    type: [OrderResponseDto],
    description:
      'Newest first, with ascending ID as the timestamp tie-breaker.',
  })
  items!: readonly OrderResponseDto[];

  @ApiProperty({ type: 'integer', minimum: 0, example: 42 })
  total!: number;

  @ApiProperty({ type: 'integer', minimum: 1, example: 20 })
  limit!: number;

  @ApiProperty({ type: 'integer', minimum: 0, example: 0 })
  offset!: number;
}
