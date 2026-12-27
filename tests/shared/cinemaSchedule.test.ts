/** Campus-cinema time filtering for the upcoming list (S2). */
import { describe, expect, it } from 'vitest';
import { isUpcomingScreening } from '../../packages/shared/src/domain/cinemaSchedule.ts';

describe('isUpcomingScreening', () => {
  it('keeps later screenings today, drops started screenings, and drops previous days', () => {
    // 13:00 CET on 2 December 2026.
    const afternoon = new Date('2026-12-02T12:00:00Z');
    expect(isUpcomingScreening({ date: '2026-12-02T20:00:00' }, afternoon)).toBe(true);

    // 21:00 CET: the 20:00 screening has started.
    const evening = new Date('2026-12-02T20:00:00Z');
    expect(isUpcomingScreening({ date: '2026-12-02T20:00:00' }, evening)).toBe(false);

    // 00:30 CET on the next day.
    expect(isUpcomingScreening({ date: '2026-12-02T20:00:00' }, new Date('2026-12-02T23:30:00Z'))).toBe(false);
  });
});
