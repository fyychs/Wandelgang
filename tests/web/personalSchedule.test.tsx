/**
 * Personal schedule panel form validation (S2, S12): inline errors instead of throws for a missing
 * date, an end time before the start time, and entries the store rejects; the app's own select and
 * the typed date and time fields (AMSY 5a).
 */
import { act, render, screen, fireEvent, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PersonalSchedulePanel } from '../../packages/web/src/features/timeline/PersonalSchedulePanel.tsx';
import { activateLanguage } from '../../packages/web/src/i18n/index.ts';
import { useStudyStore } from '../../packages/web/src/store/studyStore.ts';

function submitScheduleForm() {
  fireEvent.click(screen.getByRole('button', { name: 'Add to schedule' }));
}

function fillField(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

/** Types into a field and leaves it, as a person does. */
function typeAndLeave(label: string, value: string) {
  fillField(label, value);
  fireEvent.blur(screen.getByLabelText(label));
}

function fieldValue(label: string): string {
  return (screen.getByLabelText(label) as HTMLInputElement).value;
}

function choose(label: string, option: string) {
  fireEvent.click(screen.getByLabelText(label));
  fireEvent.click(within(screen.getByRole('listbox', { name: label })).getByRole('option', { name: option }));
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

describe('PersonalSchedulePanel typed fields (AMSY 5a)', () => {
  beforeEach(() => {
    useStudyStore.getState().resetStudyData();
    render(<PersonalSchedulePanel onNavigate={vi.fn()} />);
    fillField('Title', 'Linear Algebra II');
  });

  it('uses no native picker and no native select', () => {
    expect(document.querySelector('select, input[type="date"], input[type="time"]')).toBeNull();
    expect(screen.getByLabelText('Date')).toHaveAttribute('placeholder', 'MM/DD/YYYY');
    expect(screen.getByLabelText('Start time')).toHaveAttribute('placeholder', 'HH:MM');
  });

  it('normalizes what was typed on leaving and stores HH:mm and yyyy-mm-dd, off a 15-minute step too', () => {
    typeAndLeave('Date', '3/4/2027');
    typeAndLeave('Start time', '907');
    typeAndLeave('End time', '10');
    expect(fieldValue('Date')).toBe('03/04/2027');
    expect(fieldValue('Start time')).toBe('09:07');
    expect(fieldValue('End time')).toBe('10:00');

    submitScheduleForm();
    expect(useStudyStore.getState().events[0]).toMatchObject({ date: '2027-03-04', startTime: '09:07', endTime: '10:00' });
  });

  it('shows an error under an unreadable field once it is left, and saves nothing until it is fixed', () => {
    fillField('Start time', '25:00');
    expect(screen.queryByText('Enter a time as HH:MM.')).not.toBeInTheDocument();
    fireEvent.blur(screen.getByLabelText('Start time'));
    expect(screen.getByLabelText('Start time')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Start time')).toHaveAccessibleDescription('Enter a time as HH:MM.');
    expect(fieldValue('Start time')).toBe('25:00');

    typeAndLeave('Date', '31.12.2026');
    expect(screen.getByText('Enter a date as MM/DD/YYYY.')).toBeInTheDocument();

    submitScheduleForm();
    expect(useStudyStore.getState().events).toHaveLength(0);

    typeAndLeave('Start time', '9:00');
    typeAndLeave('Date', '12/31/2026');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    submitScheduleForm();
    expect(useStudyStore.getState().events).toHaveLength(1);
  });

  it('shows the error on a try to save even when the field was never left', () => {
    fillField('End time', 'later');
    submitScheduleForm();
    expect(screen.getByText('Enter a time as HH:MM.')).toBeInTheDocument();
    expect(useStudyStore.getState().events).toHaveLength(0);
  });

  it('saves an all-day entry when the start time is emptied', () => {
    typeAndLeave('Start time', '');
    submitScheduleForm();
    expect(useStudyStore.getState().events[0]).toMatchObject({ allDay: true, startTime: null, endTime: null });
  });

  it('steps a time by five minutes with the arrow keys, round midnight', () => {
    const start = screen.getByLabelText('Start time');
    fireEvent.keyDown(start, { key: 'ArrowUp' });
    expect(fieldValue('Start time')).toBe('10:20');
    fireEvent.keyDown(start, { key: 'ArrowDown' });
    fireEvent.keyDown(start, { key: 'ArrowDown' });
    expect(fieldValue('Start time')).toBe('10:10');
    typeAndLeave('Start time', '23:58');
    fireEvent.keyDown(start, { key: 'ArrowUp' });
    expect(fieldValue('Start time')).toBe('00:03');
    // With a modifier the key keeps its meaning in the text
    fireEvent.keyDown(start, { key: 'ArrowUp', shiftKey: true });
    expect(fieldValue('Start time')).toBe('00:03');
  });

  it('saves the type and the weekly day chosen in the select', () => {
    choose('Type', 'Exam');
    choose('Repeat weekly', 'Wednesday');
    expect(screen.getByLabelText('Type')).toHaveTextContent('Exam');
    submitScheduleForm();
    expect(useStudyStore.getState().events[0]).toMatchObject({ kind: 'exam', weeklyDay: 'wed' });
  });
});

describe('PersonalSchedulePanel in German', () => {
  beforeEach(async () => {
    useStudyStore.getState().resetStudyData();
    await act(() => activateLanguage('de'));
  });

  afterEach(async () => {
    await act(() => activateLanguage('en'));
  });

  it('writes and reads the date as TT.MM.JJJJ', () => {
    render(<PersonalSchedulePanel onNavigate={vi.fn()} />);
    fillField('Titel', 'Lineare Algebra II');
    expect(screen.getByLabelText('Datum')).toHaveAttribute('placeholder', 'TT.MM.JJJJ');
    typeAndLeave('Datum', '1.4.2027');
    expect(fieldValue('Datum')).toBe('01.04.2027');
    fireEvent.click(screen.getByRole('button', { name: 'Zum Stundenplan hinzufügen' }));
    expect(useStudyStore.getState().events[0]?.date).toBe('2027-04-01');
  });
});
