/**
 * Tests for the shared S48 update notice (AMSY components/Aktualisierung):
 * checks start, reconnect, visibility, periodic polling, lazy-chunk failure triggers, session dismissal,
 * hard reload (SW unregister + cache clear + cache-busting navigation), stable geometry during reload,
 * non-truncating message wrapping, and exit motion.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HealthResponse } from '@wandelgang/shared';
import { AppUpdateNotice } from '../../packages/web/src/components/layout/AppUpdateNotice.tsx';
import { activateLanguage, LanguageRoot } from '../../packages/web/src/i18n/index.ts';
import type { ApiResult } from '../../packages/web/src/lib/apiClient.ts';
import { DISMISSED_UPDATE_KEY, isChunkLoadFailure, performHardReload } from '../../packages/web/src/lib/appUpdate.ts';

function okHealth(version: string): ApiResult<HealthResponse> {
  return {
    ok: true,
    fromCache: false,
    cachedAt: null,
    data: {
      status: 'ok',
      version,
      uptimeSeconds: 10,
      refreshIntervalMinutes: 360,
      sources: [],
      translationCache: { entries: 0, totalHits: 0, configuredModel: null },
    },
  };
}

describe('isChunkLoadFailure', () => {
  it('recognizes dynamic import and chunk load errors across browsers', () => {
    expect(isChunkLoadFailure(new Error('Failed to fetch dynamically imported module: /assets/messages-abc.js'))).toBe(true);
    expect(isChunkLoadFailure(new Error('Importing a module script failed.'))).toBe(true);
    expect(isChunkLoadFailure('ChunkLoadError: loading chunk 42 failed')).toBe(true);
    expect(isChunkLoadFailure({ message: 'Unable to preload CSS for /assets/x.css' })).toBe(true);
    expect(isChunkLoadFailure(new Error('Network timeout'))).toBe(false);
    expect(isChunkLoadFailure(null)).toBe(false);
  });
});

describe('performHardReload', () => {
  const originalLocation = window.location;
  const originalCaches = window.caches;
  const originalSwDescriptor = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');

  beforeEach(() => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        href: 'https://example.org/mensa?q=test',
        replace: vi.fn(),
        reload: vi.fn(),
      },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
    Object.defineProperty(window, 'caches', { configurable: true, value: originalCaches });
    if (originalSwDescriptor) {
      Object.defineProperty(navigator, 'serviceWorker', originalSwDescriptor);
    } else {
      Reflect.deleteProperty(navigator, 'serviceWorker');
    }
  });

  it('unregisters service workers, deletes all caches, and navigates with a fresh query parameter', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));
    const unregister = vi.fn().mockResolvedValue(true);
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { getRegistrations: vi.fn().mockResolvedValue([{ unregister }]) },
    });
    const deleteCache = vi.fn().mockResolvedValue(true);
    Object.defineProperty(window, 'caches', {
      configurable: true,
      value: {
        keys: vi.fn().mockResolvedValue(['wandelgang-a', 'wandelgang-b']),
        delete: deleteCache,
      },
    });

    await performHardReload();

    expect(unregister).toHaveBeenCalledTimes(1);
    expect(deleteCache).toHaveBeenCalledWith('wandelgang-a');
    expect(deleteCache).toHaveBeenCalledWith('wandelgang-b');
    const replaceMock = vi.mocked(window.location.replace);
    expect(replaceMock).toHaveBeenCalledTimes(1);
    expect(replaceMock.mock.calls[0]?.[0]).toMatch(/^https:\/\/example\.org\/mensa\?q=test&_v=\d+$/);
  });

  it('keeps the worker and its cache when the server cannot be reached', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    const unregister = vi.fn().mockResolvedValue(true);
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { getRegistrations: vi.fn().mockResolvedValue([{ unregister }]) },
    });
    const deleteCache = vi.fn().mockResolvedValue(true);
    Object.defineProperty(window, 'caches', {
      configurable: true,
      value: { keys: vi.fn().mockResolvedValue(['wandelgang-a']), delete: deleteCache },
    });

    await expect(performHardReload()).resolves.toBe(false);

    expect(unregister).not.toHaveBeenCalled();
    expect(deleteCache).not.toHaveBeenCalled();
    expect(vi.mocked(window.location.replace)).not.toHaveBeenCalled();
  });
});

describe('AppUpdateNotice (S48)', () => {
  beforeEach(async () => {
    sessionStorage.clear();
    await activateLanguage('en');
  });

  afterEach(() => {
    sessionStorage.clear();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('stays hidden when the server runs the same or an older version', async () => {
    const checkHealth = vi.fn().mockResolvedValueOnce(okHealth('0.1.17')).mockResolvedValueOnce(okHealth('0.1.16'));

    const { rerender } = render(
      <LanguageRoot>
        <AppUpdateNotice clientVersion="0.1.17" checkHealth={checkHealth} intervalMs={0} />
      </LanguageRoot>
    );
    await waitFor(() => expect(checkHealth).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    window.dispatchEvent(new Event('online'));
    await waitFor(() => expect(checkHealth).toHaveBeenCalledTimes(2));
    rerender(
      <LanguageRoot>
        <AppUpdateNotice clientVersion="0.1.17" checkHealth={checkHealth} intervalMs={0} />
      </LanguageRoot>
    );
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows the bottom update notice when the server runs a strictly newer version and never truncates it', async () => {
    const checkHealth = vi.fn().mockResolvedValue(okHealth('0.1.18'));

    render(
      <LanguageRoot>
        <AppUpdateNotice clientVersion="0.1.17" checkHealth={checkHealth} intervalMs={0} />
      </LanguageRoot>
    );

    const status = await screen.findByRole('status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    const text = screen.getByText('Update available (v0.1.18)');
    expect(text).toBeInTheDocument();
    expect(text.className).not.toContain('truncate');
    expect(text.className).not.toContain('whitespace-nowrap');
    expect(text.className).toContain('min-w-0');
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeInTheDocument();
  });

  it('renders the German AMSY wording without truncating the version', async () => {
    await activateLanguage('de');
    const checkHealth = vi.fn().mockResolvedValue(okHealth('0.1.18'));

    render(
      <LanguageRoot>
        <AppUpdateNotice clientVersion="0.1.17" checkHealth={checkHealth} intervalMs={0} />
      </LanguageRoot>
    );

    expect(await screen.findByText('Update verfügbar (v0.1.18)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Neu laden' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Schließen' })).toBeInTheDocument();
  });

  it('keeps the Reload label unchanged, disables the button, and spins the icon while reloading (AMSY 1.2.2)', async () => {
    let resolveReload: ((left: boolean) => void) | undefined;
    const reloadPage = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveReload = resolve;
        })
    );
    const checkHealth = vi.fn().mockResolvedValue(okHealth('0.1.18'));

    render(
      <LanguageRoot>
        <AppUpdateNotice clientVersion="0.1.17" checkHealth={checkHealth} reloadPage={reloadPage} intervalMs={0} />
      </LanguageRoot>
    );

    const reloadBtn = await screen.findByRole('button', { name: 'Reload' });
    fireEvent.click(reloadBtn);

    expect(reloadPage).toHaveBeenCalledTimes(1);
    expect(reloadBtn).toBeDisabled();
    expect(reloadBtn.textContent).toBe('Reload');
    expect(document.querySelector('.animate-spin')).not.toBeNull();
    resolveReload?.(true);
  });

  it('can be tried again when Reload found no server', async () => {
    const reloadPage = vi.fn().mockResolvedValue(false);
    const checkHealth = vi.fn().mockResolvedValue(okHealth('0.1.18'));

    render(
      <LanguageRoot>
        <AppUpdateNotice clientVersion="0.1.17" checkHealth={checkHealth} reloadPage={reloadPage} intervalMs={0} />
      </LanguageRoot>
    );

    const reloadBtn = await screen.findByRole('button', { name: 'Reload' });
    fireEvent.click(reloadBtn);
    await waitFor(() => expect(reloadBtn).toBeEnabled());
    expect(reloadPage).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.animate-spin')).toBeNull();
  });

  it('animates out on dismiss, stays hidden for that version in this session, and reappears for a newer version', async () => {
    const checkHealth = vi
      .fn()
      .mockResolvedValueOnce(okHealth('0.1.18'))
      .mockResolvedValueOnce(okHealth('0.1.18'))
      .mockResolvedValueOnce(okHealth('0.1.19'));

    render(
      <LanguageRoot>
        <AppUpdateNotice clientVersion="0.1.17" checkHealth={checkHealth} intervalMs={0} />
      </LanguageRoot>
    );

    const status = await screen.findByRole('status');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));

    expect(sessionStorage.getItem(DISMISSED_UPDATE_KEY)).toBe('0.1.18');
    expect(status).toHaveClass('motion-toast-out');

    // jsdom lacks AnimationEvent; React listens for webkitAnimationEnd there.
    fireEvent(status, new Event('webkitAnimationEnd', { bubbles: true }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    // Same version on reconnect stays suppressed during this session.
    window.dispatchEvent(new Event('online'));
    await waitFor(() => expect(checkHealth).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    // A strictly newer version appears immediately.
    window.dispatchEvent(new Event('online'));
    expect(await screen.findByText('Update available (v0.1.19)')).toBeInTheDocument();
  });

  it('re-checks on reconnect, visibility change, vite:preloadError, and chunk load failures', async () => {
    const checkHealth = vi
      .fn()
      .mockResolvedValueOnce(okHealth('0.1.17'))
      .mockResolvedValueOnce(okHealth('0.1.17'))
      .mockResolvedValueOnce(okHealth('0.1.17'))
      .mockResolvedValueOnce(okHealth('0.1.18'));

    render(
      <LanguageRoot>
        <AppUpdateNotice clientVersion="0.1.17" checkHealth={checkHealth} intervalMs={0} />
      </LanguageRoot>
    );

    await waitFor(() => expect(checkHealth).toHaveBeenCalledTimes(1));

    // Reconnect check
    window.dispatchEvent(new Event('online'));
    await waitFor(() => expect(checkHealth).toHaveBeenCalledTimes(2));

    // Tab becomes visible again
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(checkHealth).toHaveBeenCalledTimes(3));

    // Missing lazy chunk (vite:preloadError) reveals the newly deployed version
    const preloadEvent = new Event('vite:preloadError', { cancelable: true });
    window.dispatchEvent(preloadEvent);
    expect(preloadEvent.defaultPrevented).toBe(true);
    expect(await screen.findByText('Update available (v0.1.18)')).toBeInTheDocument();
  });

  it('re-checks when a dynamic import rejects with a chunk load error', async () => {
    const checkHealth = vi.fn().mockResolvedValueOnce(okHealth('0.1.17')).mockResolvedValueOnce(okHealth('0.1.18'));

    render(
      <LanguageRoot>
        <AppUpdateNotice clientVersion="0.1.17" checkHealth={checkHealth} intervalMs={0} />
      </LanguageRoot>
    );

    await waitFor(() => expect(checkHealth).toHaveBeenCalledTimes(1));

    const rejection = new Event('unhandledrejection') as PromiseRejectionEvent;
    Object.defineProperty(rejection, 'reason', {
      value: new Error('Failed to fetch dynamically imported module: /assets/messages-old.js'),
    });
    window.dispatchEvent(rejection);

    expect(await screen.findByText('Update available (v0.1.18)')).toBeInTheDocument();
  });

  it('checks periodically while a PWA tab stays open and visible', async () => {
    vi.useFakeTimers();
    const checkHealth = vi.fn().mockResolvedValueOnce(okHealth('0.1.17')).mockResolvedValueOnce(okHealth('0.1.18'));

    render(
      <LanguageRoot>
        <AppUpdateNotice clientVersion="0.1.17" checkHealth={checkHealth} intervalMs={60_000} />
      </LanguageRoot>
    );

    await act(async () => {
      await Promise.resolve();
    });
    expect(checkHealth).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(checkHealth).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Update available (v0.1.18)')).toBeInTheDocument();
  });
});
