import { describe, expect, it } from 'vitest';
import { computeGradeSummary, GradeEntrySchema, type GradeEntry } from '@wandelgang/shared';

function makeEntry(id: string, semester: string, ects: number, grade: number | null, passed = true): GradeEntry {
  return { id, title: `Module ${id}`, semester, ects, grade, passed };
}

describe('computeGradeSummary', () => {
  it('computes the ECTS-weighted average rounded to two decimals', () => {
    const one = computeGradeSummary([makeEntry('a', 'ws2024', 5, 1.0), makeEntry('b', 'ws2024', 6, 1.7)]);
    // (1.0 * 5 + 1.7 * 6) / 11 = 1.3818... -> 1.38
    expect(one.weightedAverage).toBe(1.38);
    expect(one.gradedEcts).toBe(11);

    const two = computeGradeSummary([makeEntry('a', 'ws2024', 3, 2.3), makeEntry('b', 'ws2024', 3, 2.4)]);
    // (2.3 * 3 + 2.4 * 3) / 6 = 2.35 exactly on the rounding boundary
    expect(two.weightedAverage).toBe(2.35);
  });

  it('excludes failed attempts (grade > 4.0 or passed: false) from ECTS and the average', () => {
    const summary = computeGradeSummary([
      makeEntry('a', 'ws2024', 6, 1.0),
      makeEntry('b', 'ws2024', 6, 5.0),
      makeEntry('c', 'ws2024', 3, 2.0, false),
    ]);

    expect(summary.failedCount).toBe(2);
    expect(summary.earnedEcts).toBe(6);
    expect(summary.gradedEcts).toBe(6);
    expect(summary.ungradedEcts).toBe(0);
    expect(summary.weightedAverage).toBe(1.0);
    expect(summary.progressPercent).toBe(3);
  });

  it('counts ungraded passes as ungradedEcts but never inside the average', () => {
    const onlyUngraded = computeGradeSummary([makeEntry('a', 'ws2024', 10, null)]);
    expect(onlyUngraded.weightedAverage).toBeNull();
    expect(onlyUngraded.earnedEcts).toBe(10);
    expect(onlyUngraded.ungradedEcts).toBe(10);
    expect(onlyUngraded.gradedEcts).toBe(0);

    const mixed = computeGradeSummary([makeEntry('a', 'ws2024', 5, 1.0), makeEntry('b', 'ws2024', 10, null)]);
    expect(mixed.weightedAverage).toBe(1.0);
    expect(mixed.earnedEcts).toBe(15);
    expect(mixed.gradedEcts).toBe(5);
    expect(mixed.ungradedEcts).toBe(10);
  });

  it('clamps targetEcts to at least 1 and caps progressPercent between 0 and 100', () => {
    const empty = computeGradeSummary([], 0);
    expect(empty.targetEcts).toBe(1);
    expect(empty.progressPercent).toBe(0);
    expect(empty.weightedAverage).toBeNull();

    expect(computeGradeSummary([], -50).targetEcts).toBe(1);

    const overachiever = computeGradeSummary([makeEntry('a', 'ws2024', 90, 1.0)], 60);
    expect(overachiever.targetEcts).toBe(60);
    expect(overachiever.progressPercent).toBe(100);
  });

  it('groups by semester in first-appearance order with per-semester totals', () => {
    const summary = computeGradeSummary([
      makeEntry('a', 'ws2024', 5, 1.0),
      makeEntry('b', 'ss2025', 5, 2.0),
      makeEntry('c', 'ws2024', 4, null),
      makeEntry('d', 'ss2025', 5, 4.7),
    ]);

    // Insertion order, not alphabetical ("ss2025" would sort before "ws2024").
    expect(summary.bySemester.map((group) => group.semester)).toEqual(['ws2024', 'ss2025']);

    const [ws2024, ss2025] = summary.bySemester;
    expect(ws2024?.entries).toHaveLength(2);
    expect(ws2024?.earnedEcts).toBe(9);
    expect(ws2024?.weightedAverage).toBe(1.0);
    expect(ss2025?.entries).toHaveLength(2);
    expect(ss2025?.earnedEcts).toBe(5);
    expect(ss2025?.weightedAverage).toBe(2.0);
  });
});

describe('GradeEntrySchema', () => {
  const VALID_ENTRY = { id: 'g1', title: 'Analysis I', semester: 'ws2024', ects: 6, grade: 1.7 };

  it('accepts valid entries and fills the passed default', () => {
    expect(GradeEntrySchema.safeParse(VALID_ENTRY).success).toBe(true);
    expect(GradeEntrySchema.parse(VALID_ENTRY).passed).toBe(true);
    expect(GradeEntrySchema.parse({ ...VALID_ENTRY, grade: null }).grade).toBeNull();
  });

  it('rejects grades outside 1.0-5.0 and non-positive ECTS', () => {
    expect(GradeEntrySchema.safeParse({ ...VALID_ENTRY, grade: 0.9 }).success).toBe(false);
    expect(GradeEntrySchema.safeParse({ ...VALID_ENTRY, grade: 5.1 }).success).toBe(false);
    expect(GradeEntrySchema.safeParse({ ...VALID_ENTRY, ects: 0 }).success).toBe(false);
  });
});
