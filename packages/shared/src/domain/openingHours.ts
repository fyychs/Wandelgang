/**
 * Pure opening-hours status computation in Munich local time (Europe/Berlin) and deterministic parsing of
 * German opening-hours ranges as published by the LMU University Library.
 */
import type { OpeningHourSlot, Weekday } from '../schemas/common.ts';

export interface OpeningStatus {
  state: 'open' | 'closing_soon' | 'closed';
  todaySlot: OpeningHourSlot | null;
  closesAt: string | null;
  opensAt: string | null;
}

const WEEKDAY_ORDER: readonly Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

const SHORT_EN_TO_WEEKDAY: Readonly<Record<string, Weekday>> = {
  Mon: 'mon',
  Tue: 'tue',
  Wed: 'wed',
  Thu: 'thu',
  Fri: 'fri',
  Sat: 'sat',
  Sun: 'sun',
};

const GERMAN_DAY_TO_INDEX: Readonly<Record<string, number>> = {
  montag: 0,
  mo: 0,
  dienstag: 1,
  di: 1,
  mittwoch: 2,
  mi: 2,
  donnerstag: 3,
  do: 3,
  freitag: 4,
  fr: 4,
  samstag: 5,
  sa: 5,
  sonntag: 6,
  so: 6,
};

const CLOSING_SOON_MINUTES = 30;

/** Converts an HH:MM string (including 24:00) into minutes since midnight. */
export function timeToMinutes(hhmm: string): number {
  const [hoursStr, minutesStr] = hhmm.split(':');
  const hours = Number(hoursStr);
  const minutes = Number(minutesStr);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) {
    return 0;
  }
  return hours * 60 + minutes;
}

/** Extracts Munich (Europe/Berlin) weekday and minutes since midnight for a given instant. */
export function berlinClockParts(now: Date): { weekday: Weekday; minutes: number } {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Berlin',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const weekdayPart = parts.find((p) => p.type === 'weekday')?.value ?? 'Mon';
  const hourPart = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const minutePart = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  const normalizedHour = hourPart === 24 ? 0 : hourPart;
  const weekday = SHORT_EN_TO_WEEKDAY[weekdayPart] ?? 'mon';
  return { weekday, minutes: normalizedHour * 60 + minutePart };
}

/** Evaluates whether a location is currently open, closing within 30 minutes, or closed in Munich time. */
export function evaluateOpeningStatus(slots: readonly OpeningHourSlot[], now: Date): OpeningStatus {
  const { weekday, minutes } = berlinClockParts(now);
  const todaySlots = slots.filter((slot) => slot.day === weekday);
  const activeSlot = todaySlots.find((slot) => {
    const start = timeToMinutes(slot.start);
    const end = timeToMinutes(slot.end);
    return minutes >= start && minutes < end;
  });

  if (activeSlot) {
    const remaining = timeToMinutes(activeSlot.end) - minutes;
    return {
      state: remaining <= CLOSING_SOON_MINUTES ? 'closing_soon' : 'open',
      todaySlot: activeSlot,
      closesAt: activeSlot.end,
      opensAt: null,
    };
  }

  const upcomingToday = todaySlots
    .filter((slot) => timeToMinutes(slot.start) > minutes)
    .sort((a, b) => timeToMinutes(a.start) - timeToMinutes(b.start))[0];

  if (upcomingToday) {
    return { state: 'closed', todaySlot: upcomingToday, closesAt: null, opensAt: upcomingToday.start };
  }

  return { state: 'closed', todaySlot: todaySlots[0] ?? null, closesAt: null, opensAt: null };
}

function padTime(hours: string, minutes: string | undefined): string {
  const h = hours.padStart(2, '0');
  const m = (minutes ?? '00').padStart(2, '0');
  return `${h}:${m}`;
}

function expandDaySpec(spec: string): Weekday[] {
  const rangeMatch = /^([a-zäöü]+)\s*[–-]\s*([a-zäöü]+)$/i.exec(spec.trim());
  if (rangeMatch?.[1] && rangeMatch[2]) {
    const startIdx = GERMAN_DAY_TO_INDEX[rangeMatch[1].toLowerCase()];
    const endIdx = GERMAN_DAY_TO_INDEX[rangeMatch[2].toLowerCase()];
    if (startIdx !== undefined && endIdx !== undefined && startIdx <= endIdx) {
      return WEEKDAY_ORDER.slice(startIdx, endIdx + 1);
    }
  }

  const days: Weekday[] = [];
  for (const token of spec.split(/[,&]/)) {
    const idx = GERMAN_DAY_TO_INDEX[token.trim().toLowerCase()];
    if (idx !== undefined) {
      const weekday = WEEKDAY_ORDER[idx];
      if (weekday) days.push(weekday);
    }
  }
  return days;
}

/** Service windows such as “Ausleihe von Tests:” are separate from the library's main opening hours. */
const SERVICE_HOURS_LABEL_RE = /\b(?:Ausleihe(?:\s+von\s+[^:]+)?|Testothek|Beratung|Sprechstunde|Servicezeiten?|Gruppenräume?)\s*:/i;

const DAY_NAME = '(?:Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag|Sonntag)';
/** A day, or a list or range of days, as far as it goes. */
const DAY_LIST_RE = new RegExp(`${DAY_NAME}(?:\\s*(?:[–-]|,)\\s*${DAY_NAME})*`, 'gi');
/**
 * The times behind such a list, tried only where a list ends (sticky). One pattern for list and times would read the rest
 * of a list without times again from every day in it, which costs quadratic time.
 */
const DAY_HOURS_RE = /\s+(\d{1,2})(?::(\d{2}))?\s*[–-]\s*(\d{1,2})(?::(\d{2}))?\s*Uhr/iy;

/**
 * Parses German opening-hours phrases (for example "Montag – Freitag 8 – 22 Uhr Samstag 10 – 20 Uhr")
 * into structured weekday slots. Ignores secondary lecture-free blocks and service windows when a
 * primary schedule is present.
 */
export function parseGermanOpeningHours(rawText: string): OpeningHourSlot[] {
  const lectureFreeIdx = rawText.toLowerCase().indexOf('vorlesungsfreie zeit');
  // A label ends with ":", so none lies behind the last one. Without the cut, every "Ausleihe von" of a text without a colon
  // looks for one to the end, which costs quadratic time.
  const serviceIdx = rawText.slice(0, rawText.lastIndexOf(':') + 1).search(SERVICE_HOURS_LABEL_RE);
  const cutAt = [lectureFreeIdx, serviceIdx].filter((index) => index > 0).sort((a, b) => a - b)[0] ?? rawText.length;
  const primaryText = rawText.slice(0, cutAt);
  const cleaned = primaryText.replace(/vorlesungszeit\s*:/gi, ' ');
  const byDay = new Map<Weekday, OpeningHourSlot>();
  for (const days of cleaned.matchAll(DAY_LIST_RE)) {
    DAY_HOURS_RE.lastIndex = days.index + days[0].length;
    const [, startHour, startMinute, endHour, endMinute] = DAY_HOURS_RE.exec(cleaned) ?? [];
    if (!startHour || !endHour) continue;
    const start = padTime(startHour, startMinute);
    const end = padTime(endHour, endMinute);
    for (const day of expandDaySpec(days[0])) {
      byDay.set(day, { day, start, end });
    }
  }

  return WEEKDAY_ORDER.flatMap((day) => {
    const slot = byDay.get(day);
    return slot ? [slot] : [];
  });
}
