/**
 * LMU academic dates & personal study tools screen:
 * 1. Semester dates (active semester progress, term dates, upcoming milestones, .ics export)
 * 2. My schedule (device-local lectures/exams + Roomfinder jump + .ics export)
 * 3. Grades & ECTS (device-local German weighted GPA calculator + JSON backup)
 */
import { useMemo, useState } from 'react';
import { plural, t } from '@lingui/core/macro';
import { Award, CalendarDays, CalendarPlus, Download } from 'lucide-react';
import { computeSemesterOverview, generateIcsCalendar, isoDateInBerlin, type StudyEvent, type TimelineEventKind } from '@wandelgang/shared';
import { Button, Segmented, type SegmentedOption } from '../../components/ui/Controls.tsx';
import { ICON_SIZE } from '../../components/ui/iconSizes.ts';
import {
  EmptyState,
  InlineError,
  LoadingSkeleton,
  ScreenToolbar,
  SectionHeading,
  StatusBadge,
  type StatusTone,
} from '../../components/ui/Primitives.tsx';
import { ScrollFadeList } from '../../components/ui/ScrollFadeList.tsx';
import { formatIsoDate, pickLocalized, useActiveLanguage } from '../../i18n/index.ts';
import { fetchTimeline } from '../../lib/apiClient.ts';
import type { RouteId } from '../../lib/router.ts';
import { useApiQuery } from '../../lib/useApiQuery.ts';
import { downloadTextFile } from './downloadFile.ts';
import { GradesPanel } from './GradesPanel.tsx';
import { StorageSafetyNotice } from './StorageSafetyNotice.tsx';
import { PersonalSchedulePanel } from './PersonalSchedulePanel.tsx';

type DatesTab = 'semester' | 'schedule' | 'grades';

function eventTone(kind: TimelineEventKind): StatusTone {
  switch (kind) {
    case 'fee_deadline':
      return 'warning';
    case 'lecture_start':
    case 'lecture_period':
      return 'accent';
    case 'winter_break':
    case 'semester_break':
      return 'info';
  }
}

function eventKindLabel(kind: TimelineEventKind): string {
  switch (kind) {
    case 'fee_deadline':
      return t`Deadline`;
    case 'lecture_start':
      return t`Lecture start`;
    case 'lecture_period':
      return t`Lecture period`;
    case 'winter_break':
      return t`Winter break`;
    case 'semester_break':
      return t`Semester break`;
  }
}

