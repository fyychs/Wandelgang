/**
 * Settings "Keeping data stored" row (S16): reflects the real persistence state, offers the
 * request action while it is off, and explains the iOS seven-day rule for browser tabs.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataAndAboutTab } from '../../packages/web/src/features/settings/SettingsDataTab.tsx';
import { useStudyStore } from '../../packages/web/src/store/studyStore.ts';

function mockStorageApi(value: { persisted?: () => Promise<boolean>; persist?: () => Promise<boolean> } | undefined): void {
  Object.defineProperty(window.navigator, 'storage', { value, configurable: true });
}

function mockMatchMedia(matches: boolean): void {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches }) as MediaQueryList)
  );
}

describe('Settings storage persistence row', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('offline')))
    );
    mockMatchMedia(false);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    mockStorageApi(undefined);
    useStudyStore.getState().resetStudyData();
  });

  it('shows the On state without an action when storage is already persistent', async () => {
    mockStorageApi({ persisted: () => Promise.resolve(true) });
    render(<DataAndAboutTab />);

    await waitFor(() => {
      expect(screen.getByText('On. Your data stays on this device even when the browser runs low on space.')).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: 'Keep data stored' })).toBeNull();
    expect(screen.getByText(/Browsers can also delete the data of websites/)).toBeInTheDocument();
  });

  it('offers the request action while storage is best-effort and applies the result', async () => {
    mockStorageApi({ persisted: () => Promise.resolve(false), persist: () => Promise.resolve(true) });
    render(<DataAndAboutTab />);

    await waitFor(() => {
      expect(screen.getByText('Off. The browser can clear stored data when it runs low on space.')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Keep data stored' }));

    await waitFor(() => {
      expect(screen.getByText('On. Your data stays on this device even when the browser runs low on space.')).toBeInTheDocument();
    });
  });

  it('explains the installed state instead of the seven-day rule for standalone apps', async () => {
    mockStorageApi({ persisted: () => Promise.resolve(false) });
    mockMatchMedia(true);
    render(<DataAndAboutTab />);

    await waitFor(() => {
      expect(screen.getByText('Installed as an app. Your data is kept even when you do not use it for a while.')).toBeInTheDocument();
    });
    expect(screen.queryByText(/Browsers can also delete the data of websites/)).toBeNull();
  });
});
