/** A page that lost the frame its parser reads keeps the stored entries; a page that is merely empty replaces them. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type Database from 'better-sqlite3';
import type { SyncSourceName } from '@wandelgang/shared';
import {
  getAllCanteenMenus,
  getAllCinemaScreenings,
  getAllLibraries,
  getAllNewsArticles,
  getAllSportCourses,
  getSyncStatuses,
} from '../../packages/server/src/db/cacheRepo.ts';
import { openDatabase } from '../../packages/server/src/db/database.ts';
import { MAX_PAGE_BYTES, MAX_PAGE_TAGS } from '../../packages/server/src/fetchers/answerChecks.ts';
import {
  healthyUpstreams,
  hmPage,
  hoursPage,
  mensaPage,
  newsAnswer,
  sportsAnswer,
  syncServiceFor,
  TU_HOME,
  tuPage,
  ukinoPage,
  type Upstreams,
} from './syncStubs.ts';

const dbs: Database.Database[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  while (dbs.length > 0) dbs.pop()?.close();
});

/** A run over healthy upstreams, then one after `change`, on the same database. */
async function runThenChange(source: SyncSourceName, change: Partial<Upstreams>, start: Partial<Upstreams> = {}) {
  const db = openDatabase(':memory:', { seedRoomfinderData: false });
  dbs.push(db);
  const upstreams = { ...healthyUpstreams(), ...start };
  const sync = syncServiceFor(db, upstreams);
  await sync.refreshSource(source);
  const lastSuccessAt = getSyncStatuses(db).find((status) => status.source === source)?.lastSuccessAt;
  await new Promise((resolve) => setTimeout(resolve, 5));
  Object.assign(upstreams, change);
  const second = await sync.refreshSource(source);
  const status = getSyncStatuses(db).find((entry) => entry.source === source);
  return { db, sync, second, status, lastSuccessAt };
}

const dishTitles = (db: Database.Database) =>
  [...getAllCanteenMenus(db).values()].flat().flatMap((menu) => menu.dishes.map((dish) => dish.title));
const films = (db: Database.Database) =>
  getAllCinemaScreenings(db)
    .map((screening) => screening.title)
    .sort((a, b) => a.localeCompare(b));
const hours = (db: Database.Database) => getAllLibraries(db).find((library) => library.name.includes('Historicum'))?.rawHoursText;

describe('a canteen page', () => {
  it.each([
    ['its days and no dishes', mensaPage()],
    ['its schedule and no days', '<div class="c-schedule"><p>Geschlossen vom 24.12. bis 06.01.</p></div>'],
  ])('with %s is a closed week: the menus are cleared and the run succeeds', async (_name, mensa) => {
    const { db, second, status } = await runThenChange('mensa', { mensa });
    expect(second).toEqual({ ok: true, itemCount: 0, error: null });
    expect(dishTitles(db)).toEqual([]);
    expect(status?.lastError).toBeNull();
  });

  it.each([
    ['has no schedule', '<h1>Wartungsarbeiten</h1>'],
    ['holds dishes that cannot be read', mensaPage('Linsen').replace('c-menu-dish__title', 'c-dish__name')],
  ])('that %s keeps the old menus and records a failure until it can be read', async (_name, mensa) => {
    const { db, sync, second, status, lastSuccessAt } = await runThenChange('mensa', { mensa });
    expect(second).toEqual({ ok: false, itemCount: 0, error: 'No entries found' });
    expect(dishTitles(db)).toEqual(['Linsen']);
    expect(status).toMatchObject({ lastError: 'No entries found', lastSuccessAt });
    // The page was not marked as seen: the same page is rejected again instead of counting as unchanged
    expect(await sync.refreshSource('mensa')).toMatchObject({ ok: false });
  });

  it('without its schedule clears menus whose days have all passed, as a closure notice would', async () => {
    const past = mensaPage('Linsen').replace('30.12.2099', '30.12.2000');
    const { db, second, status } = await runThenChange('mensa', { mensa: '<h1>Betriebsferien</h1>' }, { mensa: past });
    expect(second).toEqual({ ok: true, itemCount: 0, error: null });
    expect(dishTitles(db)).toEqual([]);
    expect(status?.lastError).toBeNull();
  });
});

