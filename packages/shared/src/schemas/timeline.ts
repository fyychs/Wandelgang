/**
 * Zod schemas for LMU academic calendar semesters and deadlines.
 */
import { z } from 'zod';
import { LocalizedTextSchema } from './common.ts';

export const SemesterKindSchema = z.enum(['winter', 'summer']);
export type SemesterKind = z.infer<typeof SemesterKindSchema>;

export const TimelineEventKindSchema = z.enum(['lecture_start', 'lecture_period', 'winter_break', 'semester_break', 'fee_deadline']);
export type TimelineEventKind = z.infer<typeof TimelineEventKindSchema>;

export const TimelineEventSchema = z.object({
  id: z.string().min(1),
  semesterId: z.string().min(1),
  kind: TimelineEventKindSchema,
  title: LocalizedTextSchema,
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
export type TimelineEvent = z.infer<typeof TimelineEventSchema>;

export const SemesterSchema = z.object({
  id: z.string().min(1),
  kind: SemesterKindSchema,
  label: LocalizedTextSchema,
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  lectureStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  lectureEndDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
export type Semester = z.infer<typeof SemesterSchema>;

export const TimelineResponseSchema = z.object({
  semesters: z.array(SemesterSchema),
  events: z.array(TimelineEventSchema),
});
export type TimelineResponse = z.infer<typeof TimelineResponseSchema>;
