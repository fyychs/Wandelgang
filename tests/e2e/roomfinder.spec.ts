import { expect, test, type Page } from '@playwright/test';

/**
 * Roomfinder end-to-end coverage (S2): the search-quality regressions this release fixes —
 * glued and street queries that used to return "cannot be found", ranking that put the wrong
 * building first, and official links that pointed at `bt...` ids (which 404 on the official site).
 * Runs against the built server seeded with the full 21,853-room index and the JSON catalog
 * aliases, so no live LMU dependency is needed.
 */

const OFFICIAL_LINK_RE = /^https:\/\/www\.lmu\.de\/raumfinder\/index\.html#\/building\/bw\d+\/map(?:\?room=[\w-]+)?$/;
const SEARCH_LABEL = 'Search LMU rooms and buildings';
const NOT_FOUND_MESSAGE = 'No buildings or rooms match this search query.';

async function searchFor(page: Page, query: string): Promise<void> {
  await page.getByLabel(SEARCH_LABEL).fill(query);
}

function roomsSection(page: Page) {
  return page.locator('section').filter({ has: page.getByRole('heading', { name: 'Matching rooms' }) });
}

function buildingsSection(page: Page) {
  return page.locator('section').filter({ has: page.getByRole('heading', { name: 'Matching buildings' }) });
}