describe('the other feeds', () => {
  it('keeps the live library hours when the page lost its table', async () => {
    const { db, second } = await runThenChange('libraries', { hours: '<p>Die Zeiten stehen jetzt woanders.</p>' });
    expect(second).toMatchObject({ ok: false, error: 'No entries found' });
    expect(hours(db)).toBe('Montag – Freitag 8 – 21 Uhr');
  });

  it.each<[string, unknown]>([
    ['of another shape', { data: [] }],
    ['whose courses cannot be read', { results: [{ hits: [{ id: 1, heading: 'Yoga' }] }] }],
  ])('keeps the sports courses on an answer %s', async (_name, sports) => {
    const { db, second } = await runThenChange('sports', { sports });
    expect(second).toMatchObject({ ok: false, error: 'No entries found' });
    expect(getAllSportCourses(db)).toHaveLength(1);
  });

  it('clears the sports courses when the answer lists none', async () => {
    const { db, second } = await runThenChange('sports', { sports: sportsAnswer() });
    expect(second).toMatchObject({ ok: true, itemCount: 0 });
    expect(getAllSportCourses(db)).toEqual([]);
  });

  it('keeps the news on an answer without its result array', async () => {
    const { db, second } = await runThenChange('news', { news: { message: 'maintenance' } });
    expect(second).toMatchObject({ ok: false, error: 'No entries found' });
    expect(getAllNewsArticles(db)).toHaveLength(1);
  });

  it('clears the news when the result array is empty', async () => {
    const { db, second } = await runThenChange('news', { news: newsAnswer() });
    expect(second).toMatchObject({ ok: true, itemCount: 0 });
    expect(getAllNewsArticles(db)).toEqual([]);
  });
});

describe('the three cinema sites', () => {
  it('replaces the other sites while one that is down keeps its screenings', async () => {
    const { db, second, status, lastSuccessAt } = await runThenChange('cinema', { hm: null, ukino: ukinoPage('19.01.99: Film C') });
    expect(second).toEqual({ ok: false, itemCount: 0, error: 'HTTP 503' });
    expect(films(db)).toEqual(['Dune', 'Film B', 'Film C']);
    expect(status).toMatchObject({ lastError: 'HTTP 503', lastSuccessAt });
  });

  it.each<[string, Partial<Upstreams>, string]>([
    ['U-Kino has no program area', { ukino: '<h1>Wartung</h1>' }, 'U-Kino: No entries found'],
    ['U-Kino lists entries that cannot be read', { ukino: ukinoPage('2.1.99: Film A') }, 'U-Kino: No entries found'],
    ['TU-Film has no program table', { tuProgram: '<h1>Wartung</h1>' }, 'der tu film: No entries found'],
    ['HM Kino shows no card while its film is still to come', { hm: '<h1>Wartung</h1>' }, 'HM Kino: No entries found'],
  ])("keeps a site's screenings when %s", async (_name, change, error) => {
    const { db, second } = await runThenChange('cinema', change);
    expect(second).toMatchObject({ ok: false, error });
    expect(films(db)).toEqual(['Dune', 'Film A', 'Film B']);
  });

  it.each<[string, Partial<Upstreams>, string[]]>([
    ['U-Kino has an empty program', { ukino: '<div id="primary"><p>Programm folgt.</p></div>' }, ['Dune', 'Film B']],
    ['TU-Film has an empty program table', { tuProgram: '<table></table>' }, ['Film A', 'Film B']],
  ])("clears a site's screenings when %s", async (_name, change, expected) => {
    const { db, second } = await runThenChange('cinema', change);
    expect(second).toMatchObject({ ok: true, itemCount: 2 });
    expect(films(db)).toEqual(expected);
  });

  it('clears HM Kino, whose page has no frame to check, once its stored films have passed', async () => {
    const { db, second } = await runThenChange('cinema', { hm: '<h1>Semesterferien</h1>' }, { hm: hmPage('Film B', '13.01.20') });
    expect(second).toMatchObject({ ok: true, itemCount: 2 });
    expect(films(db)).toEqual(['Dune', 'Film A']);
  });

  it("keeps one site's screenings when its page overflows the parser and replaces the others", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const nested = ukinoPage(`${'<b>'.repeat(5000)}x${'</b>'.repeat(5000)}`);
    const { db, second } = await runThenChange('cinema', { ukino: nested, hm: hmPage('Film D') });
    expect(second).toMatchObject({ ok: false, error: 'U-Kino: Maximum call stack size exceeded' });
    expect(films(db)).toEqual(['Dune', 'Film A', 'Film D']);
  });
});

