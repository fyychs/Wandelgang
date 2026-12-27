import { describe, expect, it } from 'vitest';
import { test, fc } from '@fast-check/vitest';
import { evaluateOpeningStatus, parseGermanOpeningHours, timeToMinutes, type OpeningHourSlot } from '@wandelgang/shared';
import { doublingCost, HOSTILE_PAGE_CHARS, millisecondsFor } from '../setup/linearTime.ts';

describe('timeToMinutes', () => {
  it('converts standard HH:MM times including midnight 24:00', () => {
    expect(timeToMinutes('00:00')).toBe(0);
    expect(timeToMinutes('08:30')).toBe(510);
    expect(timeToMinutes('24:00')).toBe(1440);
    expect(timeToMinutes('invalid')).toBe(0);
  });

  test.prop([fc.integer({ min: 0, max: 23 }), fc.integer({ min: 0, max: 59 })])(
    'is monotonic and bounded within [0, 1439] for valid clock times',
    (hours, minutes) => {
      const hhmm = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
      const total = timeToMinutes(hhmm);
      expect(total).toBe(hours * 60 + minutes);
      expect(total).toBeGreaterThanOrEqual(0);
      expect(total).toBeLessThan(1440);
    }
  );
});

describe('evaluateOpeningStatus', () => {
  const weekdaySlots: OpeningHourSlot[] = [
    { day: 'mon', start: '11:00', end: '14:30' },
    { day: 'tue', start: '11:00', end: '14:30' },
  ];

  it('reports open during active hours in Europe/Berlin', () => {
    // 2026-11-30 is Monday; 11:30 UTC is 12:30 CET in Munich
    const status = evaluateOpeningStatus(weekdaySlots, new Date('2026-11-30T11:30:00Z'));
    expect(status.state).toBe('open');
    expect(status.closesAt).toBe('14:30');
    expect(status.opensAt).toBeNull();
  });

  it('reports closing_soon within 30 minutes of closing', () => {
    // 13:10 UTC = 14:10 CET (20 min before 14:30)
    const status = evaluateOpeningStatus(weekdaySlots, new Date('2026-11-30T13:10:00Z'));
    expect(status.state).toBe('closing_soon');
    expect(status.closesAt).toBe('14:30');
  });

  it('reports closed with upcoming opensAt earlier on the same day', () => {
    // 08:00 UTC = 09:00 CET (before 11:00)
    const status = evaluateOpeningStatus(weekdaySlots, new Date('2026-11-30T08:00:00Z'));
    expect(status.state).toBe('closed');
    expect(status.opensAt).toBe('11:00');
  });

  it('reports closed without opensAt on a closed day or after closing', () => {
    // 2026-11-29 is Sunday
    const sunday = evaluateOpeningStatus(weekdaySlots, new Date('2026-11-29T12:00:00Z'));
    expect(sunday.state).toBe('closed');
    expect(sunday.opensAt).toBeNull();
    expect(sunday.todaySlot).toBeNull();

    // 15:00 UTC = 16:00 CET Monday (after 14:30)
    const evening = evaluateOpeningStatus(weekdaySlots, new Date('2026-11-30T15:00:00Z'));
    expect(evening.state).toBe('closed');
    expect(evening.opensAt).toBeNull();
  });
});

describe('parseGermanOpeningHours', () => {
  it('parses weekday ranges, weekend ranges, and half-hour times', () => {
    const slots = parseGermanOpeningHours('Montag – Freitag 6:30 – 22 Uhr Samstag 8 – 22 Uhr Sonntag 8 – 20 Uhr');
    expect(slots).toHaveLength(7);
    expect(slots[0]).toEqual({ day: 'mon', start: '06:30', end: '22:00' });
    expect(slots[5]).toEqual({ day: 'sat', start: '08:00', end: '22:00' });
    expect(slots[6]).toEqual({ day: 'sun', start: '08:00', end: '20:00' });
  });

  it('keeps Testothek/Ausleihe service windows out of the main schedule', () => {
    const slots = parseGermanOpeningHours(
      'Montag – Freitag 8 – 22 Uhr Samstag 10 – 20 Uhr Ausleihe von Tests: Montag – Freitag 10 – 12 Uhr'
    );
    expect(slots).toEqual([
      { day: 'mon', start: '08:00', end: '22:00' },
      { day: 'tue', start: '08:00', end: '22:00' },
      { day: 'wed', start: '08:00', end: '22:00' },
      { day: 'thu', start: '08:00', end: '22:00' },
      { day: 'fri', start: '08:00', end: '22:00' },
      { day: 'sat', start: '10:00', end: '20:00' },
    ]);
    // 13:30 Munich time on a Monday: the library is open, the test-lending window is not.
    expect(evaluateOpeningStatus(slots, new Date('2026-11-30T12:30:00Z')).state).toBe('open');
  });

  it('parses comma-separated days and ignores secondary lecture-free overrides', () => {
    const raw =
      'Vorlesungszeit: Montag, Dienstag, Donnerstag 9 – 18 Uhr; Mittwoch 9 – 16 Uhr Vorlesungsfreie Zeit: Montag – Donnerstag 9 – 13 Uhr';
    const slots = parseGermanOpeningHours(raw);
    expect(slots).toEqual([
      { day: 'mon', start: '09:00', end: '18:00' },
      { day: 'tue', start: '09:00', end: '18:00' },
      { day: 'wed', start: '09:00', end: '16:00' },
      { day: 'thu', start: '09:00', end: '18:00' },
    ]);
  });

  it('gives no hours to a day list that has no times of its own', () => {
    expect(parseGermanOpeningHours('Montag, Dienstag geschlossen; Mittwoch 9 – 16 Uhr')).toEqual([
      { day: 'wed', start: '09:00', end: '16:00' },
    ]);
  });

  it.each([
    ['repeating "Ausleihe von "', 'x ', 'Ausleihe von '],
    ['repeating "Montag, "', '', 'Montag, '],
  ])('takes linear time on a feed text %s', (_behaviour, head, unit) => {
    const make = (count: number) => `${head}${unit.repeat(count)}`;
    expect(doublingCost(make, parseGermanOpeningHours, 1000)).toBeLessThan(3);
    // Reached only when the growth is linear, so a slow pattern fails above instead of running for minutes here
    const page = make(Math.ceil(HOSTILE_PAGE_CHARS / unit.length));
    expect(millisecondsFor(() => parseGermanOpeningHours(page))).toBeLessThan(1000);
  });

  test.prop([fc.string()])('never throws on arbitrary strings and always emits valid slots', (input) => {
    const slots = parseGermanOpeningHours(input);
    expect(slots.length).toBeLessThanOrEqual(7);
    for (const slot of slots) {
      expect(slot.start).toMatch(/^\d{2}:\d{2}$/);
      expect(slot.end).toMatch(/^\d{2}:\d{2}$/);
    }
  });
});
