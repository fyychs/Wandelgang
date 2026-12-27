/**
 * Device-local study store (S38): typed add results instead of throws (S39), date/time ordering,
 * idempotent persistence, and Zod-validated JSON backup round-trips.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { useStudyStore } from '../../packages/web/src/store/studyStore.ts';

const VALID_EVENT = {
  title: 'Linear Algebra II',
  kind: 'lecture' as const,
  date: '2026-12-02',
  endDate: null,
  allDay: false,
  startTime: '10:15',
  endTime: '11:45',
  weeklyDay: null,
  location: 'M 118',
  notes: null,
};

describe('studyStore events', () => {
  beforeEach(() => {
    useStudyStore.getState().resetStudyData();
  });

  it('adds a valid event, returns ok, and sorts by date then start time', () => {
    const store = useStudyStore.getState();
    expect(store.addEvent(VALID_EVENT)).toEqual({ ok: true });
    expect(store.addEvent({ ...VALID_EVENT, title: 'Early tutorial', date: '2026-12-01', startTime: '08:00', endTime: '09:00' })).toEqual({
      ok: true,
    });

    const events = useStudyStore.getState().events;
    expect(events.map((event) => event.title)).toEqual(['Early tutorial', 'Linear Algebra II']);
    expect(events[1]?.id).toMatch(/^evt_/);
  });

  it('rejects an invalid event with a typed result instead of throwing', () => {
    const store = useStudyStore.getState();
    const tooLongTitle = 'x'.repeat(200);

    expect(store.addEvent({ ...VALID_EVENT, title: tooLongTitle })).toEqual({ ok: false, error: 'invalid_entry' });
    expect(store.addEvent({ ...VALID_EVENT, date: '02.12.2026' })).toEqual({ ok: false, error: 'invalid_entry' });
    expect(useStudyStore.getState().events).toHaveLength(0);
  });

  it('keeps weekly recurrence and location for .ics export round-trips', () => {
    useStudyStore.getState().addEvent({ ...VALID_EVENT, weeklyDay: 'mon' as const, endTime: null, allDay: true });
    const event = useStudyStore.getState().events[0];
    expect(event?.weeklyDay).toBe('mon');
    expect(event?.allDay).toBe(true);

    const backup = useStudyStore.getState().exportBackupJson();
    const parsed = JSON.parse(backup) as { events: { weeklyDay: string | null }[] };
    expect(parsed.events[0]?.weeklyDay).toBe('mon');
  });

  it('removes events by id', () => {
    useStudyStore.getState().addEvent(VALID_EVENT);
    const id = useStudyStore.getState().events[0]?.id ?? '';
    useStudyStore.getState().removeEvent(id);
    expect(useStudyStore.getState().events).toHaveLength(0);
  });
});

describe('studyStore grades', () => {
  beforeEach(() => {
    useStudyStore.getState().resetStudyData();
  });

  it('adds and removes grades with typed results', () => {
    const store = useStudyStore.getState();
    expect(store.addGrade({ title: 'Algorithms', semester: 'WS 2026/27', ects: 6, grade: 1.7, passed: true })).toEqual({ ok: true });
    expect(store.addGrade({ title: '', semester: 'WS 2026/27', ects: 6, grade: 1.7, passed: true })).toEqual({
      ok: false,
      error: 'invalid_entry',
    });
    expect(useStudyStore.getState().grades).toHaveLength(1);

    useStudyStore.getState().removeGrade(useStudyStore.getState().grades[0]?.id ?? '');
    expect(useStudyStore.getState().grades).toHaveLength(0);
  });

  it('clamps the ECTS target when set', () => {
    useStudyStore.getState().setTargetEcts(999);
    expect(useStudyStore.getState().targetEcts).toBe(360);
    useStudyStore.getState().setTargetEcts(10);
    expect(useStudyStore.getState().targetEcts).toBe(30);
  });
});

describe('studyStore backup import', () => {
  beforeEach(() => {
    useStudyStore.getState().resetStudyData();
  });

  it('round-trips a backup export into an empty store', () => {
    useStudyStore.getState().addEvent(VALID_EVENT);
    useStudyStore.getState().addGrade({ title: 'Algorithms', semester: 'WS 2026/27', ects: 6, grade: 1.7, passed: true });
    const backup = useStudyStore.getState().exportBackupJson();

    useStudyStore.getState().resetStudyData();
    const result = useStudyStore.getState().importBackupJson(backup);
    expect(result).toEqual({ ok: true, eventCount: 1, gradeCount: 1 });
    expect(useStudyStore.getState().events[0]?.title).toBe('Linear Algebra II');
  });

  it('rejects broken JSON and schema-invalid payloads without changing state', () => {
    useStudyStore.getState().addEvent(VALID_EVENT);

    expect(useStudyStore.getState().importBackupJson('{not json')).toEqual({ ok: false, error: 'invalid_json' });
    expect(useStudyStore.getState().importBackupJson('{"version":1,"grades":[{"id":"g","grade":0.2}]}')).toEqual({
      ok: false,
      error: 'invalid_schema',
    });
    expect(useStudyStore.getState().events).toHaveLength(1);
  });

  it('refuses a JSON file that is no study backup, and keeps what is there', () => {
    useStudyStore.getState().addGrade({ title: 'Algorithms', semester: 'WS 2026/27', ects: 6, grade: 1.7, passed: true });
    const manifest = JSON.stringify({ name: 'Wandelgang', start_url: '/', icons: [] });

    for (const foreign of ['{}', '[]', manifest, '{"version":1}', '{"version":1,"grades":[]}']) {
      expect(useStudyStore.getState().importBackupJson(foreign), foreign).toEqual({ ok: false, error: 'invalid_schema' });
    }
    expect(useStudyStore.getState().grades.map((grade) => grade.title)).toEqual(['Algorithms']);
  });

  it('refuses a backup of a newer format instead of reading it as empty', () => {
    useStudyStore.getState().addGrade({ title: 'Algorithms', semester: 'WS 2026/27', ects: 6, grade: 1.7, passed: true });
    const newer = JSON.stringify({ version: 2, targetEcts: 180, modules: [{ title: 'Analysis' }], events: [], grades: [] });

    expect(useStudyStore.getState().importBackupJson(newer)).toEqual({ ok: false, error: 'invalid_schema' });
    expect(useStudyStore.getState().grades).toHaveLength(1);
  });

  it('refuses impossible dates and times in a backup', () => {
    // The fields are written as a backup file holds them, so a value of another type is the point of the test
    const backup = (event: Record<string, string>) =>
      JSON.stringify({ version: 1, targetEcts: 180, events: [{ id: 'evt_1', ...VALID_EVENT, ...event }], grades: [] });

    expect(useStudyStore.getState().importBackupJson(backup({}))).toMatchObject({ ok: true });
    for (const wrong of [
      { date: '2026-99-99' },
      { date: '2026-02-30' },
      { endDate: '2026-13-01' },
      { startTime: '24:59' },
      { endTime: '25:00' },
    ]) {
      expect(useStudyStore.getState().importBackupJson(backup(wrong)), JSON.stringify(wrong)).toEqual({
        ok: false,
        error: 'invalid_schema',
      });
    }
  });

  it('keeps entries apart when a file repeats an id', () => {
    const grade = { id: 'grd_same', title: 'Algorithms', semester: 'WS 2026/27', ects: 6, grade: 1.7, passed: true };
    const event = { id: 'evt_same', ...VALID_EVENT };
    const backup = JSON.stringify({
      version: 1,
      targetEcts: 180,
      events: [event, { ...event, title: 'Analysis' }],
      grades: [grade, { ...grade, title: 'Analysis' }],
    });

    expect(useStudyStore.getState().importBackupJson(backup)).toEqual({ ok: true, eventCount: 2, gradeCount: 2 });
    const { events, grades } = useStudyStore.getState();
    expect(new Set(events.map((item) => item.id)).size).toBe(2);
    expect(new Set(grades.map((item) => item.id)).size).toBe(2);
    useStudyStore.getState().removeGrade(grades[0]?.id ?? '');
    expect(useStudyStore.getState().grades.map((item) => item.title)).toEqual(['Analysis']);
  });
});
