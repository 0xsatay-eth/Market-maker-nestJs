import { MarketScheduler } from '../domain/market-scheduler';
import { InMemoryOrderRepository } from '../infrastructure/in-memory-order.repository';
import { OrderNotFoundError, OrdersService } from './orders.service';

const settings = { defaultStockPrice: '100', shareQuantityPrecision: 3 };
const market = {
  marketTimezone: 'America/New_York',
  marketOpenTime: '09:30',
  marketCloseTime: '16:00',
};

function setup() {
  const now = jest.fn(() => new Date('2026-03-06T21:00:00.123Z'));
  const repository = new InMemoryOrderRepository();
  const service = new OrdersService(
    settings,
    new MarketScheduler(market),
    repository,
    now,
  );
  return { now, repository, service };
}

function submission() {
  return {
    side: 'SELL' as const,
    totalAmount: '100',
    positions: [
      { symbol: ' aapl ', allocationPercent: '60' },
      { symbol: 'tsla', allocationPercent: '40', marketPrice: '150.000' },
    ],
  };
}

describe('OrdersService', () => {
  it('calculates, schedules, identifies, persists, and returns a generated instruction', () => {
    const { service, now } = setup();
    const input = submission();
    const order = service.create(input);

    expect(now).toHaveBeenCalledTimes(1);
    expect(order.id).toMatch(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    expect(order).toMatchObject({
      side: 'SELL',
      status: 'GENERATED',
      currency: 'USD',
      originalPositions: input.positions,
      requestedAmount: '100.00',
      estimatedNotional: '99.90',
      residualAmount: '0.10',
      createdAt: '2026-03-06T21:00:00.123Z',
      scheduledFor: '2026-03-09T13:30:00.000Z',
      quantityPrecision: 3,
      schedule: { ...market, eligibility: 'NEXT_OPEN' },
      lines: [
        { symbol: 'AAPL', unitPrice: '100.00', quantity: '0.600' },
        { symbol: 'TSLA', unitPrice: '150.00', quantity: '0.266' },
      ],
    });
    expect(service.getById(order.id)).toEqual(order);
    expect(service.list({ limit: 1 })).toEqual({
      items: [order],
      total: 1,
      limit: 1,
      offset: 0,
    });
    expect(service.create(input).id).not.toBe(order.id);
  });

  it('preserves original quotes and computed details when later orders use new settings', () => {
    const { repository, service, now } = setup();
    const input = submission();
    const original = service.create(input);
    input.positions[1].marketPrice = '2';
    Object.assign(original.lines[0], { quantity: '0.000' });

    const updated = new OrdersService(
      { defaultStockPrice: '200', shareQuantityPrecision: 7 },
      new MarketScheduler({ ...market, marketOpenTime: '10:30' }),
      repository,
      now,
    );
    const later = updated.create(input);

    expect(updated.getById(original.id)).toMatchObject({
      originalPositions: [{ symbol: ' aapl ' }, { marketPrice: '150.000' }],
      quantityPrecision: 3,
      schedule: { marketOpenTime: '09:30' },
      lines: [
        { unitPrice: '100.00', quantity: '0.600' },
        { quantity: '0.266' },
      ],
    });
    expect(later).toMatchObject({
      quantityPrecision: 7,
      schedule: { marketOpenTime: '10:30' },
      lines: [
        { unitPrice: '200.00', quantity: '0.3000000' },
        { quantity: '20.0000000' },
      ],
    });
  });

  it('uses the captured creation timestamp for immediate eligibility', () => {
    const { service, now } = setup();
    now.mockReturnValueOnce(new Date('2026-02-04T14:30:00.000Z'));

    const order = service.create(submission());
    expect(order.scheduledFor).toBe(order.createdAt);
    expect(order.schedule.eligibility).toBe('IMMEDIATE');
    expect(now).toHaveBeenCalledTimes(1);
  });

  it('reports a missing order with an application error', () => {
    const { service } = setup();
    expect(() => service.getById('missing')).toThrow(OrderNotFoundError);
  });

  it('does not use the clock or write history for invalid allocations', () => {
    const { service, now } = setup();
    const input = submission();
    input.positions[0].allocationPercent = '50';

    expect(() => service.create(input)).toThrow(
      'Allocation percentages must sum to 100.',
    );
    expect(now).not.toHaveBeenCalled();
    expect(service.list().total).toBe(0);
  });

  it('does not write history if scheduling fails', () => {
    const { service, now } = setup();
    now.mockReturnValue(new Date(NaN));

    expect(() => service.create(submission())).toThrow(RangeError);
    expect(service.list().total).toBe(0);
  });
});
