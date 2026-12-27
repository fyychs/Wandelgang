/**
 * GradesPanel tests (S2, S12): inline form validation, ECTS/GPA summary rendering, module
 * lifecycle, ungraded passes, and the device-local JSON backup round-trip.
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GradesPanel } from '../../packages/web/src/features/timeline/GradesPanel.tsx';
import { useStudyStore } from '../../packages/web/src/store/studyStore.ts';

vi.mock('../../packages/web/src/features/timeline/downloadFile.ts', () => ({
  downloadTextFile: vi.fn(),
}));

import { downloadTextFile } from '../../packages/web/src/features/timeline/downloadFile.ts';

function submitModule() {
  fireEvent.click(screen.getByRole('button', { name: 'Add module' }));
}

function fillGradesForm(title: string, semester: string, ects: string, grade: string) {
  fireEvent.change(screen.getByLabelText('Module title'), { target: { value: title } });
  fireEvent.change(screen.getByLabelText('Semester'), { target: { value: semester } });
  fireEvent.change(screen.getByLabelText('ECTS'), { target: { value: ects } });
  fireEvent.change(screen.getByLabelText('Grade (1.0 – 5.0)'), { target: { value: grade } });
}

describe('GradesPanel form validation', () => {
  beforeEach(() => {
    useStudyStore.getState().resetStudyData();
    render(<GradesPanel />);
  });

  it('requires a module title and semester', () => {
    fillGradesForm('   ', '  ', '6', '1.7');
    submitModule();
    expect(screen.getByText('Enter a module title and semester.')).toBeInTheDocument();
    expect(useStudyStore.getState().grades).toHaveLength(0);
  });

  it('rejects empty ECTS and grade values inline', () => {
    fillGradesForm('Algorithms', 'WS 2026/27', '', '1.7');
    submitModule();
    expect(screen.getByText('ECTS credits must be between 0.5 and 60.')).toBeInTheDocument();

    fillGradesForm('Algorithms', 'WS 2026/27', '6', '');
    submitModule();
    expect(screen.getByText('Grade must be between 1.0 and 5.0.')).toBeInTheDocument();
    expect(useStudyStore.getState().grades).toHaveLength(0);
  });

  it('saves decimal ECTS and grade values', () => {
    fillGradesForm('Algorithms', 'WS 2026/27', '7.5', '2.3');
    submitModule();
    expect(useStudyStore.getState().grades).toHaveLength(1);
    expect(useStudyStore.getState().grades[0]?.ects).toBe(7.5);
    expect(useStudyStore.getState().grades[0]?.grade).toBe(2.3);
  });

  it('adds ungraded passes without a grade value', () => {
    fillGradesForm('Seminar', 'WS 2026/27', '3', '1.7');
    fireEvent.click(screen.getByLabelText(/Ungraded pass/));
    submitModule();
    expect(useStudyStore.getState().grades).toHaveLength(1);
    expect(useStudyStore.getState().grades[0]?.grade).toBeNull();
    expect(useStudyStore.getState().grades[0]?.passed).toBe(true);
  });
});

describe('GradesPanel summary and module list', () => {
  beforeEach(() => {
    useStudyStore.getState().resetStudyData();
    render(<GradesPanel />);
  });

  it('computes the ECTS-weighted average and progress from stored modules', () => {
    fillGradesForm('Algorithms', 'WS 2026/27', '6', '1.0');
    submitModule();
    fillGradesForm('Databases', 'WS 2026/27', '6', '3.0');
    submitModule();

    expect(screen.getByText('2.00')).toBeInTheDocument();
    expect(screen.getByText('12 / 180')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Recorded modules' })).toBeInTheDocument();
    expect(screen.getByText('7% of target ECTS')).toBeInTheDocument();
  });

  it('sets the ECTS target in the app’s own select', () => {
    const field = screen.getByRole('combobox', { name: 'Target ECTS' });
    expect(field).toHaveTextContent('180 ECTS');
    fireEvent.click(field);
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: '240 ECTS' }));
    expect(useStudyStore.getState().targetEcts).toBe(240);
    expect(screen.getByText('0 / 240')).toBeInTheDocument();
  });

  it('lists a target from a backup that is none of the usual ones', () => {
    act(() => useStudyStore.getState().setTargetEcts(210));
    const field = screen.getByRole('combobox', { name: 'Target ECTS' });
    expect(field).toHaveTextContent('210 ECTS');
    fireEvent.click(field);
    expect(within(screen.getByRole('listbox')).getAllByRole('option')).toHaveLength(5);
  });

  it('removes a recorded module', () => {
    fillGradesForm('Algorithms', 'WS 2026/27', '6', '1.0');
    submitModule();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Algorithms' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete Algorithms' }));
    expect(useStudyStore.getState().grades).toHaveLength(0);
  });

  it('exports a JSON backup and imports it back', async () => {
    fillGradesForm('Algorithms', 'WS 2026/27', '6', '1.0');
    submitModule();
    fireEvent.click(screen.getByRole('button', { name: 'Export JSON' }));
    expect(downloadTextFile).toHaveBeenCalledTimes(1);

    const payload = useStudyStore.getState().exportBackupJson();
    useStudyStore.getState().resetStudyData();
    const file = new File([payload], 'backup.json', { type: 'application/json' });
    fireEvent.change(screen.getByLabelText('Import study backup JSON'), { target: { files: [file] } });

    await waitFor(() => {
      expect(useStudyStore.getState().grades).toHaveLength(1);
    });
    expect(screen.getByText('Imported 1 modules and 0 schedule items.')).toBeInTheDocument();
  });

  it('rejects an invalid backup file inline', async () => {
    const file = new File(['{not json'], 'backup.json', { type: 'application/json' });
    fireEvent.change(screen.getByLabelText('Import study backup JSON'), { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByText('The selected file is not a valid Wandelgang study backup.')).toBeInTheDocument();
    });
  });
});
