/**
 * Pure RFC 5545 iCalendar (.ics) generator for LMU semester milestones and personal study schedules.
 * Zero external dependencies; outputs CRLF-terminated folded lines compatible with Apple, Google, and Thunderbird.
 */
import { z } from 'zod';
import { IsoDateSchema, TimeStringSchema, WeekdaySchema, type Weekday } from '../schemas/common.ts';

export const StudyEventKindSchema = z.enum(['lecture', 'tutorial', 'exam', 'deadline', 'other']);
export type StudyEventKind = z.infer<typeof StudyEventKindSchema>;

export const StudyEventSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(1).max(160),
  kind: StudyEventKindSchema.default('lecture'),
  /** ISO date YYYY-MM-DD of the event (or first occurrence for weekly lectures). */
  date: IsoDateSchema,
  /** Optional end date for multi-day all-day events (inclusive YYYY-MM-DD). */
  endDate: IsoDateSchema.nullable().default(null),
  allDay: z.boolean().default(false),
  startTime: TimeStringSchema.nullable().default(null),
  endTime: TimeStringSchema.nullable().default(null),
  /** Optional weekly recurrence day for semester courses. */
  weeklyDay: WeekdaySchema.nullable().default(null),
  /** Optional room code or location (links directly to Roomfinder when set). */
  location: z.string().trim().max(120).nullable().default(null),
  notes: z.string().trim().max(400).nullable().default(null),
});
export type StudyEvent = z.infer<typeof StudyEventSchema>;

const ICS_WEEKDAY: Readonly<Record<Weekday, string>> = {
  mon: 'MO',
  tue: 'TU',
  wed: 'WE',
  thu: 'TH',
  fri: 'FR',
  sat: 'SA',
  sun: 'SU',
};

/** Escapes special RFC 5545 text characters; every line-break form (CR, LF, CRLF) becomes a literal `\n`. */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

/** The UTF-8 length of one code point (this package has no DOM, so no TextEncoder). */
function utf8Octets(character: string): number {
  const code = character.codePointAt(0) ?? 0;
  if (code < 0x80) return 1;
  if (code < 0x800) return 2;
  return code < 0x10000 ? 3 : 4;
}

/**
 * Folds a line into pieces of at most 74 octets (73 plus the leading space after the first), as RFC 5545 counts them,
 * and only between characters. Folding by UTF-16 units let a line with umlauts run past 75 octets and cut an emoji
 * into two halves that calendars showed as replacement characters. ASCII lines fold exactly as before.
 */
function foldIcsLine(line: string): string {
  if ([...line].reduce((total, character) => total + utf8Octets(character), 0) <= 74) return line;
  const parts: string[] = [];
  let current = '';
  let size = 0;
  for (const character of line) {
    const octets = utf8Octets(character);
    const limit = parts.length === 0 ? 74 : 73;
    if (size + octets > limit) {
      parts.push(current);
      current = '';
      size = 0;
    }
    current += character;
    size += octets;
  }
  parts.push(current);
  return parts.map((part, index) => (index === 0 ? part : ` ${part}`)).join('\r\n');
}

function compactIsoDate(isoDate: string): string {
  return isoDate.replace(/-/g, '');
}

function addOneDayIso(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, (d ?? 1) + 1));
  return dt.toISOString().slice(0, 10);
}

function formatLocalDateTime(isoDate: string, timeHm: string): string {
  const [hh = '09', mm = '00'] = timeHm.split(':');
  return `${compactIsoDate(isoDate)}T${hh}${mm}00`;
}

function formatUtcStamp(now: Date): string {
  return now
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
}

/** Generates a complete RFC 5545 .ics calendar payload for the supplied events. */
export function generateIcsCalendar(calendarName: string, events: readonly StudyEvent[], now: Date = new Date()): string {
  const stamp = formatUtcStamp(now);
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Wandelgang//Calendar Export//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
    'X-WR-TIMEZONE:Europe/Berlin',
  ];

  for (const event of events) {
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${event.id.replace(/[^a-zA-Z0-9._-]/g, '_')}@wandelgang.local`);
    lines.push(`DTSTAMP:${stamp}`);
    lines.push(`SUMMARY:${escapeIcsText(event.title)}`);

    if (event.allDay || !event.startTime) {
      const startCompact = compactIsoDate(event.date);
      const endExclusive = compactIsoDate(addOneDayIso(event.endDate ?? event.date));
      lines.push(`DTSTART;VALUE=DATE:${startCompact}`);
      lines.push(`DTEND;VALUE=DATE:${endExclusive}`);
    } else {
      const endTime = event.endTime ?? event.startTime;
      lines.push(`DTSTART;TZID=Europe/Berlin:${formatLocalDateTime(event.date, event.startTime)}`);
      lines.push(`DTEND;TZID=Europe/Berlin:${formatLocalDateTime(event.date, endTime)}`);
    }

    if (event.weeklyDay) {
      lines.push(`RRULE:FREQ=WEEKLY;BYDAY=${ICS_WEEKDAY[event.weeklyDay]}`);
    }
    if (event.location) {
      lines.push(`LOCATION:${escapeIcsText(event.location)}`);
    }
    if (event.notes) {
      lines.push(`DESCRIPTION:${escapeIcsText(event.notes)}`);
    }
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}
