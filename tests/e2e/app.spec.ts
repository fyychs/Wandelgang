import { expect, test } from '@playwright/test';

test.describe('Wandelgang end-to-end flows', () => {
  test('serves PWA assets, security headers, and navigates across all 7 campus screens @mobile', async ({ page, request }) => {
    const health = await request.get('/api/health');
    expect(health.status()).toBe(200);
    expect(health.headers()['x-app-version']).toMatch(/^\d+\.\d+\.\d+$/);

    const manifest = await request.get('/manifest.json');
    expect(manifest.status()).toBe(200);

    const sw = await request.get('/sw.js');
    expect(sw.status()).toBe(200);
    expect(await sw.text()).not.toContain('__WANDELGANG_VERSION__');

    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Today at LMU' })).toBeVisible();
    await expect(page.getByText('Chickpea curry with basmati rice')).toBeVisible();

    // Navigate to Mensa and verify dietary filter + cached English translation
    await page.goto('/mensa');
    await expect(page.getByRole('heading', { name: 'Mensa', level: 1 })).toBeVisible();
    await expect(page.getByText('Chickpea curry with basmati rice')).toBeVisible();
    await expect(page.getByText('Cheese spaetzle with crispy onions')).toBeVisible();
    await expect(page.getByText('Mousse Walnussgeschmack')).toBeVisible();
    await expect(page.getByText('Gelatine', { exact: true })).toBeVisible();
    await expect(page.getByText('Alcohol', { exact: true })).toBeVisible();
    await expect(page.getByText('Meat', { exact: true })).toHaveCount(0);

    await page.getByRole('radio', { name: 'Vegan' }).click();
    await expect(page.getByText('Chickpea curry with basmati rice')).toBeVisible();
    await expect(page.getByText('Cheese spaetzle with crispy onions')).toBeHidden();

    // Verify Libraries, Timeline, and Campus screens load real data
    await page.goto('/libraries');
    await expect(page.getByRole('heading', { name: 'Libraries', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Zentralbibliothek' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Lernzentrum Geschwister-Scholl-Platz' })).toHaveCount(0);
    await page.getByRole('radio', { name: 'Learning centers' }).click();
    await expect(page.getByRole('heading', { name: 'Lernzentrum Geschwister-Scholl-Platz' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'PC-Raum 1' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Zentralbibliothek' })).toHaveCount(0);

    await page.goto('/timeline');
    await expect(page.getByRole('heading', { name: 'Semester dates', level: 1 })).toBeVisible();
    await expect(page.getByRole('progressbar', { name: 'Semester progress' })).toBeVisible();

    await page.goto('/campus');
    await expect(page.getByRole('heading', { name: 'Campus', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Scanners' })).toBeVisible();
    await expect(page.getByText('Past Film')).toBeHidden();
    await page.getByRole('radio', { name: 'All', exact: true }).click();
    await expect(page.getByText('Past Film')).toBeVisible();
    await page.getByRole('radio', { name: 'University sports' }).click();
    await expect(page.getByText('Bouldern')).toBeVisible();
    await page.getByRole('radio', { name: 'News' }).click();
    await expect(page.getByText('Wintersemester an der LMU München')).toBeVisible();
    await page.getByRole('radio', { name: 'Links' }).click();
    await expect(page.getByText('LMU Portal')).toBeVisible();
  });

  test('keeps the app icon, selectors, and tab transitions on AMSY surfaces', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('aside img[src="/icon.svg"]')).toBeVisible();

    // A role's color, read from a probe without transitions (scribbl-practice.md 5a)
    const role = (name: string) =>
      page.evaluate((variable) => {
        const probe = document.createElement('div');
        probe.style.transition = 'none';
        probe.style.backgroundColor = `var(${variable})`;
        document.body.append(probe);
        const color = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return color;
      }, name);

    // Segmented controls as in the settings template: the track on `surface` inside the raised toolbar, the chosen
    // segment raised
    await page.goto('/libraries');
    const filterTrack = page.getByRole('radiogroup', { name: 'Filter libraries' }).locator('..');
    await expect(filterTrack).toHaveCSS('background-color', await role('--surface'));
    await expect(filterTrack.locator('..')).toHaveCSS('background-color', await role('--surface-raised'));
    await expect(filterTrack.getByRole('radio', { checked: true })).toHaveCSS('background-color', await role('--surface-raised'));

    await page.goto('/timeline');
    const datesTrack = page.getByRole('radiogroup', { name: 'Study dates and tools' }).locator('..');
    await expect(datesTrack).toHaveCSS('background-color', await role('--surface'));
    await expect(datesTrack.locator('..')).toHaveCSS('background-color', await role('--surface-raised'));

    await page.goto('/rooms');
    const roomSearchBlock = page.getByLabel('Search LMU rooms and buildings').locator('..').locator('..');
    await expect(roomSearchBlock).toHaveCSS('background-color', 'rgb(255, 255, 255)');

    await page.goto('/campus');
    await page.getByRole('radio', { name: 'University sports' }).click();
    await expect(page.getByText('Bouldern')).toBeVisible();
    await expect(page.locator('.motion-tab')).toHaveCSS('animation-name', 'wandelgang-tab-in');
  });

  test('searches the real 21,853-room LMU Roomfinder index and opens a building floor plan', async ({ page }) => {
    await page.goto('/rooms');
    await expect(page.getByRole('heading', { name: 'Roomfinder', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Buildings', exact: true })).toBeVisible();

    const search = page.getByLabel('Search LMU rooms and buildings');
    await search.fill('M 118');
    await expect(page.getByText('Matching rooms')).toBeVisible();
    await expect(page.getByText('M 118').first()).toBeVisible();

    await page.getByText('M 118').first().click();
    await expect(page.getByRole('heading', { name: /Geschwister-Scholl-Platz/, level: 2 })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open map' })).toBeVisible();
  });

  test('fills widescreen 19:9 desktop viewport edge-to-edge with the sidebar and split-pane layout', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 900 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Today at LMU' })).toBeVisible();

    const layoutMetrics = await page.evaluate(() => {
      const aside = document.querySelector('aside');
      const main = document.querySelector('main');
      return {
        viewportWidth: window.innerWidth,
        asideLeft: aside ? aside.getBoundingClientRect().left : -1,
        asideWidth: aside ? aside.getBoundingClientRect().width : 0,
        mainLeft: main ? main.getBoundingClientRect().left : -1,
        mainRight: main ? main.getBoundingClientRect().right : 0,
        mainWidth: main ? main.getBoundingClientRect().width : 0,
      };
    });

    // Edge-to-edge full-viewport shell: flush 17rem (~272px) left sidebar + main spanning remaining width.
    expect(layoutMetrics.asideLeft).toBe(0);
    expect(layoutMetrics.asideWidth).toBeGreaterThanOrEqual(260);
    expect(layoutMetrics.mainLeft).toBeGreaterThanOrEqual(260);
    expect(layoutMetrics.mainRight).toBeGreaterThanOrEqual(layoutMetrics.viewportWidth - 2);
    expect(layoutMetrics.mainWidth).toBeGreaterThanOrEqual(1600);
  });

  test('expands only the selected Mensa dish card and keeps the grid row uniform', async ({ page }) => {
    await page.goto('/mensa');
    await expect(page.getByText('Chickpea curry with basmati rice')).toBeVisible();
    const cards = page.locator('article');
    // The first row's two cards in one frame, once the first card's motion (its entrance, the opening height transition;
    // S26) has ended: measured one after the other during the transition, they differ by a frame
    const settledRow = async () => {
      await cards
        .nth(0)
        .evaluate((card) => Promise.allSettled(card.getAnimations({ subtree: true }).map((animation) => animation.finished)));
      return cards.evaluateAll((all) => all.slice(0, 2).map((card) => card.getBoundingClientRect().height));
    };
    const [firstBefore = 0, secondBefore = 0] = await settledRow();
    expect(Math.abs(secondBefore - firstBefore)).toBeLessThan(0.5);

    await page.getByRole('button', { name: 'Upcoming dates' }).first().click();
    await expect(page.getByText('No further dates are listed in the current menus.')).toBeVisible();
    const [firstAfter = 0, secondAfter = 0] = await settledRow();
    expect(Math.abs(secondAfter - firstAfter)).toBeLessThan(0.5);
    expect(firstAfter).toBeGreaterThan(firstBefore);
  });

  test('keeps Settings focused on device data without server telemetry', async ({ page }) => {
    await page.goto('/settings');
    await page.getByRole('tab', { name: 'Data and about' }).click();
    await expect(page.getByText('Campus data feeds')).toHaveCount(0);
    await expect(page.getByText('Translation cache')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Refresh campus data' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Open privacy policy' })).toBeVisible();
  });

  test('serves the privacy policy and links it from Settings', async ({ page, request }) => {
    const policy = await request.get('/privacy.html');
    expect(policy.status()).toBe(200);
    const html = await policy.text();
    expect(html).toContain('Privacy policy');
    expect(html).toContain('Datenschutzerklärung');

    await page.goto('/settings');
    await page.getByRole('tab', { name: 'Data and about' }).click();
    const link = page.getByRole('link', { name: 'Open privacy policy' });
    await expect(link).toHaveAttribute('href', '/privacy.html');
    await expect(link).toHaveAttribute('target', '_blank');

    const licenses = await request.get('/licenses.txt');
    expect(licenses.status()).toBe(200);
    const notices = await licenses.text();
    expect(notices).toContain('GNU Affero General Public License');
    expect(notices).toMatch(/^react \d+\.\d+\.\d+ \(MIT\)$/m);
    await expect(page.getByRole('link', { name: 'Open software licenses' })).toHaveAttribute('href', '/licenses.txt');

    const source = page.getByRole('link', { name: 'Open source code' });
    await expect(source).toHaveAttribute('href', /^https:\/\/github\.com\//);
    await expect(source).toHaveAttribute('target', '_blank');
  });

  test('greets the first visit on Home and keeps the welcome card dismissed after a reload @mobile', async ({ page }) => {
    await page.goto('/');
    const welcome = page.getByRole('region', { name: 'Welcome to Wandelgang' });
    await expect(welcome).toBeVisible();
    await expect(welcome.getByRole('link', { name: 'Source code on GitHub' })).toHaveAttribute('href', /^https:\/\/github\.com\//);

    await welcome.getByRole('button', { name: 'Got it' }).click();
    await expect(welcome).toBeHidden();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Today at LMU', level: 1 })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Welcome to Wandelgang' })).toHaveCount(0);
    // The welcome card said where the legal links are, so the separate note does not follow it
    await expect(page.getByRole('region', { name: 'Imprint and privacy policy' })).toHaveCount(0);
  });

  test('places Imprint and Privacy below Settings on desktop and at the foot of every tab on phones (S47) @mobile', async ({ page }) => {
    for (const path of ['/', '/mensa', '/rooms', '/libraries', '/timeline', '/campus', '/settings']) {
      await page.goto(path);
      const legal = page.getByRole('navigation', { name: 'Legal' });
      await expect(legal.getByRole('link', { name: 'Imprint' })).toHaveAttribute('href', '/imprint.html');
      await expect(legal.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy.html');
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await expect(legal).toBeInViewport();

      // Desktop shows the sidebar directly above Legal; mobile hides the sidebar and shows the bottom navigation below Legal.
      const [legalBox, navBox, sidebarSettingsBox] = await Promise.all([
        legal.boundingBox(),
        page.locator('nav[aria-label="Mobile navigation"]').boundingBox(),
        page.locator('aside button', { hasText: 'Settings' }).boundingBox(),
      ]);
      const placedRight =
        navBox !== null
          ? legalBox !== null && legalBox.y + legalBox.height <= navBox.y
          : sidebarSettingsBox !== null &&
            legalBox !== null &&
            legalBox.y >= sidebarSettingsBox.y + sidebarSettingsBox.height &&
            Math.abs(legalBox.x - sidebarSettingsBox.x) <= 1;
      expect(placedRight, `${path}: legal links sit below Settings in the desktop sidebar or above mobile bottom nav`).toBe(true);
    }
  });

  test('tells a device that dismissed the welcome before once where the legal links are @mobile', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('wandelgang_welcome_v1', 'dismissed'));
    await page.goto('/');
    const note = page.getByRole('region', { name: 'Imprint and privacy policy' });
    await expect(note).toContainText('The imprint and the privacy policy are always at the foot of each tab.');
    await expect(note.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy.html');

    await note.getByRole('button', { name: 'Got it' }).click();
    await expect(note).toBeHidden();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Today at LMU', level: 1 })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Imprint and privacy policy' })).toHaveCount(0);
  });

  test('serves the configured imprint and links it from Settings and the privacy policy', async ({ page }) => {
    await page.goto('/imprint.html');
    await expect(page.getByRole('heading', { name: 'Imprint', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Impressum', level: 1 })).toBeVisible();
    await expect(page.getByText('c/o Test Address Service').first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'imprint@example.org' }).first()).toHaveAttribute('href', 'mailto:imprint@example.org');

    await page.goto('/privacy.html');
    await expect(page.getByRole('link', { name: 'imprint', exact: true })).toHaveAttribute('href', '/imprint.html');

    await page.goto('/settings');
    await page.getByRole('tab', { name: 'Data and about' }).click();
    const link = page.getByRole('link', { name: 'Open imprint' });
    await expect(link).toHaveAttribute('href', '/imprint.html');
    await expect(link).toHaveAttribute('target', '_blank');
  });

  test('switches Light, Dark, and Pure black themes (with reload persistence) and English/German languages @mobile', async ({ page }) => {
    await page.goto('/settings');
    await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();

    // Light mode + the app's green accent (ADR 0002)
    await page.getByRole('radio', { name: 'Light' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('html')).toHaveAttribute('data-app', 'lmu');

    // Dark mode + Pure black switch (S33: off by default, replaces dark surfaces with #000)
    const pureBlack = page.getByRole('switch', { name: 'Pure black' });
    await expect(pureBlack).toHaveAttribute('aria-checked', 'false');

    await page.getByRole('radio', { name: 'Dark' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    await pureBlack.click();
    await expect(pureBlack).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('html')).toHaveAttribute('data-black', '');

    const bgColor = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bgColor).toBe('rgb(0, 0, 0)');

    // Reload keeps Dark + Pure black via synchronous theme-init.js without white flash (S11)
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('html')).toHaveAttribute('data-black', '');

    // Switch language to German and verify glossary terms
    await page.getByRole('combobox', { name: 'Language' }).click();
    await page.getByRole('listbox', { name: 'Language' }).getByRole('option', { name: 'Deutsch' }).click();
    await expect(page.getByRole('heading', { name: 'Einstellungen', level: 1 })).toBeVisible();
    await expect(page.getByRole('switch', { name: 'Reines Schwarz' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');

    // Inline reset clears Pure black and language preference without blocking dialogs (S12)
    await page.getByRole('tab', { name: 'Daten und Info' }).click();
    await expect(page.getByRole('link', { name: 'Datenschutzerklärung öffnen' })).toBeVisible();
    await expect(page.getByText('App-Daten zurücksetzen')).toBeVisible();
    await page.evaluate(() => localStorage.setItem('wandelgang_welcome_v1', 'dismissed'));
    await page.getByRole('button', { name: 'Zurücksetzen' }).click();
    await expect(page.getByText('Das löscht deine Einstellungen, deinen Stundenplan und deine Noten.')).toBeVisible();
    // Confirm and cancel stay side by side, also with the longer German labels
    const [confirmBox, cancelBox] = await Promise.all(
      ['Zurücksetzen bestätigen', 'Abbrechen'].map((name) => page.getByRole('button', { name }).boundingBox())
    );
    expect(confirmBox?.y).toBe(cancelBox?.y);
    await page.getByRole('button', { name: 'Zurücksetzen bestätigen' }).click();
    await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
    await expect(page.locator('html')).not.toHaveAttribute('data-black', '');
    expect(await page.evaluate(() => localStorage.getItem('wandelgang_welcome_v1'))).toBeNull();
  });

  test('shows the S48 update notice at the bottom above mobile nav when the server is newer @mobile', async ({ page }) => {
    await page.route('**/api/health', async (route) => {
      const response = await route.fetch();
      const body = (await response.json()) as Record<string, unknown>;
      await route.fulfill({ response, json: { ...body, version: '9.9.9' } });
    });

    await page.goto('/');
    const notice = page.getByRole('status').filter({ hasText: 'Update available (v9.9.9)' });
    await expect(notice).toBeVisible();
    await expect(notice.getByRole('button', { name: 'Reload' })).toBeVisible();
    await expect(notice.getByRole('button', { name: 'Dismiss' })).toBeVisible();

    const [noticeBox, navBox] = await Promise.all([
      notice.boundingBox(),
      page.locator('nav[aria-label="Mobile navigation"]').boundingBox(),
    ]);
    const viewportHeight = page.viewportSize()?.height ?? 0;
    expect(noticeBox).not.toBeNull();
    expect(noticeBox !== null && noticeBox.y > viewportHeight / 2, 'notice sits in the bottom toast stack').toBe(true);
    const clearOfNav = navBox === null || (noticeBox !== null && noticeBox.y + noticeBox.height <= navBox.y);
    expect(clearOfNav, 'notice clears the mobile bottom navigation').toBe(true);

    // Dismiss hides it for this version during the current session (also across tab switches)
    await notice.getByRole('button', { name: 'Dismiss' }).click();
    await expect(notice).toBeHidden();
    await page.goto('/mensa');
    await expect(page.getByRole('heading', { name: 'Mensa', level: 1 })).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: '9.9.9' })).toHaveCount(0);
  });

  test('serves Open Graph share card metadata, robots.txt, sitemap.xml, and 404s without CSP errors', async ({ page, request }) => {
    const homeHtml = await request.get('/');
    expect(homeHtml.status()).toBe(200);
    const html = await homeHtml.text();
    expect(html).toMatch(/<meta property="og:image" content="http:\/\/127\.0\.0\.1:\d+\/og-card\.png" \/>/);
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image" />');
    expect(html).toContain('"@type":"WebApplication"');

    const card = await request.get('/og-card.png');
    expect(card.status()).toBe(200);
    expect(card.headers()['cross-origin-resource-policy']).toBe('cross-origin');

    const robots = await request.get('/robots.txt');
    expect(robots.status()).toBe(200);
    expect(robots.headers()['content-type']).toContain('text/plain');
    expect(await robots.text()).toContain('Disallow: /api/');

    const sitemap = await request.get('/sitemap.xml');
    expect(sitemap.status()).toBe(200);
    expect(sitemap.headers()['content-type']).toContain('application/xml');
    const xml = await sitemap.text();
    expect(xml).toContain('/mensa</loc>');
    expect(xml).not.toContain('imprint.html');

    const missing = await request.get('/unknown-route-404');
    expect(missing.status()).toBe(404);

    const cspErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error' && /Content Security Policy/i.test(msg.text())) {
        cspErrors.push(msg.text());
      }
    });
    await page.goto('/mensa');
    await expect(page).toHaveTitle('Mensa · Wandelgang');
    expect(cspErrors).toEqual([]);
  });
});
