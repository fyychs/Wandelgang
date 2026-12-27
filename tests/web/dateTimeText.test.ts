/** What a person types into the date and time fields, read into the stored forms (AMSY 5a). */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { formatDate, parseDate, parseTime, stepTime } from '../../packages/web/src/features/timeline/dateTimeText.ts';

const two = (value: number): string => String(value).padStart(2, '0');

describe('parseTime', () => {
  it('reads "10:15", "1015", "9:05", "915" and "9" as 24-hour HH:MM', () => {
    expect(parseTime('10:15')).toBe('10:15');
    expect(parseTime('1015')).toBe('10:15');
    expect(parseTime('9:05')).toBe('09:05');
    expect(parseTime('915')).toBe('09:15');
    expect(parseTime('9')).toBe('09:00');
    expect(parseTime(' 23:59 ')).toBe('23:59');
    expect(parseTime('0')).toBe('00:00');
  });

  it('reads an empty field as no time', () => {
    expect(parseTime('')).toBe('');
    expect(parseTime('  ')).toBe('');
  });

  it('refuses what is no time of day', () => {
    for (const text of ['24:00', '10:60', '9:5', '10:', ':15', '10.15', '123456', 'noon', '-1', '10:15 pm']) {
      expect(parseTime(text), text).toBeNull();
    }
  });

  it('reads every minute of the day back, with or without the colon (property)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 23 }), fc.integer({ min: 0, max: 59 }), (hour, minute) => {
        const time = `${two(hour)}:${two(minute)}`;
        expect(parseTime(time)).toBe(time);
        expect(parseTime(`${two(hour)}${two(minute)}`)).toBe(time);
        expect(parseTime(`${hour}:${two(minute)}`)).toBe(time);
      })
    );
  });
});

describe('stepTime', () => {
  it('moves by the given minutes and goes round midnight', () => {
    expect(stepTime('10:15', 5)).toBe('10:20');
    expect(stepTime('10:17', -5)).toBe('10:12');
    expect(stepTime('23:58', 5)).toBe('00:03');
    expect(stepTime('00:00', -5)).toBe('23:55');
    expect(stepTime('9', 5)).toBe('09:05');
  });

  it('starts an empty field at 00:00 and leaves unreadable text alone', () => {
    expect(stepTime('', 5)).toBe('00:05');
    expect(stepTime('soon', 5)).toBeNull();
  });
});

describe('parseDate and formatDate', () => {
  it('reads day, month, year in German and month, day, year in English', () => {
    expect(parseDate('23.12.2026', 'de')).toBe('2026-12-23');
    expect(parseDate('3.4.2027', 'de')).toBe('2027-04-03');
    expect(parseDate('12/23/2026', 'en')).toBe('2026-12-23');
    expect(parseDate('4/3/2027', 'en')).toBe('2027-04-03');
    expect(parseDate('4/3/2027', 'pseudo')).toBe('2027-04-03');
  });

  it('reads eight digits without separators, as a number pad types them', () => {
    expect(parseDate('23122026', 'de')).toBe('2026-12-23');
    expect(parseDate('12232026', 'en')).toBe('2026-12-23');
  });

  it('reads an empty field as no date', () => {
    expect(parseDate('', 'en')).toBe('');
  });

  it('refuses days that do not exist, other forms, and short years', () => {
    for (const text of ['31.02.2027', '29.02.2027', '00.01.2027', '01.13.2027', '1.2.27', '2027-02-01', '01/02/2027', '1122027']) {
      expect(parseDate(text, 'de'), text).toBeNull();
    }
    expect(parseDate('23/12/2026', 'en')).toBeNull();
    expect(parseDate('12.23.2026', 'en')).toBeNull();
    expect(parseDate('29.02.2028', 'de')).toBe('2028-02-29');
  });

  it('writes the stored date as the field shows it', () => {
    expect(formatDate('2026-12-03', 'de')).toBe('03.12.2026');
    expect(formatDate('2026-12-03', 'en')).toBe('12/03/2026');
    expect(formatDate('', 'en')).toBe('');
  });

  it('reads back every date it writes, in both languages (property)', () => {
    fc.assert(
      fc.property(
        fc.date({ min: new Date('1900-01-01T00:00:00Z'), max: new Date('2199-12-31T00:00:00Z'), noInvalidDate: true }),
        fc.constantFrom('de', 'en'),
        (date, locale) => {
          const iso = date.toISOString().slice(0, 10);
          expect(parseDate(formatDate(iso, locale), locale)).toBe(iso);
        }
      )
    );
  });
});