/** The same page with one tag, or one byte, more than a parser is given. */
const overTags = (html: string) => html + '<br>'.repeat(MAX_PAGE_TAGS + 1 - (html.split('<').length - 1));
const overBytes = (html: string) => html + ' '.repeat(MAX_PAGE_BYTES + 1 - Buffer.byteLength(html));

describe.each([
  ['tags', overTags],
  ['bytes', overBytes],
])('a page just over the limit in %s', (_unit, over) => {
  it('is not parsed: the menus stay and the run records it, also the next time', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { db, sync, second } = await runThenChange('mensa', { mensa: over(mensaPage('Neu')) });
    expect(second).toEqual({ ok: false, itemCount: 0, error: 'Page too large' });
    expect(dishTitles(db)).toEqual(['Linsen']);
    expect(await sync.refreshSource('mensa')).toMatchObject({ ok: false, error: 'Page too large' });
    // The log names the size, which the status does not
    const page = over(mensaPage('Neu'));
    const size = `a page of ${Buffer.byteLength(page)} bytes and ${page.split('<').length - 1} tags is over the limit`;
    expect(logged).toHaveBeenCalledWith(expect.stringContaining(`Sync of mensa: ${size}`));
  });

  it('keeps the live library hours', async () => {
    const { db, second } = await runThenChange('libraries', { hours: over(hoursPage('Montag 3 – 4 Uhr')) });
    expect(second).toMatchObject({ ok: false, error: 'Page too large' });
    expect(hours(db)).toBe('Montag – Freitag 8 – 21 Uhr');
  });

  it.each<[string, Partial<Upstreams>, string]>([
    ['U-Kino', { ukino: over(ukinoPage('19.01.99: Neu')) }, 'U-Kino: Page too large'],
    ['the TU-Film homepage', { tuHome: over(TU_HOME), tuProgram: tuPage('Neu') }, 'der tu film: Page too large'],
    ['the TU-Film program', { tuProgram: over(tuPage('Neu')) }, 'der tu film: Page too large'],
    ['HM Kino', { hm: over(hmPage('Neu')) }, 'HM Kino: Page too large'],
  ])('keeps the screenings of %s', async (_site, change, error) => {
    const { db, second } = await runThenChange('cinema', change);
    expect(second).toMatchObject({ ok: false, error });
    expect(films(db)).toEqual(['Dune', 'Film A', 'Film B']);
  });

  it('keeps the sports courses when a description is that large', async () => {
    const sports = { results: [{ hits: [{ id: 1, title: 'Neu', description: over('<p>Kurs</p>') }] }] };
    const { db, second } = await runThenChange('sports', { sports });
    expect(second).toMatchObject({ ok: false, error: 'Page too large' });
    expect(getAllSportCourses(db).map((course) => course.title)).toEqual(['Yoga']);
  });
});

describe('the log of a run', () => {
  it("names the run's largest page beside the limits, once per run", async () => {
    const logged = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const db = openDatabase(':memory:', { seedRoomfinderData: false });
    dbs.push(db);
    const upstreams = healthyUpstreams();
    await syncServiceFor(db, upstreams).refreshSource('mensa');
    const page = upstreams.mensa;
    const line = `Sync of mensa: largest page ${Buffer.byteLength(page)} bytes and ${page.split('<').length - 1} tags (limit ${MAX_PAGE_BYTES} bytes and ${MAX_PAGE_TAGS} tags)`;
    expect(logged.mock.calls.filter(([text]) => String(text).startsWith('Sync of mensa: largest page'))).toEqual([[line]]);
  });
});

describe('a page at the limit', () => {
  it('is parsed', async () => {
    const page = mensaPage('Neu') + '<br>'.repeat(MAX_PAGE_TAGS - (mensaPage('Neu').split('<').length - 1));
    const full = page + ' '.repeat(MAX_PAGE_BYTES - Buffer.byteLength(page));
    const { db, second } = await runThenChange('mensa', { mensa: full });
    expect(second).toMatchObject({ ok: true });
    expect(dishTitles(db)).toEqual(['Neu']);
  });
});
