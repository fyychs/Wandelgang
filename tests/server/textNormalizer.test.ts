/**
 * Normalizing upstream texts (Studierendenwerk menus): one line, single spaces, conventional spacing around
 * punctuation, decimal commas kept; property-based checks that the result is stable and has no stray whitespace.
 */
import { describe, expect, it } from 'vitest';
import { fc, test } from '@fast-check/vitest';
import { normalizeUpstreamText } from '../../packages/server/src/fetchers/textNormalizer.ts';

describe('normalizeUpstreamText', () => {
  it.each([
    ['Kokoscurry mit Soja und Gemüse , dazu geröstete Erdnüsse', 'Kokoscurry mit Soja und Gemüse, dazu geröstete Erdnüsse'],
    [
      'mediterrane Ravioli gefüllt mit Tomate und Basilikum ,Paprikasauce',
      'mediterrane Ravioli gefüllt mit Tomate und Basilikum, Paprikasauce',
    ],
    ['  Schweinesteak\n( 1 Stück )  mit\t\tPflaumen\n\nund Lauchzwiebeln ', 'Schweinesteak (1 Stück) mit Pflaumen und Lauchzwiebeln'],
    ['Suppe mit Brot​', 'Suppe mit Brot'],
    ['Preis 0,80 €', 'Preis 0,80 €'],
    ['Reis,, Gemüse ,', 'Reis, Gemüse'],
    ['Pasta ; Salat', 'Pasta; Salat'],
  ])('normalizes %j', (raw, expected) => {
    expect(normalizeUpstreamText(raw)).toBe(expected);
  });

  it('drops every separator left at either end, not one per pass (fast-check found "!;;")', () => {
    expect(normalizeUpstreamText('!;;')).toBe('!');
    expect(normalizeUpstreamText(' ;, Gemüse ,; ')).toBe('Gemüse');
  });

  test.prop([fc.string()])('is stable when applied twice and leaves no stray whitespace', (raw) => {
    const once = normalizeUpstreamText(raw);
    expect(normalizeUpstreamText(once)).toBe(once);
    expect(once).not.toMatch(/\s{2}|[\t\n\r]|^\s|\s$/);
  });
});
