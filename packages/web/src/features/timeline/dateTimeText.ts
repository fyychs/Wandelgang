/**
 * The pure parts of the typed date and time fields (AMSY 5a: the browser's own pickers are never used): what a person
 * types, read into the stored forms "HH:MM" and "yyyy-mm-dd", and the date written back. Reading returns '' for an
 * empty field and null for text that is neither a time nor a date.
 */

const pad = (value: number | string): string => String(value).padStart(2, '0');

/** German writes day, month, year; English month, day, year (as the native field did). */
const isGerman = (locale: string): boolean => locale.startsWith('de');

/** "10:15", "1015", "9:05" and "9" as "HH:MM" on a 24-hour clock. */
export function parseTime(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return '';
  const match = /^(\d{1,2})(?::?(\d{2}))?$/.exec(trimmed);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2] ?? 0);
  return hours > 23 || minutes > 59 ? null : `${pad(hours)}:${pad(minutes)}`;
}

/** The time `minutes` later (or earlier), going round midnight; an empty field steps from 00:00, unreadable text does not. */
export function stepTime(text: string, minutes: number): string | null {
  const time = parseTime(text);
  if (time === null) return null;
  const [hour = 0, minute = 0] = time ? time.split(':').map(Number) : [];
  const total = (hour * 60 + minute + minutes + 1440) % 1440;
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

/**
 * "23.12.2026" (German) or "12/23/2026" (English), or the eight digits without separators (a phone's number pad has
 * none), as "2026-12-23". A day that does not exist is not a date.
 */
export function parseDate(text: string, locale: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return '';
  const separated = isGerman(locale) ? /^(\d{1,2})\.(\d{1,2})\.([1-9]\d{3})$/ : /^(\d{1,2})\/(\d{1,2})\/([1-9]\d{3})$/;
  const match = separated.exec(trimmed) ?? /^(\d{2})(\d{2})([1-9]\d{3})$/.exec(trimmed);
  if (!match) return null;
  const [, first = '', second = '', year = ''] = match;
  const [day, month] = isGerman(locale) ? [first, second] : [second, first];
  const iso = `${year}-${pad(month)}-${pad(day)}`;
  // The calendar rolls 31.02. over into March, so the date must read back as typed
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null;
}

/** "2026-12-23" as the field shows it: "23.12.2026" or "12/23/2026" (S18). */
export function formatDate(iso: string, locale: string): string {
  if (!iso) return '';
  return new Intl.DateTimeFormat(isGerman(locale) ? 'de-DE' : 'en-US', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${iso}T00:00:00Z`));
}
