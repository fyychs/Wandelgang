/**
 * Two open copies of the app (an installed app and a browser tab, or the legal page's way back) share one storage:
 * each must take over what the other saved before it saves itself, or the later save erases the earlier one.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const STUDY_ITEM = 'wandelgang_study_v1';
const PREFERENCES_ITEM = 'wandelgang_prefs_v1';
const GRADE = { title: 'Algorithms', semester: 'WS 2026/27', ects: 6, grade: 1.7, passed: true };
const EVENT = {
  title: 'Linear Algebra',
  kind: 'lecture' as const,
  date: '2026-12-02',
  endDate: null,
  allDay: false,
  startTime: '10:15',
  endTime: '11:45',
  weeklyDay: null,
  location: null,
  notes: null,
};

/** A page load of the app: a fresh module graph on the same storage. */
async function openTab() {
  vi.resetModules();
  const study = (await import('../../packages/web/src/store/studyStore.ts')).useStudyStore;
  const preferences = (await import('../../packages/web/src/store/preferencesStore.ts')).usePreferencesStore;
  return { study, preferences };
}

/** What the browser does in every other open tab after one tab wrote a key. */
function announce(key: string): void {
  window.dispatchEvent(new StorageEvent('storage', { key, newValue: localStorage.getItem(key), storageArea: localStorage }));
}

describe('two open tabs', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('keep what the other saved when they save', async () => {
    const tabA = await openTab();
    const tabB = await openTab();

    tabA.study.getState().addGrade(GRADE);
    announce(STUDY_ITEM);
    tabB.study.getState().addEvent(EVENT);
    announce(STUDY_ITEM);

    const stored = localStorage.getItem(STUDY_ITEM) ?? '';
    expect(stored).toContain('Algorithms');
    expect(stored).toContain('Linear Algebra');
    expect(tabA.study.getState().events.map((event) => event.title)).toEqual(['Linear Algebra']);
  });

  it('do not bring back what the other reset', async () => {
    const first = await openTab();
    first.study.getState().addGrade(GRADE);
    const tabA = await openTab();
    const tabB = await openTab();

    tabA.study.getState().resetStudyData();
    announce(STUDY_ITEM);
    tabB.study.getState().setTargetEcts(120);

    expect(localStorage.getItem(STUDY_ITEM)).not.toContain('Algorithms');
  });

  it("take over the other tab's preferences", async () => {
    const tabA = await openTab();
    const tabB = await openTab();

    tabA.preferences.getState().toggleFavoriteCanteen('mensa-leopoldstrasse');
    announce(PREFERENCES_ITEM);

    expect(tabB.preferences.getState().favoriteCanteenIds).toEqual(['mensa-leopoldstrasse']);
  });
});
