/**
 * Deleting a schedule entry or a grade (S12, S26): the trash button only asks, in the entry's row; the confirm button
 * deletes, Cancel, Escape and another row's trash button end the question. The focus goes to the confirm button and
 * back to the trash button, and the line fades in and out.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GradesPanel } from '../../packages/web/src/features/timeline/GradesPanel.tsx';
import { PersonalSchedulePanel } from '../../packages/web/src/features/timeline/PersonalSchedulePanel.tsx';
import { activateLanguage } from '../../packages/web/src/i18n/index.ts';
import { useStudyStore } from '../../packages/web/src/store/studyStore.ts';

function addScheduleEntry(title: string): void {
  useStudyStore.getState().addEvent({
    title,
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

function addModule(title: string): void {
  useStudyStore.getState().addGrade({ title, semester: 'WS 2026/27', ects: 6, grade: 1.7, passed: true });
}

const PANELS = [
  {
    panel: 'schedule',
    renderPanel: () => render(<PersonalSchedulePanel onNavigate={vi.fn()} />),
    add: addScheduleEntry,
    titles: () => useStudyStore.getState().events.map((entry) => entry.title),
  },
  {
    panel: 'grades',
    renderPanel: () => render(<GradesPanel />),
    add: addModule,
    titles: () => useStudyStore.getState().grades.map((entry) => entry.title),
  },
];

const button = (name: string) => screen.getByRole('button', { name });
const anyButton = (name: string) => screen.queryByRole('button', { name });

/**
 * Ends the exit motion of every question that is fading out. jsdom runs no animations and has no AnimationEvent, so
 * React listens for the prefixed name there.
 */
function finishLeaving(): void {
  for (const line of document.querySelectorAll('.motion-row-out')) {
    fireEvent(line, new Event('webkitAnimationEnd', { bubbles: true }));
  }
}

describe.each(PANELS)('deleting an entry in the $panel panel', ({ renderPanel, add, titles }) => {
  beforeEach(() => {
    useStudyStore.getState().resetStudyData();
    add('Algebra');
    add('Analysis');
    renderPanel();
  });

  it('asks on the first tap instead of deleting, with the focus on the confirm button', () => {
    expect(anyButton('Delete Algebra')).toBeNull();
    fireEvent.click(button('Remove Algebra'));

    expect(titles().sort()).toEqual(['Algebra', 'Analysis']);
    expect(button('Delete Algebra')).toHaveTextContent('Delete');
    expect(button('Delete Algebra')).toHaveFocus();
    expect(button('Cancel')).toBeInTheDocument();
    expect(button('Remove Algebra')).toBeDisabled();
  });

  it('deletes only on the confirm button', () => {
    fireEvent.click(button('Remove Algebra'));
    fireEvent.click(button('Delete Algebra'));

    expect(titles()).toEqual(['Analysis']);
    expect(anyButton('Cancel')).toBeNull();
  });

  it('keeps the entry on Cancel, fades the question out and hands the focus back', () => {
    fireEvent.click(button('Remove Algebra'));
    const line = button('Delete Algebra').closest('.motion-row');
    expect(line).not.toBeNull();
    fireEvent.click(button('Cancel'));

    expect(titles()).toHaveLength(2);
    expect(button('Remove Algebra')).toHaveFocus();
    expect(line).toHaveClass('motion-row-out');
    expect(line).toHaveAttribute('inert');
    // Chromium refuses aria-hidden around the element with the focus, which is where Cancel was tapped
    expect(line).not.toHaveAttribute('aria-hidden');
    finishLeaving();
    expect(anyButton('Delete Algebra')).toBeNull();
  });

  it('keeps the entry on Escape and hands the focus back', () => {
    fireEvent.click(button('Remove Algebra'));
    fireEvent.keyDown(button('Delete Algebra'), { key: 'Escape' });

    expect(titles()).toHaveLength(2);
    expect(button('Remove Algebra')).toHaveFocus();
    finishLeaving();
    expect(anyButton('Delete Algebra')).toBeNull();
  });

  it('asks in one row at a time', () => {
    fireEvent.click(button('Remove Algebra'));
    fireEvent.click(button('Remove Analysis'));
    finishLeaving();

    expect(anyButton('Delete Algebra')).toBeNull();
    expect(button('Remove Algebra')).toBeEnabled();
    expect(button('Delete Analysis')).toHaveFocus();
    expect(titles()).toHaveLength(2);
  });
});

describe.each(PANELS)('deleting an entry in the $panel panel in German', ({ renderPanel, add, titles }) => {
  beforeEach(async () => {
    useStudyStore.getState().resetStudyData();
    add('Algebra');
    await act(() => activateLanguage('de'));
  });

  afterEach(async () => {
    await act(() => activateLanguage('en'));
  });

  it('names the entry in the confirm button', () => {
    renderPanel();
    fireEvent.click(button('Algebra entfernen'));

    expect(button('Algebra löschen')).toHaveTextContent('Löschen');
    expect(button('Abbrechen')).toBeInTheDocument();
    fireEvent.click(button('Algebra löschen'));
    expect(titles()).toHaveLength(0);
  });
});
