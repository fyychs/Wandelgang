import { afterEach, describe, expect, it, vi } from 'vitest';
import type Database from 'better-sqlite3';
import { SOURCE_CODE_URL } from '@wandelgang/shared';
import { openDatabase } from '../../packages/server/src/db/database.ts';
import { getSyncStatuses } from '../../packages/server/src/db/cacheRepo.ts';
import { createHttpFetcher, type HttpFetcher } from '../../packages/server/src/fetchers/httpClient.ts';
import { createCatalogStore } from '../../packages/server/src/catalog/catalogLoader.ts';
import { createSyncService } from '../../packages/server/src/fetchers/syncService.ts';
import { createCachedTranslator } from '../../packages/server/src/fetchers/translator.ts';

describe('createHttpFetcher', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('handles text, conditional 304/200, JSON, POST JSON, HTTP errors, and network errors cleanly', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('hello world', { status: 200 }))
      .mockResolvedValueOnce(new Response('not found', { status: 404 }))
      .mockRejectedValueOnce(new Error('ECONNRESET'))
      .mockResolvedValueOnce(new Response(null, { status: 304 }))
      .mockResolvedValueOnce(
        new Response('<html>ok</html>', {
          status: 200,
          headers: { etag: '"e1"', 'last-modified': 'Mon, 30 Nov 2026 09:00:00 GMT' },
        })
      )
      .mockResolvedValueOnce(new Response('server down', { status: 503 }))
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }))
      .mockResolvedValueOnce(new Response('{bad json', { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ hits: [] }), { status: 200 }));

    const fetcher = createHttpFetcher(5_000);

    expect(await fetcher.getText('https://example.org/a')).toEqual({ ok: true, data: 'hello world' });
    expect(await fetcher.getText('https://example.org/b')).toMatchObject({ ok: false });
    expect(await fetcher.getText('https://example.org/c')).toMatchObject({ ok: false });

    expect(
      await fetcher.getTextConditional('https://example.org/d', { etag: '"e1"', lastModified: 'Mon, 30 Nov 2026 09:00:00 GMT' })
    ).toEqual({ ok: true, status: 'not_modified' });

    expect(await fetcher.getTextConditional('https://example.org/e')).toEqual({
      ok: true,
      status: 'ok',
      data: '<html>ok</html>',
      etag: '"e1"',
      lastModified: 'Mon, 30 Nov 2026 09:00:00 GMT',
    });

    expect(await fetcher.getTextConditional('https://example.org/f')).toMatchObject({ ok: false });
    expect(await fetcher.getTextConditional('https://example.org/g')).toMatchObject({ ok: false });

    expect(await fetcher.getJson('https://example.org/h')).toEqual({ ok: true, data: { ok: true } });
    expect(await fetcher.getJson('https://example.org/i')).toMatchObject({ ok: false });
    expect(await fetcher.postJson('https://example.org/j', { q: 'test' })).toEqual({ ok: true, data: { hits: [] } });

    expect(fetchSpy).toHaveBeenCalledTimes(10);
  });

  it('posts JSON and returns the raw answer text for streamed answers', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('data: [DONE]\n\n', { status: 200 }));

    const result = await createHttpFetcher(5_000).postText('https://example.org/stream', { stream: true }, { Accept: 'text/event-stream' });

    expect(result).toEqual({ ok: true, data: 'data: [DONE]\n\n' });
    const init = fetchSpy.mock.calls[0]?.[1];
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe('{"stream":true}');
    expect((init?.headers as Record<string, string>)['Accept']).toBe('text/event-stream');
  });

  it('names the app version and its source code URL in the User-Agent so upstream operators can reach us', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('ok', { status: 200 }));

    await createHttpFetcher(5_000).getText('https://example.org/ua');

    const headers = fetchSpy.mock.calls[0]?.[1]?.headers as Record<string, string>;
    expect(headers['User-Agent']).toMatch(new RegExp(`^Wandelgang/\\d+\\.\\d+\\.\\d+ \\(\\+${SOURCE_CODE_URL.replaceAll('.', '\\.')}\\)$`));
  });

  it('follows same-host redirects but rejects cross-host redirects and oversized bodies', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: 'https://example.org/next' } }))
      .mockResolvedValueOnce(new Response('redirected', { status: 200 }))
      .mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: 'https://evil.example/' } }))
      .mockResolvedValueOnce(new Response('small', { status: 200, headers: { 'content-length': String(6 * 1024 * 1024) } }));

    const fetcher = createHttpFetcher(5_000);
    expect(await fetcher.getText('https://example.org/start')).toEqual({ ok: true, data: 'redirected' });
    expect(await fetcher.getText('https://example.org/cross-host')).toMatchObject({ ok: false });
    expect(await fetcher.getText('https://example.org/too-large')).toMatchObject({ ok: false });
  });
});

