import { Logger, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureHttp } from '../src/common/http/configure-http';
import { configureOpenApi } from '../src/common/http/configure-openapi';
import { loadApplicationConfig } from '../src/config/application.config';
import type { OrderResponseDto } from '../src/orders/http/order-response.dto';
import { ORDERS_CLOCK } from '../src/orders/orders.module';

const PATH = '/api/v1/orders';
const FRIDAY_CLOSE = '2026-03-06T21:00:00.000Z';
const EMPTY_PAGE = { items: [], total: 0, limit: 20, offset: 0 };
const validBuy = {
  side: 'BUY',
  amount: '100.00',
  portfolio: [
    { symbol: ' aapl ', weight: '60', marketPrice: '185.00' },
    { symbol: 'TSLA', weight: '40' },
  ],
};

async function startApplication(now: () => Date) {
  const config = loadApplicationConfig({
    DEFAULT_STOCK_PRICE: '100',
    SHARE_QUANTITY_PRECISION: '3',
    MARKET_TIMEZONE: 'America/New_York',
    MARKET_OPEN_TIME: '09:30',
    MARKET_CLOSE_TIME: '16:00',
  });
  const module = await Test.createTestingModule({
    imports: [AppModule.register(config)],
  })
    .overrideProvider(ORDERS_CLOCK)
    .useValue(now)
    .compile();
  const app = module.createNestApplication({ logger: false });
  configureHttp(app);
  configureOpenApi(app);
  await app.init();

  return {
    app,
    http: request(app.getHttpServer() as Parameters<typeof request>[0]),
  };
}