test.describe('Roomfinder search, ranking, and official links', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/rooms');
    await expect(page.getByRole('heading', { name: 'Roomfinder', level: 1 })).toBeVisible();
  });

  test('finds rooms and buildings for glued, spaced, and street query variants', async ({ page }) => {
    await searchFor(page, 'M118');
    await expect(roomsSection(page).locator('div.motion-row').first()).toContainText('M 118');
    await expect(roomsSection(page).locator('div.motion-row').first()).toContainText('Geschwister-Scholl-Platz 1');

    await searchFor(page, 'Schellingstraße 3');
    await expect(buildingsSection(page).locator('div.motion-row').first()).toContainText('Schellingstr. 03 (S)');

    await searchFor(page, 'Oettingenstr 67');
    await expect(buildingsSection(page).locator('div.motion-row').first()).toContainText('Oettingenstr. 67');

    await searchFor(page, 'Theresienstr 39');
    await expect(buildingsSection(page).locator('div.motion-row').first()).toContainText('Theresienstr. 37, 39, 41');

    await searchFor(page, 'GSP');
    await expect(buildingsSection(page).locator('div.motion-row').first()).toContainText('Geschwister-Scholl-Platz 1');

    await searchFor(page, 'Audimax');
    await expect(buildingsSection(page).locator('div.motion-row').first()).toContainText('Geschwister-Scholl-Platz 1');
    await expect(page.getByText(NOT_FOUND_MESSAGE)).toBeHidden();
  });

  test('ranks exact room-code hits above compact-code hits and shows buildings above rooms', async ({ page }) => {
    await searchFor(page, 'M 118');

    const firstRoom = roomsSection(page).locator('div.motion-row').first();
    await expect(firstRoom).toContainText('M 118');
    await expect(firstRoom).toContainText('Geschwister-Scholl-Platz 1');
    // The differently-coded M 01.018 room may exist in the index but must never outrank M 118.
    await expect(firstRoom).not.toContainText('M 01.018');

    await searchFor(page, 'Schellingstraße 3');
    const buildingsHeading = buildingsSection(page).getByRole('heading', { name: 'Matching buildings' });
    const roomsHeading = roomsSection(page).getByRole('heading', { name: 'Matching rooms' });
    const buildingsBox = await buildingsHeading.boundingBox();
    const roomsBox = await roomsHeading.boundingBox();
    expect(buildingsBox && roomsBox && buildingsBox.y < roomsBox.y).toBe(true);
  });

  test('links to the official Roomfinder with bw building codes, never bt ids', async ({ page }) => {
    await searchFor(page, 'M 118');

    const firstRoom = roomsSection(page).locator('div.motion-row').first();
    await expect(firstRoom.getByRole('link', { name: 'Floor plan' })).toHaveAttribute(
      'href',
      'https://www.lmu.de/raumfinder/index.html#/building/bw0000/map?room=002101224_'
    );

    const floorPlanLinks = page.getByRole('link', { name: 'Floor plan' });
    const linkCount = await floorPlanLinks.count();
    expect(linkCount).toBeGreaterThan(0);
    for (let index = 0; index < linkCount; index += 1) {
      await expect(floorPlanLinks.nth(index)).toHaveAttribute('href', OFFICIAL_LINK_RE);
    }
  });

  test('opens a building detail with floors, rooms, and official link', async ({ page }) => {
    await searchFor(page, 'GSP');
    await buildingsSection(page).locator('div.motion-row').first().getByText('Geschwister-Scholl-Platz 1', { exact: true }).click();

    await expect(page.getByRole('heading', { name: 'Geschwister-Scholl-Platz 1', level: 2 })).toBeVisible();
    await expect(page.getByRole('tablist', { name: 'Building floors' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Official Roomfinder' }).first()).toHaveAttribute('href', OFFICIAL_LINK_RE);

    const firstFloorTab = page.getByRole('tab').first();
    await firstFloorTab.click();
    await expect(page.getByRole('heading', { name: /^Rooms on / })).toBeVisible();
  });

  test('jumps from a room hit to its floor in the building detail', async ({ page }) => {
    await searchFor(page, 'M 118');
    await roomsSection(page).locator('div.motion-row').first().getByText('M 118').click();

    await expect(page.getByRole('heading', { name: 'Geschwister-Scholl-Platz 1', level: 2 })).toBeVisible();
    await expect(page.getByRole('heading', { name: /^Rooms on / })).toBeVisible();
    await expect(page.getByRole('tablist', { name: 'Building floors' }).getByRole('tab', { selected: true })).toBeVisible();
  });

  test('switches to the interactive campus map and degrades gracefully without map tiles', async ({ page }) => {
    await page.route('**/sgx.geodatenzentrum.de/**', (route) => route.abort());
    await page.goto('/rooms');
    await page.getByRole('radio', { name: 'Campus map' }).click();

    const mapRegion = page.getByRole('region', { name: 'Interactive LMU campus map' });
    await expect(mapRegion).toBeVisible();
    await expect(mapRegion).toHaveCSS('touch-action', 'none');
    await expect(page.getByRole('link', { name: '© GeoBasis-DE / BKG' })).toBeVisible();
    await expect(page.getByRole('link', { name: '(2026) CC BY 4.0' })).toBeVisible();

    // With tiles unavailable the pins still render and remain usable (offline fallback).
    const mainBuildingPin = mapRegion.getByRole('button', { name: 'Geschwister-Scholl-Platz 1' }).first();
    await expect(mainBuildingPin).toBeVisible();
    await mainBuildingPin.click();
    await expect(page.getByRole('button', { name: 'Show floors' })).toBeVisible();
    await page.getByRole('button', { name: 'Show floors' }).click();
    await expect(page.getByRole('heading', { name: 'Geschwister-Scholl-Platz 1', level: 2 })).toBeVisible();
  });

  test('scrolls the map area row sideways with a mouse wheel on desktop and offers every area', async ({ page }) => {
    await page.route('**/sgx.geodatenzentrum.de/**', (route) => route.abort());
    await page.goto('/rooms');
    await page.getByRole('radio', { name: 'Campus map' }).click();

    const areas = page.getByRole('radiogroup', { name: 'Map area' });
    await expect(areas.getByRole('radio')).toHaveText([
      'City center',
      'Medicine, city center',
      'Großhadern / Martinsried',
      'English Garden',
      'Schwabing West',
      'Freimann',
      'Oberschleißheim',
      'All buildings',
    ]);
    const scrollLeft = () => areas.evaluate((row) => row.scrollLeft);
    const pageScroll = await page.evaluate(() => window.scrollY);
    expect(await scrollLeft()).toBe(0);
    await areas.hover();
    await page.mouse.wheel(0, 240);
    await expect.poll(scrollLeft).toBeGreaterThan(0);
    expect(await page.evaluate(() => window.scrollY)).toBe(pageScroll);

    await areas.getByRole('radio', { name: 'All buildings' }).click();
    await expect(page.getByText('11x')).toBeVisible();
  });

  test('keeps map and building-list selection in sync with the selected building pinned above the list', async ({ page }) => {
    await page.goto('/rooms');
    await page.getByRole('radio', { name: 'Campus map' }).click();

    const mapRegion = page.getByRole('region', { name: 'Interactive LMU campus map' });
    const buildingsList = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Buildings', exact: true }) });

    // Pin -> list: the selected pin moves into the pinned card above the alphabetical list.
    await mapRegion.getByRole('button', { name: 'Geschwister-Scholl-Platz 1' }).first().click();
    await expect(buildingsList.getByRole('button', { name: 'Show floors' })).toBeVisible();
    await expect(buildingsList.getByRole('button', { name: 'Save Geschwister-Scholl-Platz 1 as favorite' })).toBeVisible();
    await expect(buildingsList).toContainText('Geschwister-Scholl-Platz 1');

    const pinnedBox = await buildingsList.getByRole('button', { name: 'Show floors' }).boundingBox();
    const firstRowBox = await buildingsList.locator('div.motion-row').first().boundingBox();
    expect(pinnedBox && firstRowBox && pinnedBox.y < firstRowBox.y).toBe(true);

    // List -> map: choosing another row selects its pin and pins that building instead.
    await buildingsList.getByRole('button', { name: /^Schellingstr\. 03 \(S\)/ }).click();
    await expect(mapRegion.getByRole('button', { name: 'Schellingstr. 03 (S)' })).toHaveAttribute('aria-pressed', 'true');
    await expect(buildingsList.getByRole('button', { name: 'Show floors' })).toBeVisible();
    await expect(buildingsList.getByRole('button', { name: 'Save Schellingstr. 03 (S) as favorite' })).toBeVisible();
    await expect(buildingsList).toContainText('Schellingstr. 03 (S)');
  });

  test('keeps the map and the pinned building visible on narrow screens @mobile', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/rooms');
    await page.getByRole('radio', { name: 'Campus map' }).click();

    const mapRegion = page.getByRole('region', { name: 'Interactive LMU campus map' });
    await mapRegion.getByRole('button', { name: 'Geschwister-Scholl-Platz 1' }).first().click();

    // The pin selects and pins the building but must not navigate away from the map on a phone.
    await expect(mapRegion).toBeVisible();
    await expect(page.getByRole('button', { name: 'Show floors' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Geschwister-Scholl-Platz 1', level: 2 })).toBeHidden();

    await page.getByRole('button', { name: 'Show floors' }).click();
    await expect(page.getByRole('heading', { name: 'Geschwister-Scholl-Platz 1', level: 2 })).toBeVisible();
  });

  test('returns results for a sample of real room codes, streets, and building aliases', async ({ page }) => {
    const queries = [
      'M 118',
      'A 114',
      'N 071',
      'F U1.002',
      'Schellingstr 3',
      'Theresienstr 39',
      'Oettingenstr 67',
      'Mathebau',
      'Biozentrum',
    ];

    for (const query of queries) {
      await searchFor(page, '');
      await expect(page.getByRole('heading', { name: 'Matching rooms' })).toBeHidden();
      await expect(page.getByRole('heading', { name: 'Matching buildings' })).toBeHidden();

      await searchFor(page, query);
      const someResults = page
        .getByRole('heading', { name: 'Matching rooms' })
        .or(page.getByRole('heading', { name: 'Matching buildings' }));
      await expect(someResults.first()).toBeVisible();
    }

    await searchFor(page, 'xyzzy-none');
    await expect(page.getByText(NOT_FOUND_MESSAGE)).toBeVisible();
  });

  test('keeps search and building navigation usable on narrow screens @mobile', async ({ page }) => {
    // Pin a phone viewport so the narrow-screen layout is tested identically on every project.
    await page.setViewportSize({ width: 390, height: 844 });
    const search = page.getByLabel(SEARCH_LABEL);
    await expect(search).toBeVisible();
    await searchFor(page, 'GSP');

    await buildingsSection(page).locator('div.motion-row').first().getByText('Geschwister-Scholl-Platz 1', { exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Geschwister-Scholl-Platz 1', level: 2 })).toBeVisible();
    await expect(page.getByRole('button', { name: 'All buildings' })).toBeVisible();
  });
});
