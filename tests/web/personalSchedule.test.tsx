/**
 * Personal schedule panel form validation (S2, S12): inline errors instead of throws for a missing
 * date, an end time before the start time, and entries the store rejects.
 */
import { render, screen, fireEvent } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PersonalSchedulePanel } from '../../packages/web/src/features/timeline/PersonalSchedulePanel.tsx';
import { useStudyStore } from '../../packages/web/src/store/studyStore.ts';

function submitScheduleForm() {
  fireEvent.click(screen.getByRole('button', { name: 'Add to schedule' }));
}

function fillField(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe('PersonalSchedulePanel validation', () => {
  beforeEach(() => {
    useStudyStore.getState().resetStudyData();
  });

  it('shows an inline error when the title is missing and saves nothing', () => {
    render(<PersonalSchedulePanel onNavigate={vi.fn()} />);
    fillField('Title', '   ');
    submitScheduleForm();

    expect(screen.getByText('Enter a course or event title.')).toBeInTheDocument();
    expect(useStudyStore.getState().events).toHaveLength(0);
  });

  it('shows an inline error when the date is cleared', () => {
    render(<PersonalSchedulePanel onNavigate={vi.fn()} />);
    fillField('Title', 'Linear Algebra II');
    fillField('Date', '');
    submitScheduleForm();

    expect(screen.getByText('Choose a date.')).toBeInTheDocument();
    expect(useStudyStore.getState().events).toHaveLength(0);
  });

  it('shows an inline error when the end time is not after the start time', () => {
    render(<PersonalSchedulePanel onNavigate={vi.fn()} />);
    fillField('Title', 'Linear Algebra II');
    fillField('Start time', '11:45');
    fillField('End time', '10:15');
    submitScheduleForm();

    expect(screen.getByText('The end time must be after the start time.')).toBeInTheDocument();
    expect(useStudyStore.getState().events).toHaveLength(0);
  });

  it('saves a valid entry, clears the form, and lists it with its room link', () => {
    render(<PersonalSchedulePanel onNavigate={vi.fn()} />);
    fillField('Title', 'Linear Algebra II');
    fillField('Room or building', 'M 118');
    submitScheduleForm();

    expect(useStudyStore.getState().events).toHaveLength(1);
    expect(useStudyStore.getState().events[0]?.location).toBe('M 118');
    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('');
    expect(screen.getByRole('button', { name: 'Find M 118' })).toBeInTheDocument();
    expect(screen.queryByText('Choose a date.')).not.toBeInTheDocument();
  });

  it('navigates to the Roomfinder when the room button is used', () => {
    const onNavigate = vi.fn();
    render(<PersonalSchedulePanel onNavigate={onNavigate} />);
    fillField('Title', 'Linear Algebra II');
    fillField('Room or building', 'M 118');
    submitScheduleForm();

    fireEvent.click(screen.getByRole('button', { name: 'Find M 118' }));
    expect(onNavigate).toHaveBeenCalledWith('rooms', 'M 118');
  });
});
