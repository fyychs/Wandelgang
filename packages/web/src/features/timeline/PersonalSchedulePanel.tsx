/**
 * Device-local personal course & exam schedule panel with weekly recurrence support,
 * one-click room-code jump into Roomfinder, and RFC 5545 .ics calendar export (S16, S38).
 */
import { useState, type FormEvent } from 'react';
import { t } from '@lingui/core/macro';
import { Building2, CalendarPlus, Clock, Download, Plus } from 'lucide-react';
import { generateIcsCalendar, isoDateInBerlin, type StudyEventKind, type Weekday } from '@wandelgang/shared';
import { CARD } from '../../components/ui/card.ts';
import { Button } from '../../components/ui/Controls.tsx';
import { FIELD } from '../../components/ui/field.ts';
import { ICON_SIZE } from '../../components/ui/iconSizes.ts';
import { EmptyState, SectionHeading, TagBadge, type TagTone } from '../../components/ui/Primitives.tsx';
import { Select, type SelectOption } from '../../components/ui/Select.tsx';
import { formatIsoDate, useActiveLanguage } from '../../i18n/index.ts';
import { isRoomfinderEnabled } from '../../lib/features.ts';
import type { RouteId } from '../../lib/router.ts';
import { useStudyStore } from '../../store/studyStore.ts';
import { DateField, TimeField } from './DateTimeFields.tsx';
import { DeleteEntry, useDeleteQuestion } from './DeleteEntry.tsx';
import { downloadTextFile } from './downloadFile.ts';

const WEEKDAYS: readonly Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const KINDS: readonly StudyEventKind[] = ['lecture', 'tutorial', 'exam', 'deadline', 'other'];

function kindLabel(kind: StudyEventKind): string {
  switch (kind) {
    case 'lecture':
      return t`Lecture`;
    case 'tutorial':
      return t`Tutorial`;
    case 'exam':
      return t`Exam`;
    case 'deadline':
      return t`Deadline`;
    case 'other':
      return t`Other`;
  }
}

/** A kind of entry is data, so it takes an AMSY category color, never a status color. */
function kindTone(kind: StudyEventKind): TagTone {
  switch (kind) {
    case 'exam':
    case 'deadline':
      return 'cat-amber';
    case 'lecture':
      return 'cat-moss';
    case 'tutorial':
    case 'other':
      return 'cat-sapphire';
  }
}

function weekdayLabel(day: Weekday): string {
  switch (day) {
    case 'mon':
      return t`Monday`;
    case 'tue':
      return t`Tuesday`;
    case 'wed':
      return t`Wednesday`;
    case 'thu':
      return t`Thursday`;
    case 'fri':
      return t`Friday`;
    case 'sat':
      return t`Saturday`;
    case 'sun':
      return t`Sunday`;
  }
}

