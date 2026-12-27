/**
 * Device-local personal study store (Zustand + localStorage, S38) for the student's own
 * course schedule (with .ics export) and ECTS/GPA grade tracker (with Zod-validated JSON backup).
 * Never sent to any server (S16).
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { z } from 'zod';
import { GradeEntrySchema, StudyEventSchema, type GradeEntry, type StudyEvent } from '@wandelgang/shared';
import { followOtherTabs } from './followOtherTabs.ts';

/**
 * The backup file as every version since 0.1.2 writes it (`exportBackupJson`). Version, events and grades are required:
 * with defaults, any JSON object (a manifest, `{}`, a newer format) read as an empty backup and replaced the only copy.
 */
const StudyBackupSchema = z.object({
  version: z.literal(1),
  targetEcts: z.number().int().min(30).max(360).default(180),
  events: z.array(StudyEventSchema).max(5000),
  grades: z.array(GradeEntrySchema).max(5000),
});

export interface StudyData {
  targetEcts: number;
  events: StudyEvent[];
  grades: GradeEntry[];
}

/** Typed outcome of adding an entry: an entry that fails its schema is reported to the form, never thrown (S39). */
export type AddEntryResult = { ok: true } | { ok: false; error: 'invalid_entry' };

export interface StudyStore extends StudyData {
  setTargetEcts: (ects: number) => void;
  addEvent: (event: Omit<StudyEvent, 'id'>) => AddEntryResult;
  removeEvent: (id: string) => void;
  addGrade: (grade: Omit<GradeEntry, 'id'>) => AddEntryResult;
  removeGrade: (id: string) => void;
  exportBackupJson: () => string;
  importBackupJson: (raw: string) => { ok: true; eventCount: number; gradeCount: number } | { ok: false; error: string };
  resetStudyData: () => void;
}

const DEFAULT_STUDY_DATA: StudyData = {
  targetEcts: 180,
  events: [],
  grades: [],
};

function makeLocalId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Gives every repeated id of an imported list a new one: entries are deleted by id, so two entries with one id (a file
 * edited by hand or merged from two) went away together.
 */
function withUniqueIds<T extends { id: string }>(items: readonly T[], prefix: string): T[] {
  const seen = new Set<string>();
  return items.map((item) => {
    let id = item.id;
    while (seen.has(id)) id = makeLocalId(prefix);
    seen.add(id);
    return id === item.id ? item : { ...item, id };
  });
}

export const useStudyStore = create<StudyStore>()(
  persist(
    (set, get) => ({
      ...DEFAULT_STUDY_DATA,
      setTargetEcts(targetEcts) {
        const clamped = Math.max(30, Math.min(360, Math.round(targetEcts)));
        set({ targetEcts: clamped });
      },
      addEvent(input) {
        const parsed = StudyEventSchema.safeParse({ ...input, id: makeLocalId('evt') });
        if (!parsed.success) return { ok: false, error: 'invalid_entry' };
        const event: StudyEvent = parsed.data;
        set((state) => ({
          events: [...state.events, event].sort(
            (a, b) => a.date.localeCompare(b.date) || (a.startTime ?? '').localeCompare(b.startTime ?? '')
          ),
        }));
        return { ok: true };
      },
      removeEvent(id) {
        set((state) => ({ events: state.events.filter((item) => item.id !== id) }));
      },
      addGrade(input) {
        const parsed = GradeEntrySchema.safeParse({ ...input, id: makeLocalId('grd') });
        if (!parsed.success) return { ok: false, error: 'invalid_entry' };
        const grade: GradeEntry = parsed.data;
        set((state) => ({ grades: [grade, ...state.grades] }));
        return { ok: true };
      },
      removeGrade(id) {
        set((state) => ({ grades: state.grades.filter((item) => item.id !== id) }));
      },
      exportBackupJson() {
        const state = get();
        return JSON.stringify(
          {
            version: 1,
            targetEcts: state.targetEcts,
            events: state.events,
            grades: state.grades,
          },
          null,
          2
        );
      },
      importBackupJson(raw) {
        if (raw.length > 5_000_000) return { ok: false, error: 'too_large' };
        let parsedJson: unknown;
        try {
          parsedJson = JSON.parse(raw) as unknown;
        } catch {
          return { ok: false, error: 'invalid_json' };
        }
        const validated = StudyBackupSchema.safeParse(parsedJson);
        if (!validated.success) {
          return { ok: false, error: 'invalid_schema' };
        }
        set({
          targetEcts: validated.data.targetEcts,
          events: withUniqueIds(validated.data.events, 'evt'),
          grades: withUniqueIds(validated.data.grades, 'grd'),
        });
        return { ok: true, eventCount: validated.data.events.length, gradeCount: validated.data.grades.length };
      },
      resetStudyData() {
        set({ ...DEFAULT_STUDY_DATA });
      },
    }),
    {
      name: 'wandelgang_study_v1',
    }
  )
);

followOtherTabs(useStudyStore);
