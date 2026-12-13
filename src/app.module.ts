import { Module, type DynamicModule } from '@nestjs/common';
import type { ApplicationConfig } from './config/application.config';
import { HealthController } from './health/health.controller';
import { OrdersModule } from './orders/orders.module';

@Module({ controllers: [HealthController] })
export class AppModule {
  static register(config: ApplicationConfig): DynamicModule {
    return { module: AppModule, imports: [OrdersModule.register(config)] };
  }
}
