import { Module, type DynamicModule } from '@nestjs/common';
import type { ApplicationConfig } from '../config/application.config';
import { OrdersService } from './application/orders.service';
import { MarketScheduler } from './domain/market-scheduler';
import { InMemoryOrderRepository } from './infrastructure/in-memory-order.repository';

@Module({})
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
          inject: [MarketScheduler, InMemoryOrderRepository],
          useFactory: (
            scheduler: MarketScheduler,
            repository: InMemoryOrderRepository,
          ) =>
            new OrdersService(
              { defaultStockPrice, shareQuantityPrecision },
              scheduler,
              repository,
              () => new Date(),
            ),
        },
      ],
      exports: [OrdersService],
    };
  }
}
