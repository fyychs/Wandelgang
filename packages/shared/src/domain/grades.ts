/**
 * Pure German university grade average (ECTS-weighted GPA on the 1.0-5.0 scale) and ECTS progress logic.
 */
import { z } from 'zod';

export const GradeEntrySchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(1).max(160),
  semester: z.string().trim().min(1).max(40),
  ects: z.number().min(0.5).max(60),
  /** German grade between 1.0 and 5.0, or null for ungraded pass/fail modules (Schein). */
  grade: z.number().min(1.0).max(5.0).nullable(),
  passed: z.boolean().default(true),
});
export type GradeEntry = z.infer<typeof GradeEntrySchema>;

export interface SemesterGradeGroup {
  semester: string;
  entries: GradeEntry[];
  earnedEcts: number;
  weightedAverage: number | null;
}

export interface GradeSummary {
  weightedAverage: number | null;
  earnedEcts: number;
  gradedEcts: number;
  ungradedEcts: number;
  failedCount: number;
  targetEcts: number;
  progressPercent: number;
  bySemester: SemesterGradeGroup[];
}

function roundTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100;
}

function computeWeightedAverage(entries: readonly GradeEntry[]): number | null {
  let weightedSum = 0;
  let gradedEcts = 0;
  for (const entry of entries) {
    if (!entry.passed || entry.grade === null || entry.grade > 4.0) continue;
    weightedSum += entry.grade * entry.ects;
    gradedEcts += entry.ects;
  }
  if (gradedEcts <= 0) return null;
  return roundTwoDecimals(weightedSum / gradedEcts);
}

/**
 * Computes overall ECTS-weighted GPA, earned credits, progress toward target ECTS, and per-semester totals.
 * Failed attempts (`!passed` or `grade > 4.0`) do not count toward earned ECTS or the passing GPA.
 */
export function computeGradeSummary(entries: readonly GradeEntry[], targetEcts = 180): GradeSummary {
  const safeTarget = Math.max(1, targetEcts);
  let earnedEcts = 0;
  let gradedEcts = 0;
  let ungradedEcts = 0;
  let failedCount = 0;

  const grouped = new Map<string, GradeEntry[]>();

  for (const entry of entries) {
    const isPassing = entry.passed && (entry.grade === null || entry.grade <= 4.0);
    if (isPassing) {
      earnedEcts += entry.ects;
      if (entry.grade !== null) {
        gradedEcts += entry.ects;
      } else {
        ungradedEcts += entry.ects;
      }
    } else {
      failedCount += 1;
    }

    const bucket = grouped.get(entry.semester) ?? [];
    bucket.push(entry);
    grouped.set(entry.semester, bucket);
  }

  const bySemester: SemesterGradeGroup[] = [...grouped.entries()].map(([semester, list]) => {
    const semEarned = list.reduce((sum, item) => {
      const ok = item.passed && (item.grade === null || item.grade <= 4.0);
      return ok ? sum + item.ects : sum;
    }, 0);
    return {
      semester,
      entries: list,
      earnedEcts: roundTwoDecimals(semEarned),
      weightedAverage: computeWeightedAverage(list),
    };
  });

  const progressPercent = Math.min(100, Math.round((earnedEcts / safeTarget) * 100));

  return {
    weightedAverage: computeWeightedAverage(entries),
    earnedEcts: roundTwoDecimals(earnedEcts),
    gradedEcts: roundTwoDecimals(gradedEcts),
    ungradedEcts: roundTwoDecimals(ungradedEcts),
    failedCount,
    targetEcts: safeTarget,
    progressPercent,
    bySemester,
  };
}
