import { expect, test, type Page } from '@playwright/test';

/**
 * What the AMSY check of 2026-12-23 measured on the screens, kept from coming back (the AMSY check list, step 3):
 * lines that stay visible on their surface in Dark and Pure black, the gap of 4 around the chosen segment, row
 * descriptions in 12/16, section labels that are headings, and touch areas that reach over a link instead of adding
 * room around it.
 */

const SCREENS = ['/', '/mensa', '/rooms', '/libraries', '/timeline', '/campus', '/settings'];

async function useTheme(page: Page, black: boolean) {
  await page.addInitScript((pure) => {
    localStorage.setItem('wandelgang_theme', 'dark');
    if (pure) localStorage.setItem('wandelgang_pure_black', '1');
  }, black);
}

/** The lines drawn in the color of the surface they lie on, which nobody sees (scribbl-practice.md 5a, "Lines"). */
function invisibleLines(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const opaque = (color: string) => {
      const parts = color.match(/[\d.]+/g)?.map(Number) ?? [];
      return parts.length === 3 || (parts.length === 4 && parts[3] === 1);
    };
    const ground = (el: Element | null): string | null => {
      for (let node = el; node; node = node.parentElement) {
        const color = getComputedStyle(node).backgroundColor;
        if (opaque(color)) return color;
        if (!color.endsWith(', 0)') && color !== 'transparent') return null;
      }
      return null;
    };
    const found: string[] = [];
    for (const el of Array.from(document.querySelectorAll('body *'))) {
      const box = el.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      const style = getComputedStyle(el);
      const under = ground(el);
      if (!under) continue;
      for (const side of ['Top', 'Right', 'Bottom', 'Left'] as const) {
        const width = Number.parseFloat(style.getPropertyValue(`border-${side.toLowerCase()}-width`));
        const color = style.getPropertyValue(`border-${side.toLowerCase()}-color`);
        if (width > 0 && style.getPropertyValue(`border-${side.toLowerCase()}-style`) !== 'none' && color === under) {
          found.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 80)} (${side})`);
        }
      }
    }
    return found;
  });
}

test.use({ reducedMotion: 'reduce' });

for (const black of [false, true]) {
  test(`every line stays visible on its surface in ${black ? 'Pure black' : 'Dark'}`, async ({ page }) => {
    await useTheme(page, black);
    for (const screen of SCREENS) {
      await page.goto(screen);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForLoadState('networkidle');
      expect(await invisibleLines(page), screen).toEqual([]);
    }
  });
}

test('Pure black turns the cards to #000 and keeps their edge', async ({ page }) => {
  await useTheme(page, true);
  await page.goto('/libraries');
  await expect(page.getByRole('heading', { name: 'Zentralbibliothek' })).toBeVisible();
  const cards = await page.evaluate(() =>
    Array.from(document.querySelectorAll('article'))
      .map((el) => getComputedStyle(el))
      .map((style) => ({ ground: style.backgroundColor, edge: style.borderTopColor }))
  );
  expect(cards.length).toBeGreaterThan(0);
  for (const card of cards) {
    expect(card.ground).toBe('rgb(0, 0, 0)');
    expect(card.edge).not.toBe('rgb(0, 0, 0)');
  }
});

for (const width of [1280, 360]) {
  test(`the chosen segment sits 4 from the track on all four sides at ${width} px (check.md 2a)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/settings');
    const group = page.getByRole('radiogroup', { name: 'App theme' });
    const gaps = await group.evaluate((row) => {
      // From the track's outer edge, its line included: 36 = 4 + 28 + 4
      const outer = row.parentElement!.getBoundingClientRect();
      const chosen = row.querySelector('[aria-checked="true"]')!.getBoundingClientRect();
      const first = row.querySelector('[role="radio"]')!.getBoundingClientRect();
      return {
        track: outer.height,
        segment: chosen.height,
        top: chosen.top - outer.top,
        bottom: outer.bottom - chosen.bottom,
        left: first.left - outer.left,
      };
    });
    expect(gaps).toEqual({ track: 36, segment: 28, top: 4, bottom: 4, left: 4 });
  });
}

test('setting rows describe in 12/16 at 400 and section labels are headings', async ({ page }) => {
  await page.goto('/settings');
  const description = page.getByText('System uses your browser language when available and falls back to English.');
  await expect(description).toHaveCSS('font-size', '12px');
  await expect(description).toHaveCSS('line-height', '16px');
  await expect(description).toHaveCSS('font-weight', '400');

  for (const screen of ['/settings', '/rooms', '/timeline', '/mensa']) {
    await page.goto(screen);
    await page.waitForLoadState('networkidle');
    const plain = await page.evaluate(() =>
      Array.from(document.querySelectorAll('body *'))
        .filter((el) => getComputedStyle(el).textTransform === 'uppercase' && el.textContent?.trim())
        .filter((el) => !/^H[1-6]$/.test(el.tagName))
        .map((el) => el.textContent)
    );
    expect(plain, screen).toEqual([]);
  }
});

test.describe('on a touch screen', () => {
  test.use({ viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true });

  test('the touch area reaches over a small link instead of adding room around it', async ({ page }) => {
    await page.goto('/');
    const link = page.getByRole('navigation', { name: 'Legal' }).getByRole('link', { name: 'Imprint' });
    await expect(link).toBeVisible();
    const sizes = await link.evaluate((el) => ({
      drawn: Math.round(el.getBoundingClientRect().height),
      touch: Number.parseFloat(getComputedStyle(el, '::after').height),
    }));
    expect(sizes).toEqual({ drawn: 24, touch: 48 });
  });
});
