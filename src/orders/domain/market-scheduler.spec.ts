import { MarketScheduler } from './market-scheduler';

const settings = {
  marketTimezone: 'America/New_York',
  marketOpenTime: '09:30',
  marketCloseTime: '16:00',
};
const scheduler = new MarketScheduler(settings);

describe('MarketScheduler', () => {
  it.each([
    [
      'weekday before open',
      '2026-02-04T09:29:59.999-05:00',
      '2026-02-04T14:30:00.000Z',
      'NEXT_OPEN',
    ],
    [
      'exact open',
      '2026-02-04T09:30:00-05:00',
      '2026-02-04T14:30:00.000Z',
      'IMMEDIATE',
    ],
    [
      'during the session',
      '2026-02-04T11:24:25.123-05:00',
      '2026-02-04T16:24:25.123Z',
      'IMMEDIATE',
    ],
    [
      'last millisecond before close',
      '2026-02-04T15:59:59.999-05:00',
      '2026-02-04T20:59:59.999Z',
      'IMMEDIATE',
    ],
    [
      'exact close',
      '2026-02-04T16:00:00-05:00',
      '2026-02-05T14:30:00.000Z',
      'NEXT_OPEN',
    ],
    [
      'after close across UTC midnight',
      '2026-02-04T23:00:00-05:00',
      '2026-02-05T14:30:00.000Z',
      'NEXT_OPEN',
    ],
    [
      'Friday after close',
      '2026-02-06T17:00:00-05:00',
      '2026-02-09T14:30:00.000Z',
      'NEXT_OPEN',
    ],
    [
      'Saturday',
      '2026-02-07T10:00:00-05:00',
      '2026-02-09T14:30:00.000Z',
      'NEXT_OPEN',
    ],
    [
      'Sunday',
      '2026-02-08T23:45:00-05:00',
      '2026-02-09T14:30:00.000Z',
      'NEXT_OPEN',
    ],
    [
      'Monday open',
      '2026-02-09T09:30:00-05:00',
      '2026-02-09T14:30:00.000Z',
      'IMMEDIATE',
    ],
    [
      'spring DST weekend',
      '2026-03-06T17:00:00-05:00',
      '2026-03-09T13:30:00.000Z',
      'NEXT_OPEN',
    ],
    [
      'fall DST weekend',
      '2026-10-30T17:00:00-04:00',
      '2026-11-02T14:30:00.000Z',
      'NEXT_OPEN',
    ],
  ])('schedules %s', (_scenario, input, scheduledFor, eligibility) => {
    expect(scheduler.schedule(new Date(input))).toEqual({
      ...settings,
      scheduledFor,
      eligibility,
    });
  });

  it('uses the configured timezone and opening and closing times', () => {
    const custom = new MarketScheduler({
      marketTimezone: 'Asia/Kolkata',
      marketOpenTime: '08:15',
      marketCloseTime: '12:45',
    });

    expect(custom.schedule(new Date('2026-02-04T02:00:00Z'))).toMatchObject({
      scheduledFor: '2026-02-04T02:45:00.000Z',
      eligibility: 'NEXT_OPEN',
    });
    expect(custom.schedule(new Date('2026-02-04T07:15:00Z'))).toMatchObject({
      scheduledFor: '2026-02-05T02:45:00.000Z',
      eligibility: 'NEXT_OPEN',
    });
  });

  it('rejects a closing time earlier than opening', () => {
    expect(
      () => new MarketScheduler({ ...settings, marketCloseTime: '08:00' }),
    ).toThrow(RangeError);
  });

  it('rejects an invalid clock instant', () => {
    expect(() => scheduler.schedule(new Date(NaN))).toThrow(RangeError);
  });
});
