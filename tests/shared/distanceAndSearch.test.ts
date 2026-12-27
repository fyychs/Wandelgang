import { describe, expect, it } from 'vitest';
import { test, fc } from '@fast-check/vitest';
import {
  FACULTIES,
  FacultySchema,
  haversineKm,
  normalizeCompactSearchText,
  normalizeSearchText,
  rankByQuery,
  scoreTextMatch,
  sortByDistance,
  tokenizeSearchQuery,
} from '@wandelgang/shared';

describe('distance', () => {
  it('computes realistic Munich campus distances and sorts nulls last', () => {
    const mainBuilding = { latitude: 48.15085, longitude: 11.58025 };
    const martinsried = { latitude: 48.10988, longitude: 11.45997 };
    const dist = haversineKm(mainBuilding, martinsried);
    expect(dist).toBeGreaterThan(9);
    expect(dist).toBeLessThan(12);

    const sorted = sortByDistance(
      [
        { id: 'none', coordinates: null },
        { id: 'far', coordinates: martinsried },
        { id: 'here', coordinates: mainBuilding },
      ],
      mainBuilding
    );
    expect(sorted.map((x) => x.id)).toEqual(['here', 'far', 'none']);
  });

  const coordArb = fc.record({
    latitude: fc.double({ min: -89, max: 89, noNaN: true }),
    longitude: fc.double({ min: -179, max: 179, noNaN: true }),
  });

  test.prop([coordArb, coordArb])('haversine distance is symmetric and non-negative', (a, b) => {
    const ab = haversineKm(a, b);
    const ba = haversineKm(b, a);
    expect(ab).toBeGreaterThanOrEqual(0);
    expect(Math.abs(ab - ba)).toBeLessThan(1e-9);
    expect(haversineKm(a, a)).toBe(0);
  });
});

describe('searchRank', () => {
  it('normalizes German umlauts, ß, and diacritics consistently', () => {
    expect(normalizeSearchText('  Leopoldstraße  ')).toBe('leopoldstrasse');
    expect(normalizeSearchText('Oettingenstr. 67 (Übung)')).toBe('oettingenstr. 67 (uebung)');
    expect(normalizeSearchText('Café Ökonomie')).toBe('cafe oekonomie');
  });

  it('orders exact matches above prefix, word, substring, and alias matches', () => {
    expect(scoreTextMatch('schelling', 'Schelling')).toBe(100);
    expect(scoreTextMatch('schelling', 'Schellingstraße 3')).toBe(80);
    expect(scoreTextMatch('chemie', 'Butenandtstr. 5', ['Chemie', 'Pharmazie'])).toBe(40);
    expect(scoreTextMatch('unmatched', 'Schellingstraße')).toBe(0);

    const ranked = rankByQuery(
      [
        { title: 'Butenandtstr. 5', aliases: ['Chemie'] },
        { title: 'Chemie Hörsaal', aliases: [] },
        { title: 'Chemie', aliases: [] },
      ],
      'chemie',
      (item) => ({ primary: item.title, secondary: item.aliases })
    );
    expect(ranked.map((r) => r.title)).toEqual(['Chemie', 'Chemie Hörsaal', 'Butenandtstr. 5']);
  });

  test.prop([fc.string()])('normalizeSearchText is idempotent', (raw) => {
    const once = normalizeSearchText(raw);
    expect(normalizeSearchText(once)).toBe(once);
  });
});

describe('normalizeCompactSearchText', () => {
  it('treats glued, spaced, and zero-padded room codes identically', () => {
    expect(normalizeCompactSearchText('M 118')).toBe('m118');
    expect(normalizeCompactSearchText('M118')).toBe('m118');
    expect(normalizeCompactSearchText('m  118')).toBe('m118');
    expect(normalizeCompactSearchText('N 071')).toBe(normalizeCompactSearchText('N071'));
    expect(normalizeCompactSearchText('N071')).toBe('n71');
    expect(normalizeCompactSearchText('A 012')).toBe('a12');
  });

  it('keeps distinct structured codes distinct', () => {
    expect(normalizeCompactSearchText('M 118')).not.toBe(normalizeCompactSearchText('M 01.018'));
    expect(normalizeCompactSearchText('A 012')).not.toBe(normalizeCompactSearchText('A 1.02'));
  });

  it('normalizes German street spellings and zero-padded house numbers', () => {
    expect(normalizeCompactSearchText('Schellingstraße 3')).toBe('schellingstr3');
    expect(normalizeCompactSearchText('Schellingstr. 03')).toBe('schellingstr3');
    expect(normalizeCompactSearchText('Schellingstrasse3')).toBe('schellingstr3');
  });

  test.prop([fc.string()])('removing all spaces never changes the compact key', (raw) => {
    expect(normalizeCompactSearchText(raw.replace(/\s+/g, ''))).toBe(normalizeCompactSearchText(raw));
  });
});

describe('tokenizeSearchQuery', () => {
  it('splits queries into zero-stripped alphanumeric tokens', () => {
    expect(tokenizeSearchQuery('Schellingstr. 03')).toEqual(['schellingstr', '3']);
    expect(tokenizeSearchQuery('N071')).toEqual(['n71']);
    expect(tokenizeSearchQuery('  M   118  ')).toEqual(['m', '118']);
  });
});

describe('faculty list', () => {
  it('lists all 18 LMU faculties and every entry conforms to the Zod schema', () => {
    for (const faculty of FACULTIES) expect(FacultySchema.safeParse(faculty).success).toBe(true);
    expect(FACULTIES).toHaveLength(18);
  });
});
