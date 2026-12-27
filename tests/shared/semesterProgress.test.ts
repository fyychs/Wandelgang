import { describe, expect, it } from 'vitest';
import { test, fc } from '@fast-check/vitest';
import { computeSemesterOverview, daysBetweenIsoDates, isoDateInBerlin, type Semester, type TimelineEvent } from '@wandelgang/shared';

// Inline fixtures keep these tests independent of the editable timeline.json (ADR 0004).
const SEMESTERS: Semester[] = [
  {
    id: 'ss2026',
    kind: 'summer',
    label: { en: 'Summer Semester 2026', de: 'Sommersemester 2026' },
    startDate: '2026-04-01',
    endDate: '2026-09-30',
    lectureStartDate: '2026-04-13',
    lectureEndDate: '2026-07-17',
  },
  {
    id: 'ws2026',
    kind: 'winter',
    label: { en: 'Winter Semester 2026/27', de: 'Wintersemester 2026/27' },
    startDate: '2026-10-01',
    endDate: '2027-03-31',
    lectureStartDate: '2026-10-12',
    lectureEndDate: '2027-02-05',
  },
];

const TIMELINE_EVENTS: TimelineEvent[] = [
  {
    id: 'ws2026-break',
    semesterId: 'ws2026',
    kind: 'semester_break',
    title: { en: 'Semester break', de: 'Semesterferien' },
    startDate: '2027-02-06',
    endDate: '2027-04-11',
  },
  {
    id: 'ws2026-winter-break',
    semesterId: 'ws2026',
    kind: 'winter_break',
    title: { en: 'Winter break', de: 'Vorlesungsfreie Tage' },
    startDate: '2026-12-24',
    endDate: '2027-01-06',
  },
  {
    id: 'ss2026-break',
    semesterId: 'ss2026',
    kind: 'semester_break',
    title: { en: 'Semester break', de: 'Semesterferien' },
    startDate: '2026-07-18',
    endDate: '2026-10-11',
  },
];

describe('semesterProgress', () => {
  it('detects active semester, lecture period, and upcoming events on 2026-11-30', () => {
    const overview = computeSemesterOverview(SEMESTERS, TIMELINE_EVENTS, '2026-11-30');
    expect(overview.activeSemester?.id).toBe('ws2026');
    expect(overview.isLecturePeriod).toBe(true);
    expect(overview.progressPercent).toBeGreaterThan(25);
    expect(overview.progressPercent).toBeLessThan(40);
    expect(overview.upcomingEvents[0]?.id).toBe('ws2026-winter-break');
  });

  it.each([
    ['2026-12-23', true, null],
    ['2026-12-24', false, 'ws2026-winter-break'],
    ['2027-01-06', false, 'ws2026-winter-break'],
    ['2027-01-07', true, null],
  ])('on %s: lectures %s, lecture-free days %s', (today, lectures, freeDays) => {
    const overview = computeSemesterOverview(SEMESTERS, TIMELINE_EVENTS, today);
    expect(overview.activeSemester?.id).toBe('ws2026');
    expect(overview.isLecturePeriod).toBe(lectures);
    expect(overview.lectureFreeDays?.id ?? null).toBe(freeDays);
  });

  it("keeps the lecture period in a semester without lecture-free days, and ignores another semester's", () => {
    const withoutBreak = TIMELINE_EVENTS.filter((event) => event.kind !== 'winter_break');
    const plain = computeSemesterOverview(SEMESTERS, withoutBreak, '2026-12-24');
    expect([plain.isLecturePeriod, plain.lectureFreeDays]).toEqual([true, null]);

    const elsewhere = TIMELINE_EVENTS.map((event) => (event.kind === 'winter_break' ? { ...event, semesterId: 'ss2026' } : event));
    const other = computeSemesterOverview(SEMESTERS, elsewhere, '2026-12-24');
    expect([other.isLecturePeriod, other.lectureFreeDays]).toEqual([true, null]);
  });

  it('detects semester break outside lecture dates', () => {
    const overview = computeSemesterOverview(SEMESTERS, TIMELINE_EVENTS, '2026-08-20');
    expect(overview.activeSemester?.id).toBe('ss2026');
    expect(overview.isLecturePeriod).toBe(false);
  });

  it('returns null activeSemester outside covered range', () => {
    const overview = computeSemesterOverview(SEMESTERS, TIMELINE_EVENTS, '2035-01-01');
    expect(overview.activeSemester).toBeNull();
    expect(overview.progressPercent).toBe(0);
    expect(overview.upcomingEvents).toHaveLength(0);
  });

  it('formats Berlin ISO date respecting Europe/Berlin midnight boundary', () => {
    // 2026-11-30T23:30:00Z is 2026-12-01 00:30 CET in Munich
    expect(isoDateInBerlin(new Date('2026-11-30T23:30:00Z'))).toBe('2026-12-01');
  });

  test.prop([fc.integer({ min: 2025, max: 2028 }), fc.integer({ min: 1, max: 12 }), fc.integer({ min: 1, max: 28 })])(
    'progress percentage is always clamped to [0, 100] and upcoming events are chronologically sorted',
    (year, month, day) => {
      const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const overview = computeSemesterOverview(SEMESTERS, TIMELINE_EVENTS, iso);
      expect(overview.progressPercent).toBeGreaterThanOrEqual(0);
      expect(overview.progressPercent).toBeLessThanOrEqual(100);
      expect(overview.daysRemainingInSemester).toBeGreaterThanOrEqual(0);
      for (let i = 1; i < overview.upcomingEvents.length; i++) {
        const prev = overview.upcomingEvents[i - 1];
        const curr = overview.upcomingEvents[i];
        expect(prev && curr && prev.startDate <= curr.startDate).toBe(true);
      }
    }
  );

  it('computes exact calendar day deltas', () => {
    expect(daysBetweenIsoDates('2026-10-01', '2026-10-12')).toBe(11);
    expect(daysBetweenIsoDates('2026-10-12', '2026-10-12')).toBe(0);
  });
});
