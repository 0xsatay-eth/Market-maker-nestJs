import { Body, Controller, INestApplication, Post } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { IsString } from 'class-validator';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureHttp } from '../src/common/http/configure-http';
import { loadApplicationConfig } from '../src/config/application.config';
import { OrdersService } from '../src/orders/application/orders.service';
import { ORDERS_CLOCK } from '../src/orders/orders.module';

class TestPayload {
  @IsString()
  name!: string;
}

@Controller('test-validation')
class TestValidationController {
  @Post()
  accept(@Body() body: TestPayload): TestPayload {
    return body;
  }
}

describe('application bootstrap', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [
        AppModule.register(
          loadApplicationConfig({
            DEFAULT_STOCK_PRICE: '10',
            SHARE_QUANTITY_PRECISION: '7',
            MARKET_TIMEZONE: 'Etc/UTC',
          }),
        ),
      ],
      controllers: [TestValidationController],
    })
      .overrideProvider(ORDERS_CLOCK)
      .useValue(() => new Date('2026-03-09T10:00:00.000Z'))
      .compile();

    app = module.createNestApplication({ logger: false });
    configureHttp(app);
    await app.init();
    http = request(app.getHttpServer() as Parameters<typeof request>[0]);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('wires the orders service and a shared repository with validated settings', () => {
    const service = app.get(OrdersService);
    const order = service.create({
      side: 'SELL',
      totalAmount: '100.00',
      positions: [{ symbol: 'AAPL', allocationPercent: '100' }],
    });

    expect(order.quantityPrecision).toBe(7);
    expect(order.lines[0].quantity).toBe('10.0000000');
    expect(order.schedule.marketTimezone).toBe('Etc/UTC');
    expect(app.get(OrdersService).getById(order.id)).toEqual(order);
  });

  it('returns the health status', async () => {
    await http.get('/health').expect(200, { status: 'ok' });
  });

  it('returns a consistent not-found response', async () => {
    await http
      .get('/missing')
      .expect(404, { code: 'NOT_FOUND', message: 'Cannot GET /missing' });
  });

  it('accepts a valid DTO', async () => {
    await http.post('/test-validation').send({ name: 'example' }).expect(201, {
      name: 'example',
    });
  });

  it('rejects unknown request fields', async () => {
    await http
      .post('/test-validation')
      .send({ name: 'example', extra: true })
      .expect(400, {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed.',
        details: [
          {
            property: 'extra',
            constraints: {
              whitelistValidation: 'property extra should not exist',
            },
          },
        ],
      });
  });

  it('uses the error envelope for malformed JSON', async () => {
    await http
      .post('/test-validation')
      .set('Content-Type', 'application/json')
      .send('{')
      .expect(400)
      .expect(({ body }: { body: { code: string; message: string } }) => {
        expect(body.code).toBe('BAD_REQUEST');
        expect(body.message).toEqual(expect.any(String));
      });
  });
});
