import { loadApplicationConfig } from './application.config';

describe('loadApplicationConfig', () => {
  it('provides defaults when settings are omitted', () => {
    expect(loadApplicationConfig({})).toEqual({
      port: 3000,
      defaultStockPrice: '100',
      shareQuantityPrecision: 3,
      marketTimezone: 'America/New_York',
      marketOpenTime: '09:30',
      marketCloseTime: '16:00',
    });
  });

  it('reads environment overrides and preserves decimal strings', () => {
    expect(
      loadApplicationConfig({
        PORT: '8080',
        DEFAULT_STOCK_PRICE: '123.4567890123456789',
        SHARE_QUANTITY_PRECISION: '7',
        MARKET_TIMEZONE: 'Europe/London',
        MARKET_OPEN_TIME: '08:00',
        MARKET_CLOSE_TIME: '16:30',
      }),
    ).toEqual({
      port: 8080,
      defaultStockPrice: '123.4567890123456789',
      shareQuantityPrecision: 7,
      marketTimezone: 'Europe/London',
      marketOpenTime: '08:00',
      marketCloseTime: '16:30',
    });
  });

  it('supports whole shares', () => {
    expect(
      loadApplicationConfig({ SHARE_QUANTITY_PRECISION: '0' })
        .shareQuantityPrecision,
    ).toBe(0);
  });

  it.each([
    ['PORT', ''],
    ['PORT', '0'],
    ['PORT', '65536'],
    ['PORT', '3e3'],
    ['DEFAULT_STOCK_PRICE', '0.00'],
    ['DEFAULT_STOCK_PRICE', '-1'],
    ['DEFAULT_STOCK_PRICE', 'Infinity'],
    ['DEFAULT_STOCK_PRICE', '0.0000000000000000000000001'],
    ['DEFAULT_STOCK_PRICE', '1000000000000000000'],
    ['SHARE_QUANTITY_PRECISION', '3.5'],
    ['SHARE_QUANTITY_PRECISION', '19'],
    ['MARKET_TIMEZONE', 'Mars/Olympus'],
    ['MARKET_OPEN_TIME', '9:30'],
    ['MARKET_CLOSE_TIME', '24:00'],
    ['MARKET_CLOSE_TIME', '09:30'],
    ['MARKET_CLOSE_TIME', '08:00'],
  ])('rejects invalid %s=%j', (key, value) => {
    expect(() => loadApplicationConfig({ [key]: value })).toThrow(key);
  });
});
