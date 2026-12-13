import { DateTime } from 'luxon';

export interface MarketSessionSettings {
  readonly marketTimezone: string;
  readonly marketOpenTime: string;
  readonly marketCloseTime: string;
}

export interface MarketSchedule extends MarketSessionSettings {
  readonly scheduledFor: string;
  readonly eligibility: 'IMMEDIATE' | 'NEXT_OPEN';
}

export class MarketScheduler {
  constructor(private readonly settings: MarketSessionSettings) {
    if (settings.marketOpenTime >= settings.marketCloseTime) {
      throw new RangeError(
        'Market closing time must be later than opening time.',
      );
    }
    this.settings = { ...settings };
  }

  schedule(now: Date): MarketSchedule {
    const local = DateTime.fromJSDate(now, {
      zone: this.settings.marketTimezone,
    });
    if (!local.isValid) {
      throw new RangeError(
        'Market scheduling requires a valid timestamp and timezone.',
      );
    }

    // Step through local calendar days to preserve the opening time across DST.
    for (let day = local; day.isValid; day = day.plus({ days: 1 })) {
      if (day.weekday > 5) continue;

      const open = this.sessionBoundary(day, this.settings.marketOpenTime);
      const close = this.sessionBoundary(day, this.settings.marketCloseTime);
      if (open >= close || local >= close) continue;

      const immediate = local >= open;
      const scheduledFor = (immediate ? local : open).toUTC().toISO();
      if (scheduledFor === null) break;
      return {
        ...this.settings,
        scheduledFor,
        eligibility: immediate ? 'IMMEDIATE' : 'NEXT_OPEN',
      };
    }
    throw new RangeError('Unable to determine the next market session.');
  }

  private sessionBoundary(day: DateTime, time: string): DateTime {
    const [hour, minute] = time.split(':').map(Number);
    const boundary = DateTime.fromObject(
      { year: day.year, month: day.month, day: day.day, hour, minute },
      { zone: this.settings.marketTimezone },
    );
    if (!boundary.isValid) {
      throw new RangeError('Market scheduling requires valid session times.');
    }
    // For configurable hours in a repeated local hour, use the earlier instant.
    return DateTime.min(...boundary.getPossibleOffsets()) ?? boundary;
  }
}
