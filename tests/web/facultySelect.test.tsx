/** The faculty field in Settings is the app's own select (AMSY 5a); its choice is kept on this device. */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SettingsView } from '../../packages/web/src/features/settings/SettingsView.tsx';
import { DEFAULT_PREFERENCES, usePreferencesStore } from '../../packages/web/src/store/preferencesStore.ts';

function choose(name: RegExp | string) {
  fireEvent.click(screen.getByRole('combobox', { name: 'LMU faculty' }));
  fireEvent.click(within(screen.getByRole('listbox', { name: 'LMU faculty' })).getByRole('option', { name }));
}

describe('LMU faculty field', () => {
  beforeEach(() => {
    usePreferencesStore.setState(DEFAULT_PREFERENCES);
    render(<SettingsView />);
    fireEvent.click(screen.getByRole('tab', { name: 'Dining and study' }));
  });

  afterEach(() => {
    usePreferencesStore.setState(DEFAULT_PREFERENCES);
  });

  it('starts unselected, saves a chosen faculty, and clears it with "Not selected"', () => {
    const field = screen.getByRole('combobox', { name: 'LMU faculty' });
    expect(field).toHaveTextContent('Not selected');

    choose(/Mathematics/);
    const chosen = usePreferencesStore.getState().facultyId;
    expect(chosen).not.toBeNull();
    expect(field).toHaveTextContent('Mathematics');

    choose('Not selected');
    expect(usePreferencesStore.getState().facultyId).toBeNull();
  });
});
