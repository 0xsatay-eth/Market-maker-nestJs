import { IANAZone } from 'luxon';
import {
  isSupportedSharePrecision,
  isSupportedStockPrice,
} from '../orders/domain/order-precision';

export interface ApplicationConfig {
  readonly port: number;
  readonly defaultStockPrice: string;
  readonly shareQuantityPrecision: number;
  readonly marketTimezone: string;
  readonly marketOpenTime: string;
  readonly marketCloseTime: string;
}

export function loadApplicationConfig(
  env: NodeJS.ProcessEnv,
): ApplicationConfig {
  const port = readInteger('PORT', env.PORT ?? '3000', 1, 65535);
  const defaultStockPrice = env.DEFAULT_STOCK_PRICE ?? '100';
  if (!isSupportedStockPrice(defaultStockPrice)) {
    throw new Error(
      'DEFAULT_STOCK_PRICE must be a positive decimal with up to 18 integer and 24 fractional digits',
    );
  }

  const rawPrecision = env.SHARE_QUANTITY_PRECISION ?? '3';
  const shareQuantityPrecision = Number(rawPrecision);
  if (
    !/^\d+$/.test(rawPrecision) ||
    !isSupportedSharePrecision(shareQuantityPrecision)
  ) {
    throw new Error(
      'SHARE_QUANTITY_PRECISION must be an integer between 0 and 18',
    );
  }
  const marketTimezone = env.MARKET_TIMEZONE ?? 'America/New_York';
  if (!IANAZone.isValidZone(marketTimezone)) {
    throw new Error('MARKET_TIMEZONE must be a valid IANA timezone');
  }

  const marketOpenTime = readTime(
    'MARKET_OPEN_TIME',
    env.MARKET_OPEN_TIME ?? '09:30',
  );
  const marketCloseTime = readTime(
    'MARKET_CLOSE_TIME',
    env.MARKET_CLOSE_TIME ?? '16:00',
  );
  if (marketOpenTime >= marketCloseTime) {
    throw new Error('MARKET_CLOSE_TIME must be later than MARKET_OPEN_TIME');
  }

  return {
    port,
    defaultStockPrice,
    shareQuantityPrecision,
    marketTimezone,
    marketOpenTime,
    marketCloseTime,
  };
}

function readInteger(
  name: string,
  raw: string,
  min: number,
  max: number,
): number {
  const value = Number(raw);
  if (!/^\d+$/.test(raw) || value < min || value > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}`);
  }
  return value;
}

function readTime(name: string, raw: string): string {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(raw)) {
    throw new Error(`${name} must be a 24-hour time in HH:mm format`);
  }
  return raw;
}