describe('syncService error resilience and body-hash deduplication', () => {
  const dbs: Database.Database[] = [];

  afterEach(() => {
    while (dbs.length > 0) dbs.pop()?.close();
  });

  it('records per-source failures without crashing when all upstreams fail', async () => {
    const db = openDatabase(':memory:', { seedRoomfinderData: false });
    dbs.push(db);

    const failingFetcher: HttpFetcher = {
      getText: vi.fn(async () => ({ ok: false as const, error: 'upstream timeout' })),
      getTextConditional: vi.fn(async () => ({ ok: false as const, error: 'upstream 503' })),
      getJson: vi.fn(async () => ({ ok: false as const, error: 'upstream 500' })),
      postJson: vi.fn(async () => ({ ok: false as const, error: 'upstream 502' })),
      postText: vi.fn(async () => ({ ok: false as const, error: 'upstream 502' })),
    };

    const syncService = createSyncService({
      db,
      fetcher: failingFetcher,
      translator: createCachedTranslator(db, null),
      refreshIntervalMinutes: 60,
      fetchOnStartup: false,
    });

    const results = await syncService.refreshAll();
    expect(results.mensa.ok).toBe(false);
    expect(results.libraries.ok).toBe(false);
    expect(results.cinema.ok).toBe(false);
    expect(results.sports.ok).toBe(false);
    expect(results.news.ok).toBe(false);

    const statuses = getSyncStatuses(db);
    expect(statuses.every((s) => s.lastError !== null)).toBe(true);

    // Start and stop interval cleanly
    syncService.start();
    syncService.stop();
  });

  it('never runs the same source twice at once, whichever of timer, startup or admin starts it', async () => {
    const db = openDatabase(':memory:', { seedRoomfinderData: false });
    dbs.push(db);

    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const getTextConditional = vi.fn(async () => {
      await gate;
      return { ok: false as const, error: 'upstream 503' };
    });
    const fetcher: HttpFetcher = {
      getText: vi.fn(async () => ({ ok: false as const, error: 'unused' })),
      getTextConditional,
      getJson: vi.fn(async () => ({ ok: false as const, error: 'unused' })),
      postJson: vi.fn(async () => ({ ok: false as const, error: 'unused' })),
      postText: vi.fn(async () => ({ ok: false as const, error: 'unused' })),
    };
    const syncService = createSyncService({
      db,
      fetcher,
      translator: createCachedTranslator(db, null),
      refreshIntervalMinutes: 0,
      fetchOnStartup: false,
      catalogStore: createCatalogStore(),
    });

    const libraryUrl = 'https://www.ub.lmu.de/de/standorte/regulaere-oeffnungszeiten.html';
    const libraryCalls = () => getTextConditional.mock.calls.filter((call) => (call as unknown[])[0] === libraryUrl).length;

    const first = syncService.refreshSource('libraries');
    const second = syncService.refreshSource('libraries');
    const all = syncService.refreshAll();
    expect(second).toBe(first);
    release();
    await Promise.all([first, second, all]);
    expect(libraryCalls()).toBe(1);

    // Once the run has finished, the next one starts normally
    await syncService.refreshSource('libraries');
    expect(libraryCalls()).toBe(2);
  });

  it('skips re-parsing when upstream returns 200 with identical body hash', async () => {
    const db = openDatabase(':memory:', { seedRoomfinderData: false });
    dbs.push(db);

    const html = '<table><tr><td>Fachbibliothek Historicum</td><td>Montag – Freitag 8 – 21 Uhr</td></tr></table>';
    const fetcher: HttpFetcher = {
      getText: vi.fn(async () => ({ ok: false as const, error: 'unused' })),
      getTextConditional: vi.fn(async () => ({
        ok: true as const,
        status: 'ok' as const,
        data: html,
        etag: null,
        lastModified: null,
      })),
      getJson: vi.fn(async () => ({ ok: false as const, error: 'unused' })),
      postJson: vi.fn(async () => ({ ok: false as const, error: 'unused' })),
      postText: vi.fn(async () => ({ ok: false as const, error: 'unused' })),
    };

    const syncService = createSyncService({
      db,
      fetcher,
      translator: createCachedTranslator(db, null),
      refreshIntervalMinutes: 0,
      fetchOnStartup: false,
    });

    const first = await syncService.refreshSource('libraries');
    const second = await syncService.refreshSource('libraries');
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(second.itemCount).toBe(first.itemCount);
  });
});
