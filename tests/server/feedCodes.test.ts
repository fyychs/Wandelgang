/**
 * The parsers look codes from a page up in their own tables. A word such as "constructor" is simply unknown there and must
 * not bring a member into the result that every object inherits.
 */
import { describe, expect, it } from 'vitest';
import { DailyMenuSchema } from '@wandelgang/shared';
import { parseTuFilmProgramHtml } from '../../packages/server/src/fetchers/cinemaParser.ts';
import { parseStudentenwerkHtml } from '../../packages/server/src/fetchers/mensaParser.ts';

describe('codes from a feed page', () => {
  it('treats codes and a category such as "constructor" as unknown and keeps the day', () => {
    const html = `
      <div class="c-schedule__item"><strong>Montag, 30.11.2026</strong><ul>
        <li class="c-menu-dish-list__item" data-essen-zusatz="constructor,2" data-essen-allergene="toString,__proto__,Mi"
          data-essen-typ="valueOf" data-essen-fleischlos="0">
          <span class="stwm-artname">constructor</span><p class="c-menu-dish__title">Eintopf</p>
        </li>
      </ul></div>`;
    // This canteen has prices by category, so the category is looked up too
    const menus = parseStudentenwerkHtml(html, 'mensa-lothstr');
    expect(menus[0]?.dishes[0]).toMatchObject({ labels: [], allergens: ['milk'], additives: ['preservative'] });
    // The cache reads a day back through this schema and drops all of it if one value does not fit
    expect(DailyMenuSchema.safeParse(menus[0]).success).toBe(true);
  });

  it('names a TU-Film venue code such as "constructor" just "TUM"', () => {
    const html = `<table><tr><td class="place">constructor</td><td class="date">08. 12. &#39;26</td>
      <td class="title"><a href="/program/ws2026/1514/">Feuerzangenbowle</a></td></tr></table>`;
    expect(parseTuFilmProgramHtml(html).map((item) => item.location)).toEqual(['TUM']);
  });
});
