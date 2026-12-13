import type { GeneratedOrder } from '../domain/generated-order';
import { splitOrder } from '../domain/order-splitting';
import { InMemoryOrderRepository } from './in-memory-order.repository';

function orderFixture(id = 'A', createdAt = '2026-02-04T15:00:00.000Z') {
  const originalPositions = [
    { symbol: 'aapl', allocationPercent: '100', marketPrice: '20' },
  ];
  const split = splitOrder({
    side: 'BUY',
    totalAmount: '100',
    positions: originalPositions,
    defaultStockPrice: '100',
    shareQuantityPrecision: 3,
  });
  return {
    ...split,
    lines: split.lines.map((line) => ({ ...line })),
    id,
    createdAt,
    originalPositions,
    status: 'GENERATED',
    scheduledFor: createdAt,
    schedule: {
      eligibility: 'IMMEDIATE',
      marketTimezone: 'America/New_York',
      marketOpenTime: '09:30',
      marketCloseTime: '16:00',
    },
  } satisfies GeneratedOrder;
}

describe('InMemoryOrderRepository', () => {
  let repository: InMemoryOrderRepository;

  beforeEach(() => {
    repository = new InMemoryOrderRepository();
  });

  it('stores and retrieves generated orders by ID', () => {
    const order = orderFixture();
    repository.save(order);

    expect(repository.findById(order.id)).toEqual(order);
    expect(repository.findById('missing')).toBeUndefined();
  });

  it('rejects a duplicate identifier without overwriting the first order', () => {
    const order = orderFixture();
    repository.save(order);

    expect(() =>
      repository.save({ ...order, createdAt: '2026-02-05T15:00:00.000Z' }),
    ).toThrow('Order already exists');
    expect(repository.findById(order.id)).toEqual(order);
  });

  it('sorts newest first, breaks ties by ID, and paginates the sorted results', () => {
    repository.save(orderFixture('B', '2026-02-05T15:00:00.000Z'));
    repository.save(orderFixture('Z', '2026-02-06T15:00:00.000Z'));
    repository.save(orderFixture('A', '2026-02-05T15:00:00.000Z'));
    repository.save(orderFixture('Y', '2026-02-04T15:00:00.000Z'));

    expect(repository.list({ limit: 2 }).items.map(({ id }) => id)).toEqual([
      'Z',
      'A',
    ]);
    const page = repository.list({ limit: 2, offset: 2 });
    expect(page.items.map(({ id }) => id)).toEqual(['B', 'Y']);
    expect(page).toMatchObject({ total: 4, limit: 2, offset: 2 });
    expect(repository.list({ limit: 2, offset: 4 })).toEqual({
      items: [],
      total: 4,
      limit: 2,
      offset: 4,
    });
  });

  it.each([
    { limit: 0 },
    { limit: 101 },
    { limit: 2.5 },
    { offset: -1 },
    { offset: Infinity },
  ])('rejects invalid pagination %j', (page) => {
    expect(() => repository.list(page)).toThrow(RangeError);
  });

  it('starts each repository instance with empty history', () => {
    repository.save(orderFixture());

    expect(new InMemoryOrderRepository().list()).toEqual({
      items: [],
      total: 0,
      limit: 20,
      offset: 0,
    });
  });

  it('protects stored data from mutations through writes, lookups, and lists', () => {
    const order = orderFixture();
    const original = structuredClone(order);
    repository.save(order);
    order.originalPositions[0].marketPrice = '1';
    order.lines[0].quantity = '99.999';
    order.schedule.marketTimezone = 'UTC';

    const lookup = repository.findById(order.id);
    const page = repository.list();
    Object.assign(lookup?.lines[0] ?? {}, { quantity: '0.000' });
    Object.assign(page.items[0].originalPositions[0], { marketPrice: '2' });
    Object.assign(page.items[0].schedule, { marketOpenTime: '13:00' });

    expect(lookup?.lines[0].quantity).toBe('0.000');
    expect(page.items[0].originalPositions[0].marketPrice).toBe('2');
    expect(repository.findById(order.id)).toEqual(original);
    expect(repository.list().items).toEqual([original]);
  });
});