export function TimelineView({ onNavigate = () => undefined }: { onNavigate?: (route: RouteId, query?: string) => void }) {
  const locale = useActiveLanguage();
  const query = useApiQuery(fetchTimeline, 'timeline');
  const [tab, setTab] = useState<DatesTab>('semester');
  const todayIso = useMemo(() => isoDateInBerlin(new Date()), []);

  const overview = useMemo(() => {
    if (!query.data) return null;
    return computeSemesterOverview(query.data.semesters, query.data.events, todayIso);
  }, [query.data, todayIso]);

  const tabOptions: SegmentedOption<DatesTab>[] = [
    { value: 'semester', label: t`Semester`, icon: <CalendarDays size={ICON_SIZE.xs} aria-hidden="true" /> },
    { value: 'schedule', label: t`Schedule`, icon: <CalendarPlus size={ICON_SIZE.xs} aria-hidden="true" /> },
    { value: 'grades', label: t`Grades`, icon: <Award size={ICON_SIZE.xs} aria-hidden="true" /> },
  ];

  function handleExportSemesterIcs(): void {
    if (!query.data) return;
    const events: StudyEvent[] = query.data.events.map((item) => ({
      id: item.id,
      title: `LMU: ${pickLocalized(item.title, locale)}`,
      kind: item.kind === 'fee_deadline' ? 'deadline' : 'other',
      date: item.startDate,
      endDate: item.endDate,
      allDay: true,
      startTime: null,
      endTime: null,
      weeklyDay: null,
      location: 'LMU München',
      notes: null,
    }));
    const ics = generateIcsCalendar('LMU Semester Dates', events);
    downloadTextFile('lmu-semester-dates.ics', ics, 'text/calendar;charset=utf-8');
  }

  return (
    <div className="motion-panel flex min-h-0 flex-1 flex-col">
      <header className="flex h-11 shrink-0 items-center justify-between gap-4 border-b border-[var(--border-subtle)] bg-[var(--surface-raised)] px-4 md:px-6">
        <h1 className="type-heading truncate text-[var(--text-strong)]">{t`Semester dates`}</h1>
      </header>

      <ScreenToolbar className="justify-between">
        <Segmented options={tabOptions} value={tab} onChange={setTab} ariaLabel={t`Study dates and tools`} />
        {tab === 'semester' && query.data && query.data.events.length > 0 && (
          <Button
            variant="secondary"
            size="sm"
            icon={<Download size={ICON_SIZE.xs} aria-hidden="true" />}
            onClick={handleExportSemesterIcs}
          >
            {t`Export .ics`}
          </Button>
        )}
      </ScreenToolbar>

      <ScrollFadeList key={tab} tabIndex={0} className="flex-1 overflow-y-auto p-4 md:p-6">
        <div key={tab} className="motion-tab flex flex-col gap-5">
          {(tab === 'schedule' || tab === 'grades') && <StorageSafetyNotice />}

          {tab === 'schedule' && <PersonalSchedulePanel onNavigate={onNavigate} />}
          {tab === 'grades' && <GradesPanel />}

          {tab === 'semester' && (
            <>
              {query.error && <InlineError message={t`Semester dates could not be loaded.`} onRetry={query.reload} />}
              {query.showSpinner && !query.data && <LoadingSkeleton rows={4} />}

              {query.data && overview && (
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-[380px_minmax(0,1fr)] xl:grid-cols-[420px_minmax(0,1fr)]">
                  {/* Left column: active semester + semester cards */}
                  <div className="flex flex-col gap-5">
                    {overview.activeSemester && (
                      <section className="flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-4 shadow-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h2 className="type-title text-[var(--text-strong)]">{pickLocalized(overview.activeSemester.label, locale)}</h2>
                          <StatusBadge
                            tone={overview.isLecturePeriod ? 'success' : 'info'}
                            label={overview.isLecturePeriod ? t`Lecture period` : t`Semester break`}
                          />
                        </div>

                        <div
                          role="progressbar"
                          aria-valuenow={overview.progressPercent}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label={t`Semester progress`}
                          className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface)]"
                        >
                          <div
                            className="motion-progress h-full rounded-full bg-[var(--accent)]"
                            style={{ width: `${overview.progressPercent}%` }}
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 type-caption text-[var(--text-muted)]">
                          <span className="tabular-nums">{t`${overview.progressPercent}% completed`}</span>
                          <span className="tabular-nums">
                            {plural(overview.daysRemainingInSemester, { one: '# day remaining', other: '# days remaining' })}
                          </span>
                        </div>
                      </section>
                    )}

                    <section className="flex flex-col gap-3">
                      <SectionHeading>{t`Semesters`}</SectionHeading>
                      <div className="flex flex-col gap-3">
                        {query.data.semesters.map((semester) => (
                          <article
                            key={semester.id}
                            className="flex flex-col gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-4 shadow-sm"
                          >
                            <h3 className="type-title text-[var(--text-strong)]">{pickLocalized(semester.label, locale)}</h3>
                            <p className="type-body text-[var(--text-muted)]">
                              {t`Semester: ${formatIsoDate(semester.startDate, locale, { day: 'numeric', month: 'short', year: 'numeric' })} – ${formatIsoDate(semester.endDate, locale, { day: 'numeric', month: 'short', year: 'numeric' })}`}
                            </p>
                            <p className="type-body text-[var(--text)]">
                              {t`Lectures: ${formatIsoDate(semester.lectureStartDate, locale, { day: 'numeric', month: 'short', year: 'numeric' })} – ${formatIsoDate(semester.lectureEndDate, locale, { day: 'numeric', month: 'short', year: 'numeric' })}`}
                            </p>
                          </article>
                        ))}
                      </div>
                    </section>
                  </div>

                  {/* Right column: upcoming milestones */}
                  <section className="flex flex-col gap-3">
                    <SectionHeading>{t`Upcoming milestones`}</SectionHeading>
                    {overview.upcomingEvents.length > 0 ? (
                      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                        {overview.upcomingEvents.map((event) => {
                          const startStr = formatIsoDate(event.startDate, locale, { day: 'numeric', month: 'short', year: 'numeric' });
                          const endStr = formatIsoDate(event.endDate, locale, { day: 'numeric', month: 'short', year: 'numeric' });
                          const range = event.startDate === event.endDate ? startStr : `${startStr} – ${endStr}`;
                          return (
                            <article
                              key={event.id}
                              className="motion-row flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-4 shadow-sm"
                            >
                              <div>
                                <h3 className="type-title text-[var(--text-strong)]">{pickLocalized(event.title, locale)}</h3>
                                <p className="mt-0.5 type-body tabular-nums text-[var(--text-muted)]">{range}</p>
                              </div>
                              <StatusBadge tone={eventTone(event.kind)} label={eventKindLabel(event.kind)} />
                            </article>
                          );
                        })}
                      </div>
                    ) : (
                      <EmptyState
                        icon={<CalendarDays size={ICON_SIZE.md} aria-hidden="true" />}
                        message={t`No upcoming milestones are listed for the current schedule.`}
                      />
                    )}
                  </section>
                </div>
              )}
            </>
          )}
        </div>
      </ScrollFadeList>
    </div>
  );
}