describe('orders API', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  let now: jest.Mock<Date, []>;

  beforeEach(async () => {
    now = jest.fn(() => new Date(FRIDAY_CLOSE));
    ({ app, http } = await startApplication(now));
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await app?.close();
  });

  async function createOrder(payload = validBuy): Promise<OrderResponseDto> {
    const response = await http.post(PATH).send(payload).expect(201);
    const order = response.body as OrderResponseDto;
    expect(response.get('Location')).toBe(`${PATH}/${order.id}`);
    return order;
  }

  it('creates a BUY with mixed prices, preserves decimal strings and schedules across DST', async () => {
    const order = await createOrder();

    expect(order.id).toMatch(/^[a-f\d-]{36}$/);
    expect(order).toEqual({
      id: order.id,
      side: 'BUY',
      status: 'GENERATED',
      currency: 'USD',
      originalPositions: [
        { symbol: ' aapl ', allocationPercent: '60', marketPrice: '185.00' },
        { symbol: 'TSLA', allocationPercent: '40' },
      ],
      requestedAmount: '100.00',
      quantityPrecision: 3,
      estimatedNotional: '99.94',
      residualAmount: '0.06',
      createdAt: FRIDAY_CLOSE,
      scheduledFor: '2026-03-09T13:30:00.000Z',
      schedule: {
        marketTimezone: 'America/New_York',
        marketOpenTime: '09:30',
        marketCloseTime: '16:00',
        eligibility: 'NEXT_OPEN',
      },
      lines: [
        {
          symbol: 'AAPL',
          allocationPercent: '60',
          targetAmount: '60.00',
          unitPrice: '185.00',
          priceSource: 'PARTNER',
          quantity: '0.324',
          estimatedNotional: '59.94',
          residualAmount: '0.06',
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
    expect(now).toHaveBeenCalledTimes(1);
    await http.get(`${PATH}/${order.id}`).expect(200, order);
  });

  it('creates a SELL with sub-cent notional and immediate eligibility at opening', async () => {
    const opening = '2026-03-09T13:30:00.000Z';
    now.mockReturnValue(new Date(opening));
    const sell = await createOrder({
      side: 'SELL',
      amount: '1.00',
      portfolio: [{ symbol: 'AAPL', weight: '100', marketPrice: '3' }],
    });

    expect(sell).toMatchObject({
      side: 'SELL',
      estimatedNotional: '0.999',
      residualAmount: '0.001',
      createdAt: opening,
      scheduledFor: opening,
      schedule: { eligibility: 'IMMEDIATE' },
      lines: [
        {
          quantity: '0.333',
          estimatedNotional: '0.999',
          residualAmount: '0.001',
        },
      ],
    });
  });

  const invalidRequests: ReadonlyArray<
    readonly [string, object, number, string]
  > = [
    [
      'allocation sum',
      { ...validBuy, portfolio: [{ symbol: 'A', weight: '99' }] },
      422,
      'ALLOCATION_SUM_INVALID',
    ],
    [
      'duplicate symbols',
      {
        ...validBuy,
        portfolio: [
          { symbol: ' A ', weight: '50' },
          { symbol: 'a', weight: '50' },
        ],
      },
      422,
      'DUPLICATE_SYMBOL',
    ],
    [
      'all zero shares',
      { ...validBuy, amount: '0.01' },
      422,
      'NO_EXECUTABLE_QUANTITY',
    ],
    ['zero amount', { ...validBuy, amount: '0' }, 400, 'INVALID_AMOUNT'],
    [
      'excess amount scale',
      { ...validBuy, amount: '1.001' },
      400,
      'INVALID_AMOUNT',
    ],
    ['numeric amount', { ...validBuy, amount: 100 }, 400, 'VALIDATION_ERROR'],
    [
      'negative price',
      {
        ...validBuy,
        portfolio: [{ symbol: 'A', weight: '100', marketPrice: '-1' }],
      },
      400,
      'INVALID_MARKET_PRICE',
    ],
    [
      'numeric price',
      {
        ...validBuy,
        portfolio: [{ symbol: 'A', weight: '100', marketPrice: 10 }],
      },
      400,
      'VALIDATION_ERROR',
    ],
    [
      'null price',
      {
        ...validBuy,
        portfolio: [{ symbol: 'A', weight: '100', marketPrice: null }],
      },
      400,
      'VALIDATION_ERROR',
    ],
    [
      'numeric weight',
      { ...validBuy, portfolio: [{ symbol: 'A', weight: 100 }] },
      400,
      'VALIDATION_ERROR',
    ],
    [
      'invalid symbol',
      { ...validBuy, portfolio: [{ symbol: 'A A', weight: '100' }] },
      400,
      'INVALID_SYMBOL',
    ],
    [
      'missing amount',
      { side: 'BUY', portfolio: validBuy.portfolio },
      400,
      'VALIDATION_ERROR',
    ],
    [
      'missing nested weight',
      { ...validBuy, portfolio: [{ symbol: 'A' }] },
      400,
      'VALIDATION_ERROR',
    ],
    [
      'unsupported side',
      { ...validBuy, side: 'HOLD' },
      400,
      'VALIDATION_ERROR',
    ],
    [
      'unknown top-level field',
      { ...validBuy, extra: 'secret' },
      400,
      'VALIDATION_ERROR',
    ],
    [
      'unknown nested field',
      {
        ...validBuy,
        portfolio: [{ symbol: 'A', weight: '100', extra: 'secret' }],
      },
      400,
      'VALIDATION_ERROR',
    ],
    [
      'empty portfolio',
      { ...validBuy, portfolio: [] },
      400,
      'VALIDATION_ERROR',
    ],
    [
      'null nested item',
      { ...validBuy, portfolio: [null] },
      400,
      'VALIDATION_ERROR',
    ],
    [
      'nested array instead of an object',
      { ...validBuy, portfolio: [[]] },
      400,
      'VALIDATION_ERROR',
    ],
  ];

  it.each(invalidRequests)(
    'rejects %s without writing history',
    async (_name, payload, status, code) => {
      const response = await http.post(PATH).send(payload).expect(status);
      const body = response.body as { code: string; message: string };
      expect(body.code).toBe(code);
      expect(typeof body.message).toBe('string');
      expect(response.body).not.toHaveProperty('stack');
      expect(JSON.stringify(response.body)).not.toContain('secret');
      await http.get(PATH).expect(200, EMPTY_PAGE);
      expect(now).not.toHaveBeenCalled();
    },
  );

  it.each(['constructor', '__proto__', 'prototype', 'toString'])(
    'rejects a nested property removed by transformation (%s)',
    async (key) => {
      const payload = {
        ...validBuy,
        portfolio: [{ symbol: 'AAPL', weight: '100', [key]: 0 }],
      };
      await http.post(PATH).send(payload).expect(400, {
        code: 'VALIDATION_ERROR',
        message: 'Request contains an unsupported property.',
      });
      await http.get(PATH).expect(200, EMPTY_PAGE);
    },
  );

  it('returns a generic parser error for malformed JSON', async () => {
    await http
      .post(PATH)
      .set('Content-Type', 'application/json')
      .send('{"amount": invalid_marker}')
      .expect(400, { code: 'BAD_REQUEST', message: 'Invalid request syntax.' });
    await http.get(PATH).expect(200, EMPTY_PAGE);
  });

  it('returns 413 for a request body above the parser limit', async () => {
    await http
      .post(PATH)
      .send({ ...validBuy, amount: '1'.repeat(105 * 1024) })
      .expect(413, {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Request body is too large.',
      });
    await http.get(PATH).expect(200, EMPTY_PAGE);
  });

  it('lists and paginates newest-first history', async () => {
    const first = await createOrder();
    now.mockReturnValue(new Date('2026-03-09T15:30:00Z'));
    const second = await createOrder();
    await http
      .get(PATH)
      .expect(200, { ...EMPTY_PAGE, total: 2, items: [second, first] });
    await http
      .get(`${PATH}?limit=1`)
      .expect(200, { items: [second], total: 2, limit: 1, offset: 0 });
    await http
      .get(`${PATH}?limit=1&offset=1`)
      .expect(200, { items: [first], total: 2, limit: 1, offset: 1 });
    await http
      .get(`${PATH}?limit=1&offset=2`)
      .expect(200, { items: [], total: 2, limit: 1, offset: 2 });
  });

  it.each([
    'limit=0',
    'limit=101',
    'limit=1.5',
    'limit=1e1',
    'limit=',
    'limit=1&limit=2',
    'offset=-1',
    'offset=9007199254740992',
    'other=1',
  ])('rejects invalid pagination %s', async (query) => {
    const result = await http.get(`${PATH}?${query}`).expect(400);
    expect(result.body).toMatchObject({ code: 'VALIDATION_ERROR' });
  });

  it('returns 404 for an unknown UUID and 400 for a malformed identifier', async () => {
    const missing = 'd946f4f8-8547-4c7a-aa02-196647c66fbb';
    await http.get(`${PATH}/${missing}`).expect(404, {
      code: 'ORDER_NOT_FOUND',
      message: `Order ${missing} was not found.`,
    });
    const malformed = await http.get(`${PATH}/missing`).expect(400);
    expect(malformed.body).toMatchObject({ code: 'VALIDATION_ERROR' });
  });

  it('gives completed success and validation failure timing logs the response request ID', async () => {
    const logs = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);
    const success = await http.post(PATH).send(validBuy).expect(201);
    const failure = await http
      .post(`${PATH}?private=value`)
      .send({ extra: 'secret' })
      .expect(400);
    const malformed = await http
      .post(PATH)
      .set('Content-Type', 'application/json')
      .send('{')
      .expect(400);

    const ids = new Set<string>();
    for (const [result, status] of [
      [success, 201],
      [failure, 400],
      [malformed, 400],
    ] as const) {
      const requestId = result.get('X-Request-Id');
      expect(requestId).toMatch(/^[a-f\d-]{36}$/);
      if (requestId === undefined)
        throw new Error('Response is missing its request ID.');
      ids.add(requestId);
      const entry = logs.mock.calls
        .map(
          ([message]) => message as { requestId: string; durationMs: number },
        )
        .find((message) => message.requestId === requestId);
      expect(entry).toEqual({
        method: 'POST',
        path: PATH,
        status,
        durationMs: entry?.durationMs,
        requestId,
      });
      expect(Number.isFinite(entry?.durationMs)).toBe(true);
      expect(entry?.durationMs).toBeGreaterThanOrEqual(0);
    }
    expect(ids.size).toBe(3);
  });

  it('starts a fresh instance with empty history', async () => {
    const order = await createOrder();
    await app.close();
    ({ app, http } = await startApplication(now));
    await http.get(PATH).expect(200, EMPTY_PAGE);
    await http.get(`${PATH}/${order.id}`).expect(404);
  });

  it('publishes a Swagger document with the order and health contracts', async () => {
    await http.get('/docs/').expect(200);
    const response = await http.get('/docs-json').expect(200);
    const orderSchema = { $ref: '#/components/schemas/OrderResponseDto' };
    const jsonSchema = (schema: object) => ({
      content: { 'application/json': { schema } },
    });

    expect(response.body).toMatchObject({
      paths: {
        [PATH]: {
          post: {
            requestBody: {
              content: {
                'application/json': {
                  schema: {
                    $ref: '#/components/schemas/CreateOrderRequestDto',
                  },
                  examples: {
                    buy: { value: { side: 'BUY' } },
                    sell: { value: { side: 'SELL' } },
                  },
                },
              },
            },
            responses: {
              201: jsonSchema(orderSchema),
              400: jsonSchema({ $ref: '#/components/schemas/ApiErrorDto' }),
              413: jsonSchema({ $ref: '#/components/schemas/ApiErrorDto' }),
              422: jsonSchema({ $ref: '#/components/schemas/ApiErrorDto' }),
            },
          },
          get: {
            parameters: expect.arrayContaining([
              expect.objectContaining({
                name: 'limit',
                in: 'query',
                schema: {
                  type: 'integer',
                  minimum: 1,
                  maximum: 100,
                  default: 20,
                },
              }),
              expect.objectContaining({ name: 'offset', in: 'query' }),
            ]) as unknown,
            responses: {
              200: jsonSchema({
                $ref: '#/components/schemas/OrderPageResponseDto',
              }),
            },
          },
        },
        [`${PATH}/{id}`]: {
          get: {
            parameters: [
              expect.objectContaining({
                name: 'id',
                in: 'path',
                required: true,
              }),
            ],
            responses: {
              200: jsonSchema(orderSchema),
              404: jsonSchema({ $ref: '#/components/schemas/ApiErrorDto' }),
            },
          },
        },
        '/health': {
          get: {
            responses: {
              200: jsonSchema({
                properties: { status: { type: 'string', enum: ['ok'] } },
              }),
            },
          },
        },
      },
      components: {
        schemas: {
          PortfolioPositionRequestDto: {
            properties: {
              weight: { type: 'string' },
              marketPrice: { type: 'string' },
            },
          },
          OrderResponseDto: {
            properties: {
              estimatedNotional: { type: 'string' },
              scheduledFor: { type: 'string', format: 'date-time' },
            },
          },
        },
      },
    });
  });
});