export function PersonalSchedulePanel({ onNavigate }: { onNavigate: (route: RouteId, query?: string) => void }) {
  const locale = useActiveLanguage();
  const events = useStudyStore((s) => s.events);
  const addEvent = useStudyStore((s) => s.addEvent);
  const removeEvent = useStudyStore((s) => s.removeEvent);
  const deleteQuestion = useDeleteQuestion(removeEvent);

  const [title, setTitle] = useState<string>('');
  const [kind, setKind] = useState<StudyEventKind>('lecture');
  // The typed fields hold null while their text cannot be read, and then nothing is saved
  const [date, setDate] = useState<string | null>(() => isoDateInBerlin(new Date()));
  const [startTime, setStartTime] = useState<string | null>('10:15');
  const [endTime, setEndTime] = useState<string | null>('11:45');
  const [triedToSave, setTriedToSave] = useState<boolean>(false);
  const [weeklyDay, setWeeklyDay] = useState<Weekday | ''>('');
  const [location, setLocation] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);

  const kindOptions: SelectOption<StudyEventKind>[] = KINDS.map((value) => ({ value, label: kindLabel(value) }));
  const repeatOptions: SelectOption<Weekday | ''>[] = [
    { value: '', label: t`Single date` },
    ...WEEKDAYS.map((value) => ({ value, label: weekdayLabel(value) })),
  ];

  function handleSubmit(event: FormEvent): void {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setFormError(t`Enter a course or event title.`);
      return;
    }
    if (date === null || startTime === null || endTime === null) {
      // The fields say themselves what they cannot read
      setTriedToSave(true);
      setFormError(null);
      return;
    }
    if (!date) {
      setFormError(t`Choose a date.`);
      return;
    }
    if (startTime && endTime && endTime <= startTime) {
      setFormError(t`The end time must be after the start time.`);
      return;
    }
    const result = addEvent({
      title: trimmed,
      kind,
      date,
      endDate: null,
      allDay: !startTime,
      startTime: startTime || null,
      endTime: startTime ? endTime || null : null,
      weeklyDay: weeklyDay || null,
      location: location.trim() || null,
      notes: null,
    });
    if (!result.ok) {
      setFormError(t`This entry could not be saved. Check the title, date, and room.`);
      return;
    }
    setTitle('');
    setLocation('');
    setFormError(null);
    setTriedToSave(false);
  }

  function handleExportIcs(): void {
    const ics = generateIcsCalendar('Wandelgang Schedule', events);
    downloadTextFile('lmu-my-schedule.ics', ics, 'text/calendar;charset=utf-8');
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[380px_minmax(0,1fr)] xl:grid-cols-[420px_minmax(0,1fr)]">
      {/* Left column: add course/event form */}
      <form onSubmit={handleSubmit} className={`flex flex-col gap-3 ${CARD} p-4`}>
        <SectionHeading>{t`Add schedule item`}</SectionHeading>
        <p className="type-description text-[var(--text-muted)]">
          {t`Stored on this device only. Export to any calendar app as an .ics file.`}
        </p>

        <div className="flex flex-col gap-1">
          <label htmlFor="schedule-title" className="type-label text-[var(--text-strong)]">
            {t`Title`}
          </label>
          <input
            id="schedule-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={160}
            placeholder={t`For example Linear Algebra II`}
            className={FIELD}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="schedule-kind" className="type-label text-[var(--text-strong)]">
              {t`Type`}
            </label>
            <Select id="schedule-kind" labelled label={t`Type`} value={kind} options={kindOptions} onChange={setKind} />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="schedule-date" className="type-label text-[var(--text-strong)]">
              {t`Date`}
            </label>
            <DateField id="schedule-date" value={date} onChange={setDate} showError={triedToSave} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="schedule-start" className="type-label text-[var(--text-strong)]">
              {t`Start time`}
            </label>
            <TimeField id="schedule-start" value={startTime} onChange={setStartTime} showError={triedToSave} />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="schedule-end" className="type-label text-[var(--text-strong)]">
              {t`End time`}
            </label>
            <TimeField id="schedule-end" value={endTime} onChange={setEndTime} showError={triedToSave} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="schedule-repeat" className="type-label text-[var(--text-strong)]">
              {t`Repeat weekly`}
            </label>
            <Select
              id="schedule-repeat"
              labelled
              label={t`Repeat weekly`}
              value={weeklyDay}
              options={repeatOptions}
              onChange={setWeeklyDay}
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="schedule-room" className="type-label text-[var(--text-strong)]">
              {t`Room or building`}
            </label>
            <input
              id="schedule-room"
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              maxLength={120}
              placeholder={t`e.g. M 118`}
              className={FIELD}
            />
          </div>
        </div>

        {formError && (
          <p role="alert" className="type-label text-[var(--danger-text)]">
            {formError}
          </p>
        )}

        <Button type="submit" variant="primary" size="md" icon={<Plus size={ICON_SIZE.sm} aria-hidden="true" />}>
          {t`Add to schedule`}
        </Button>
      </form>

      {/* Right column: saved personal entries + .ics export */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SectionHeading>{t`My schedule`}</SectionHeading>
          {events.length > 0 && (
            <Button variant="secondary" size="sm" icon={<Download size={ICON_SIZE.xs} aria-hidden="true" />} onClick={handleExportIcs}>
              {t`Export .ics`}
            </Button>
          )}
        </div>

        {events.length > 0 ? (
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            {events.map((item) => {
              const roomTarget = isRoomfinderEnabled() ? item.location : null;
              return (
                <article key={item.id} className={`motion-row flex flex-col justify-between gap-3 ${CARD} p-4`}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <TagBadge tone={kindTone(item.kind)}>{kindLabel(item.kind)}</TagBadge>
                        {item.weeklyDay && <TagBadge tone="neutral">{t`Weekly · ${weekdayLabel(item.weeklyDay)}`}</TagBadge>}
                      </div>
                      <h3 className="mt-2 type-title text-[var(--text-strong)]">{item.title}</h3>
                      <p className="mt-1 flex items-center gap-2 type-body tabular-nums text-[var(--text-muted)]">
                        <Clock size={ICON_SIZE.xs} aria-hidden="true" className="shrink-0" />
                        <span>
                          {formatIsoDate(item.date, locale, { day: 'numeric', month: 'short', year: 'numeric' })}
                          {item.startTime ? ` · ${item.startTime}${item.endTime ? `–${item.endTime}` : ''}` : ''}
                        </span>
                      </p>
                    </div>
                    <DeleteEntry name={item.title} {...deleteQuestion(item.id)} />
                  </div>

                  {roomTarget && (
                    <div>
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={<Building2 size={ICON_SIZE.xs} aria-hidden="true" />}
                        onClick={() => onNavigate('rooms', roomTarget)}
                      >
                        {t`Find ${roomTarget}`}
                      </Button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        ) : (
          <EmptyState
            icon={<CalendarPlus size={ICON_SIZE.xl} aria-hidden="true" />}
            message={t`Your personal lectures, exams, and deadlines appear here once added.`}
          />
        )}
      </section>
    </div>
  );
}
