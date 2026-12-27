import { describe, expect, it } from 'vitest';
import { test, fc } from '@fast-check/vitest';
import { escapeIcsText, generateIcsCalendar, StudyEventSchema, type StudyEvent } from '@wandelgang/shared';

/** Frozen clock so DTSTAMP and the folded payload are byte-for-byte deterministic. */
const FIXED_NOW = new Date('2026-11-30T09:05:06.123Z');

function makeEvent(input: Record<string, unknown>): StudyEvent {
  return StudyEventSchema.parse(input);
}

/** RFC 5545 continuation joining: a fold marker is CRLF followed by one space. */
function unfold(ics: string): string {
  return ics.replace(/\r\n /g, '');
}

describe('generateIcsCalendar', () => {
  it('folds by octets and never splits a character', () => {
    const title = `${'x'.repeat(60)}🎓 Übung ${'ä'.repeat(40)} 学期`;
    const ics = generateIcsCalendar('Kalender', [makeEvent({ id: 'evt-1', title, date: '2026-12-01' })], FIXED_NOW);
    const encoder = new TextEncoder();

    expect(ics.split('\r\n').every((line) => encoder.encode(line).length <= 75)).toBe(true);
    expect(ics).not.toContain('\uFFFD');
    expect(unfold(ics)).toContain(`SUMMARY:${title}`);
    for (const line of ics.split('\r\n')) expect(line).toBe(new TextDecoder().decode(encoder.encode(line)));
  });

  it('writes CRLF-only lines, folds to at most 75 chars, and omits VTIMEZONE', () => {
    const longTitle = 'Sehr langer Veranstaltungstitel der über die Faltungsgrenze von RFC 5545 hinausläuft und gefaltet werden muss';
    const ics = generateIcsCalendar('Mein Kalender', [makeEvent({ id: 'evt-1', title: longTitle, date: '2026-12-01' })], FIXED_NOW);

    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics).toContain('VERSION:2.0');
    expect(ics).toContain('PRODID:-//Wandelgang//Calendar Export//EN');
    expect(ics).toContain('X-WR-CALNAME:Mein Kalender');
    expect(ics).toContain('X-WR-TIMEZONE:Europe/Berlin');

    // CRLF everywhere: no bare LF without CR, no lone CR.
    expect(ics).not.toMatch(/(?<!\r)\n/);
    expect(ics).not.toMatch(/\r(?!\n)/);

    // Folding keeps every physical line within the RFC 5545 limit.
    expect(ics.split('\r\n').every((line) => line.length <= 75)).toBe(true);
    expect(ics).toContain('\r\n ');

    // Documented limitation: TZIDs are referenced but no VTIMEZONE block is embedded.
    expect(ics).not.toContain('VTIMEZONE');
  });

  it('writes timed VEVENTs with Berlin TZIDs, UID, DTSTAMP, location, and escaped descriptions', () => {
    const event = makeEvent({
      id: 'evt/timed',
      title: 'Lineare Algebra I',
      date: '2026-12-01',
      startTime: '10:15',
      endTime: '11:45',
      location: 'Geschwister-Scholl-Platz 1, Raum M 118',
      notes: 'Übung; bitte Stifte,\nund Papier mitbringen',
    });
    const ics = generateIcsCalendar('Tests', [event], FIXED_NOW);

    expect(ics).toContain('BEGIN:VEVENT');
    expect(ics).toContain('UID:evt_timed@wandelgang.local');
    expect(ics).toContain('DTSTAMP:20261130T090506Z');
    expect(ics).toContain('SUMMARY:Lineare Algebra I');
    expect(ics).toContain('DTSTART;TZID=Europe/Berlin:20261201T101500');
    expect(ics).toContain('DTEND;TZID=Europe/Berlin:20261201T114500');
    expect(ics).toContain('LOCATION:Geschwister-Scholl-Platz 1\\, Raum M 118');
    expect(ics).toContain('DESCRIPTION:Übung\\; bitte Stifte\\,\\nund Papier mitbringen');
    expect(ics).toContain('END:VEVENT');
  });

  it('defaults a missing endTime to the start time', () => {
    const ics = generateIcsCalendar('T', [makeEvent({ id: 'e', title: 'Frühsport', date: '2026-12-01', startTime: '08:00' })], FIXED_NOW);
    expect(ics).toContain('DTSTART;TZID=Europe/Berlin:20261201T080000');
    expect(ics).toContain('DTEND;TZID=Europe/Berlin:20261201T080000');
  });

  it('writes all-day VEVENTs as VALUE=DATE with an exclusive next-day end', () => {
    const single = generateIcsCalendar(
      'T',
      [makeEvent({ id: 'e1', title: 'Semesterferien', date: '2026-12-01', allDay: true })],
      FIXED_NOW
    );
    expect(single).toContain('DTSTART;VALUE=DATE:20261201');
    expect(single).toContain('DTEND;VALUE=DATE:20261202');

    const multiDay = generateIcsCalendar(
      'T',
      [makeEvent({ id: 'e2', title: 'Exkursion', date: '2026-12-01', endDate: '2026-12-03', allDay: true })],
      FIXED_NOW
    );
    expect(multiDay).toContain('DTSTART;VALUE=DATE:20261201');
    expect(multiDay).toContain('DTEND;VALUE=DATE:20261204');

    // allDay: false but no startTime also renders as an all-day event.
    const noTime = generateIcsCalendar('T', [makeEvent({ id: 'e3', title: 'Abgabefrist', date: '2026-12-01' })], FIXED_NOW);
    expect(noTime).toContain('DTSTART;VALUE=DATE:20261201');
    expect(noTime).toContain('DTEND;VALUE=DATE:20261202');
  });

  it('writes weekly RRULEs mapped to ICS weekday codes', () => {
    const ics = generateIcsCalendar(
      'T',
      [makeEvent({ id: 'e1', title: 'Proseminar', date: '2026-12-01', startTime: '14:00', endTime: '15:30', weeklyDay: 'wed' })],
      FIXED_NOW
    );
    expect(ics).toContain('RRULE:FREQ=WEEKLY;BYDAY=WE');
    expect(ics).toContain('DTSTART;TZID=Europe/Berlin:20261201T140000');

    const monday = generateIcsCalendar('T', [makeEvent({ id: 'e2', title: 'Tutorium', date: '2026-12-01', weeklyDay: 'mon' })], FIXED_NOW);
    expect(monday).toContain('RRULE:FREQ=WEEKLY;BYDAY=MO');
    expect(monday).not.toContain('BYDAY=WE');
  });
});

