/**
 * Settings reset (S12, S16): the action is named after all it deletes, its inline confirmation says what goes in both
 * languages, and it clears the preferences, the study data, the offline copy and the flags of the dismissed one-time
 * notes, which the privacy policy counts among the device data that stays until Reset clears it.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataAndAboutTab } from '../../packages/web/src/features/settings/SettingsDataTab.tsx';
import { activateLanguage } from '../../packages/web/src/i18n/index.ts';
import { usePreferencesStore } from '../../packages/web/src/store/preferencesStore.ts';
import { useStudyStore } from '../../packages/web/src/store/studyStore.ts';

const NOTICE_FLAGS = {
  wandelgang_welcome_v1: 'dismissed',
  wandelgang_legal_links_v1: 'dismissed',
  wandelgang_storage_notice_v1: 'true',
} as const;

function fillDevice(): void {
  for (const [key, value] of Object.entries(NOTICE_FLAGS)) localStorage.setItem(key, value);
  localStorage.setItem('wandelgang_cache_v1:mensa', '{}');
  usePreferencesStore.getState().toggleFavoriteCanteen('mensa-leopoldstrasse');
  usePreferencesStore.getState().setPureBlack(true);
  useStudyStore.getState().addGrade({ title: 'Algorithms', semester: 'WS 2026/27', ects: 6, grade: 1.7, passed: true });
  useStudyStore.getState().addEvent({
    title: 'Linear Algebra II',
    kind: 'lecture',
    date: '2026-12-02',
    endDate: null,
    allDay: false,
    startTime: '10:15',
    endTime: '11:45',
    weeklyDay: null,
    location: null,
    notes: null,
  });
}

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.reject(new Error('offline')))
  );
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: false }) as MediaQueryList)
  );
  usePreferencesStore.getState().resetPreferences();
  useStudyStore.getState().resetStudyData();
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await act(() => activateLanguage('en'));
});

describe('Settings reset of the app data', () => {
  it('is named after all it deletes, and its confirmation says what goes', () => {
    render(<DataAndAboutTab />);

    expect(screen.getByText('Reset app data')).toBeInTheDocument();
    expect(screen.queryByText('This deletes your preferences, schedule and grades.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(screen.getByText('This deletes your preferences, schedule and grades.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    const question = screen.getByText('This deletes your preferences, schedule and grades.').closest('.motion-row-out');
    expect(question).toHaveAttribute('inert');
    // jsdom has no AnimationEvent, so React listens for the prefixed name there
    if (question) fireEvent(question, new Event('webkitAnimationEnd', { bubbles: true }));
    expect(screen.queryByText('This deletes your preferences, schedule and grades.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Reset' })).toBeInTheDocument();
  });

  it('says the same in German', async () => {
    await act(() => activateLanguage('de'));
    render(<DataAndAboutTab />);

    expect(screen.getByText('App-Daten zurücksetzen')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Zurücksetzen' }));
    expect(screen.getByText('Das löscht deine Einstellungen, deinen Stundenplan und deine Noten.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Zurücksetzen bestätigen' })).toBeInTheDocument();
  });

  it('keeps everything until confirmed, then clears preferences, study data, the offline copy and the notice flags', () => {
    fillDevice();
    render(<DataAndAboutTab />);

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(localStorage.getItem('wandelgang_welcome_v1')).toBe('dismissed');
    expect(useStudyStore.getState().grades).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Confirm reset' }));

    for (const key of Object.keys(NOTICE_FLAGS)) expect(localStorage.getItem(key), key).toBeNull();
    expect(localStorage.getItem('wandelgang_cache_v1:mensa')).toBeNull();
    expect(useStudyStore.getState().grades).toHaveLength(0);
    expect(useStudyStore.getState().events).toHaveLength(0);
    expect(usePreferencesStore.getState().favoriteCanteenIds).toHaveLength(0);
    expect(usePreferencesStore.getState().pureBlack).toBe(false);
    expect(screen.getByText('App data reset on this device')).toBeInTheDocument();
  });
});
