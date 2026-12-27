/**
 * A feed page is read on a thread of its own: the thread that answers requests parses none, keeps turning while a page is
 * slow, and a page that took more than 2 s is logged.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SyncSourceName } from '@wandelgang/shared';
import { openDatabase } from '../../packages/server/src/db/database.ts';
import { readPage, SLOW_PAGE_MS } from '../../packages/server/src/fetchers/pageTime.ts';
import { healthyUpstreams, mensaPage, SLOW_TO_PARSE, syncServiceFor, TU_HOME } from './syncStubs.ts';

const order: string[] = [];

// Every parser records when it reads on this thread, and then reads as before. The page thread loads its own copies
vi.mock('../../packages/server/src/fetchers/mensaParser.ts', async (original) => {
  const module = await original<typeof import('../../packages/server/src/fetchers/mensaParser.ts')>();
  return {
    ...module,
    parseStudentenwerkHtml: (...args: Parameters<typeof module.parseStudentenwerkHtml>) => (
      order.push('mensa page'),
      module.parseStudentenwerkHtml(...args)
    ),
  };
});
vi.mock('../../packages/server/src/fetchers/libraryParser.ts', async (original) => {
  const module = await original<typeof import('../../packages/server/src/fetchers/libraryParser.ts')>();
  return {
    ...module,
    parseUbOpeningHoursHtml: (...args: Parameters<typeof module.parseUbOpeningHoursHtml>) => (
      order.push('libraries page'),
      module.parseUbOpeningHoursHtml(...args)
    ),
  };
});
vi.mock('../../packages/server/src/fetchers/sportsParser.ts', async (original) => {
  const module = await original<typeof import('../../packages/server/src/fetchers/sportsParser.ts')>();
  return {
    ...module,
    parseZhsMultiSearchResponse: (...args: Parameters<typeof module.parseZhsMultiSearchResponse>) => (
      order.push('sports page'),
      module.parseZhsMultiSearchResponse(...args)
    ),
  };
});
vi.mock('../../packages/server/src/fetchers/cinemaParser.ts', async (original) => {
  const module = await original<typeof import('../../packages/server/src/fetchers/cinemaParser.ts')>();
  return {
    ...module,
    parseUkinoHtml: (...args: Parameters<typeof module.parseUkinoHtml>) => (order.push('cinema page'), module.parseUkinoHtml(...args)),
  };
});

afterEach(() => {
  order.length = 0;
  vi.restoreAllMocks();
});

/** The longest this thread's event loop went without a turn while `running` was under way, in ms. */
async function longestPause(running: Promise<unknown>): Promise<number> {
  let last = performance.now();
  let longest = 0;
  const turn = () => {
    const now = performance.now();
    longest = Math.max(longest, now - last);
    last = now;
  };
  const ticking = setInterval(turn, 20);
  await running;
  clearInterval(ticking);
  // A pause that ended together with the run has had no tick yet
  turn();
  return longest;
}

describe('reading a feed page', () => {
  it.each<SyncSourceName>(['mensa', 'libraries', 'cinema', 'sports'])(
    'parses nothing on the thread that answers requests in a run of %s',
    async (source) => {
      vi.spyOn(console, 'log').mockImplementation(() => undefined);
      const db = openDatabase(':memory:', { seedRoomfinderData: false });
      const run = syncServiceFor(db, healthyUpstreams()).refreshSource(source);
      setImmediate(() => order.push('waiting request'));
      expect(await run).toMatchObject({ ok: true });
      db.close();
      expect(order).toEqual(['waiting request']);
    }
  );

  it('keeps this thread turning while a page that is slow to parse is read', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const db = openDatabase(':memory:', { seedRoomfinderData: false });
    const sync = syncServiceFor(db, { ...healthyUpstreams(), mensa: mensaPage('Linsen') + SLOW_TO_PARSE });
    // Parsed on this thread, the page holds it for 6 s and more; the slack is for a loaded machine
    expect(await longestPause(sync.refreshSource('mensa'))).toBeLessThan(2000);
    db.close();
  }, 60_000);

  it(`logs a page that took more than ${SLOW_PAGE_MS} ms to read`, async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(performance, 'now')
      .mockReturnValueOnce(1000)
      .mockReturnValueOnce(1000 + SLOW_PAGE_MS + 345);
    expect(await readPage('tuHome', { html: TU_HOME })).toEqual({ ok: true, value: '/program/ss2099/' });
    expect(warned).toHaveBeenCalledWith(`Sync of cinema: one page took ${SLOW_PAGE_MS + 345} ms to read`);
  });

  it('logs nothing for a page read in time', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(performance, 'now')
      .mockReturnValueOnce(1000)
      .mockReturnValueOnce(1000 + SLOW_PAGE_MS);
    await readPage('tuHome', { html: TU_HOME });
    expect(warned).not.toHaveBeenCalled();
  });
});
