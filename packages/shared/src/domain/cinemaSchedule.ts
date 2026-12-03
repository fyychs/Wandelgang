/**
 * Campus-cinema time filtering in Munich local time. Screening dates are published as local wall-clock
 * strings (`YYYY-MM-DDTHH:MM:SS`), so they are compared with Berlin's current wall clock rather than UTC.
 */
import type { CinemaScreening } from '../schemas/campus.ts';

function berlinWallClock(now: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const value = (type: Intl.DateTimeFormatPartTypes): string => parts.find((part) => part.type === type)?.value ?? '00';
  return `${value('year')}-${value('month')}-${value('day')}T${value('hour')}:${value('minute')}`;
}

/** Returns true when the screening has not started yet in Munich time. */
export function isUpcomingScreening(screening: Pick<CinemaScreening, 'date'>, now: Date = new Date()): boolean {
  const date = screening.date.trim();
  if (!/^\d{4}-\d{2}-\d{2}/.test(date)) return true;
  const slot = date.length >= 16 ? date.slice(0, 16) : `${date.slice(0, 10)}T23:59`;
  return slot >= berlinWallClock(now);
}
