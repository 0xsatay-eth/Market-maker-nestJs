import { Module, type DynamicModule } from '@nestjs/common';
import type { ApplicationConfig } from '../config/application.config';
import { OrdersService } from './application/orders.service';
import { OrdersController } from './http/orders.controller';
import { MarketScheduler } from './domain/market-scheduler';
import { InMemoryOrderRepository } from './infrastructure/in-memory-order.repository';

export const ORDERS_CLOCK = Symbol('ORDERS_CLOCK');

@Module({ controllers: [OrdersController] })
export class OrdersModule {
  static register(config: ApplicationConfig): DynamicModule {
    const {
      defaultStockPrice,
      shareQuantityPrecision,
      marketTimezone,
      marketOpenTime,
      marketCloseTime,
    } = config;
    return {
      module: OrdersModule,
      providers: [
        InMemoryOrderRepository,
        { provide: ORDERS_CLOCK, useValue: () => new Date() },
        {
          provide: MarketScheduler,
          useFactory: () =>
            new MarketScheduler({
              marketTimezone,
              marketOpenTime,
              marketCloseTime,
            }),
        },
        {
          provide: OrdersService,
          inject: [MarketScheduler, InMemoryOrderRepository, ORDERS_CLOCK],
          useFactory: (
            scheduler: MarketScheduler,
            repository: InMemoryOrderRepository,
            now: () => Date,
          ) =>
            new OrdersService(
              { defaultStockPrice, shareQuantityPrecision },
              scheduler,
              repository,
              now,
            ),
        },
      ],
      exports: [OrdersService],
    };
  }
}
