/**
 * External URL schemas (S39): links and images rendered as href/src must be HTTPS; a hostile feed
 * must not be able to inject a javascript: or data: URL into the app.
 */
import { describe, expect, it } from 'vitest';
import { HttpsUrlSchema } from '../../packages/shared/src/schemas/common.ts';
import { CinemaScreeningSchema } from '../../packages/shared/src/schemas/campus.ts';

describe('HttpsUrlSchema', () => {
  it('accepts HTTPS and rejects other schemes', () => {
    expect(HttpsUrlSchema.parse('https://www.lmu.de/')).toBe('https://www.lmu.de/');
    expect(HttpsUrlSchema.safeParse('http://www.lmu.de/').success).toBe(false);
    expect(HttpsUrlSchema.safeParse('javascript:alert(1)').success).toBe(false);
    expect(HttpsUrlSchema.safeParse('data:text/html,<script>alert(1)</script>').success).toBe(false);
  });

  it('rejects a javascript: programme link before it reaches an <a href>', () => {
    const result = CinemaScreeningSchema.safeParse({
      id: 's1',
      host: 'lmu',
      cinemaName: 'U-Kino',
      title: 'Film',
      director: null,
      year: null,
      date: '2026-12-02',
      isOriginalVersion: false,
      priceEur: null,
      location: 'LMU',
      url: 'javascript:alert(1)',
      description: null,
      posterUrl: null,
    });
    expect(result.success).toBe(false);
  });
});
