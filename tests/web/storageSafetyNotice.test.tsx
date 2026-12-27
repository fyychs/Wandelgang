/**
 * StorageSafetyNotice (S12, S14, S16): appears only when personal data exists in a browser
 * tab, stays hidden for installed apps and dismissed devices, and persists dismissal.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StorageSafetyNotice } from '../../packages/web/src/features/timeline/StorageSafetyNotice.tsx';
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
  location: null,
  notes: null,
};

function matchMediaFalse(): void {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: false }) as MediaQueryList)
  );
}

describe('StorageSafetyNotice', () => {
  beforeEach(() => {
    useStudyStore.getState().resetStudyData();
    localStorage.clear();
    matchMediaFalse();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders nothing without personal data, even in a browser tab', () => {
    const { container } = render(<StorageSafetyNotice />);
    expect(container.firstChild).toBeNull();
  });

  it('renders when schedule data exists in a browser tab', () => {
    useStudyStore.getState().addEvent(VALID_EVENT);
    render(<StorageSafetyNotice />);

    expect(screen.getByRole('note', { name: 'Keep your data on this device' })).toBeInTheDocument();
    expect(screen.getByText('Your schedule and grades are stored only on this device.')).toBeInTheDocument();
    expect(screen.getByText(/Browsers can delete the data of websites/)).toBeInTheDocument();
    expect(screen.getByText('In Safari: tap the share icon, then Add to Home Screen.')).toBeInTheDocument();
  });

  it('renders for grade data as well', () => {
    useStudyStore.getState().addGrade({ title: 'Algorithms', semester: 'WS 2026/27', ects: 6, grade: 1.7, passed: true });
    const { container } = render(<StorageSafetyNotice />);
    expect(container.firstChild).not.toBeNull();
  });

  it('stays hidden when the app runs installed (standalone)', () => {
    useStudyStore.getState().addEvent(VALID_EVENT);
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: true }) as MediaQueryList)
    );
    const { container } = render(<StorageSafetyNotice />);
    expect(container.firstChild).toBeNull();
  });

  it('stays hidden after being dismissed and remembers the dismissal', () => {
    useStudyStore.getState().addEvent(VALID_EVENT);
    const { rerender } = render(<StorageSafetyNotice />);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss storage notice' }));

    rerender(<StorageSafetyNotice />);
    expect(screen.queryByRole('note')).toBeNull();
    expect(localStorage.getItem('wandelgang_storage_notice_v1')).toBe('true');

    const second = render(<StorageSafetyNotice />);
    expect(second.container.firstChild).toBeNull();
  });
});
