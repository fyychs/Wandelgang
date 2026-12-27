/**
 * Pure semester calendar calculations: current semester detection, elapsed progress percentage,
 * lecture-period check with the lecture-free days inside it, and upcoming academic milestones.
 */
import type { Semester, TimelineEvent } from '../schemas/timeline.ts';

export interface SemesterOverview {
  activeSemester: Semester | null;
  progressPercent: number;
  /** Lectures run today: inside the lecture period and not on its lecture-free days. */
  isLecturePeriod: boolean;
  /**
   * The lecture-free days inside the lecture period that cover today (a `winter_break` event of the active semester; LMU's
   * "Vorlesungsfreie Tage", 24 December to 6 January), or null.
   */
  lectureFreeDays: TimelineEvent | null;
  daysRemainingInSemester: number;
  upcomingEvents: TimelineEvent[];
}

/** Returns YYYY-MM-DD in Munich local time (Europe/Berlin). */
export function isoDateInBerlin(now: Date): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(now);
}

/** Computes whole calendar days between two YYYY-MM-DD strings (end - start). */
export function daysBetweenIsoDates(startIso: string, endIso: string): number {
  const [sy, sm, sd] = startIso.split('-').map(Number);
  const [ey, em, ed] = endIso.split('-').map(Number);
  const startUtc = Date.UTC(sy ?? 0, (sm ?? 1) - 1, sd ?? 1);
  const endUtc = Date.UTC(ey ?? 0, (em ?? 1) - 1, ed ?? 1);
  return Math.round((endUtc - startUtc) / 86_400_000);
}

/** Computes active semester status and upcoming milestones for a given YYYY-MM-DD date. */
export function computeSemesterOverview(
  semesters: readonly Semester[],
  events: readonly TimelineEvent[],
  todayIso: string
): SemesterOverview {
  const activeSemester = semesters.find((s) => todayIso >= s.startDate && todayIso <= s.endDate) ?? null;

  let progressPercent = 0;
  let isLecturePeriod = false;
  let lectureFreeDays: TimelineEvent | null = null;
  let daysRemainingInSemester = 0;

  if (activeSemester) {
    const totalDays = Math.max(1, daysBetweenIsoDates(activeSemester.startDate, activeSemester.endDate));
    const elapsedDays = Math.max(0, Math.min(totalDays, daysBetweenIsoDates(activeSemester.startDate, todayIso)));
    progressPercent = Math.round((elapsedDays / totalDays) * 100);
    lectureFreeDays =
      events.find(
        (event) =>
          event.kind === 'winter_break' &&
          event.semesterId === activeSemester.id &&
          todayIso >= event.startDate &&
          todayIso <= event.endDate
      ) ?? null;
    isLecturePeriod = todayIso >= activeSemester.lectureStartDate && todayIso <= activeSemester.lectureEndDate && !lectureFreeDays;
    daysRemainingInSemester = Math.max(0, daysBetweenIsoDates(todayIso, activeSemester.endDate));
  }

  const upcomingEvents = events.filter((event) => event.endDate >= todayIso).sort((a, b) => a.startDate.localeCompare(b.startDate));

  return {
    activeSemester,
    progressPercent,
    isLecturePeriod,
    lectureFreeDays,
    daysRemainingInSemester,
    upcomingEvents,
  };
}