describe('escapeIcsText', () => {
  it('escapes semicolons, commas, backslashes, and line breaks', () => {
    expect(escapeIcsText('a;b,c\nd')).toBe('a\\;b\\,c\\nd');
    expect(escapeIcsText('back\\slash')).toBe('back\\\\slash');
    expect(escapeIcsText('crlf\r\nline')).toBe('crlf\\nline');
    expect(escapeIcsText('lone\rcarriage')).toBe('lone\\ncarriage');
    expect(escapeIcsText('plain text')).toBe('plain text');
  });
});

describe('StudyEventSchema', () => {
  const BASE = { id: 'e', title: 'Klausur', date: '2026-12-01' };

  it('rejects malformed dates and times', () => {
    expect(StudyEventSchema.safeParse(BASE).success).toBe(true);
    expect(StudyEventSchema.safeParse({ ...BASE, date: '2026-1-4' }).success).toBe(false);
    expect(StudyEventSchema.safeParse({ ...BASE, date: '01.12.2026' }).success).toBe(false);
    expect(StudyEventSchema.safeParse({ ...BASE, startTime: '9:00' }).success).toBe(false);
    expect(StudyEventSchema.safeParse({ ...BASE, startTime: '25:00' }).success).toBe(false);
    expect(StudyEventSchema.safeParse({ ...BASE, endTime: '2026-12-02' }).success).toBe(false);
    expect(StudyEventSchema.safeParse({ ...BASE, weeklyDay: 'funday' }).success).toBe(false);
  });
});

describe('ICS folding round-trip (property)', () => {
  test.prop([fc.string({ minLength: 0, maxLength: 150 }).map((s) => `X${s.replace(/[\r\n]/g, 'x')}X`)])(
    'folding and joining continuations round-trips the escaped SUMMARY line',
    (title) => {
      const event = makeEvent({ id: 'prop', title, date: '2026-12-01' });
      const ics = generateIcsCalendar('Property', [event], FIXED_NOW);

      expect(unfold(ics)).toContain(`SUMMARY:${escapeIcsText(title)}`);
      expect(ics.split('\r\n').every((line) => line.length <= 75)).toBe(true);
    }
  );
});
