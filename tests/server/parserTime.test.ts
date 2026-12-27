/**
 * The parsers read feed pages on the server's one thread, so one broken or hostile page must not hold it: twice the text
 * costs about twice the time, and 200,000 characters of a bad run finish within a second.
 */
import { describe, expect, it } from 'vitest';
import { parseUkinoHtml } from '../../packages/server/src/fetchers/cinemaParser.ts';
import { parseUbOpeningHoursHtml } from '../../packages/server/src/fetchers/libraryParser.ts';
import { normalizeUpstreamText } from '../../packages/server/src/fetchers/textNormalizer.ts';
import { doublingCost, HOSTILE_PAGE_CHARS, millisecondsFor } from '../setup/linearTime.ts';

const parseUbHours = (hours: string) => parseUbOpeningHoursHtml(`<table><tr><td>Bibliothek X</td><td>${hours}</td></tr></table>`, []);
const parseUkinoTitle = (title: string) => parseUkinoHtml(`<ul><li>01.01.2027: ${title}</li></ul>`);

interface Case {
  behaviour: string;
  run: (input: string) => unknown;
  head: string;
  unit: string;
  tail: string;
  repeats: number;
}

const CASES: Case[] = [
  { behaviour: 'trims a menu text with a run of ";"', run: normalizeUpstreamText, head: 'a', unit: ';', tail: 'a', repeats: 10_000 },
  {
    behaviour: 'trims a menu text with a run of line separators',
    run: normalizeUpstreamText,
    head: 'a',
    unit: '\u2028',
    tail: 'a',
    repeats: 10_000,
  },
  {
    behaviour: 'reads a library note after a run of "("',
    run: parseUbHours,
    head: 'Montag 8 – 22 Uhr ',
    unit: '(',
    tail: '',
    repeats: 10_000,
  },
  {
    behaviour: 'splits service hours from a cell repeating "Ausleihe von "',
    run: parseUbHours,
    head: 'Montag 8 – 22 Uhr ',
    unit: 'Ausleihe von ',
    tail: '',
    repeats: 1_000,
  },
  {
    behaviour: 'trims the end of service hours with a run of ";"',
    run: parseUbHours,
    head: 'Montag 8 – 22 Uhr Beratung: ',
    unit: ';',
    tail: 'x',
    repeats: 10_000,
  },
  { behaviour: 'reads a film year from a title repeating "(,"', run: parseUkinoTitle, head: '', unit: '(,', tail: '', repeats: 5_000 },
  {
    behaviour: 'removes the director from a title repeating "(R:"',
    run: parseUkinoTitle,
    head: '',
    unit: '(R:',
    tail: '',
    repeats: 5_000,
  },
];

describe('feed text costs linear time', () => {
  it.each(CASES)('$behaviour', ({ run, head, unit, tail, repeats }) => {
    const make = (count: number) => `${head}${unit.repeat(count)}${tail}`;
    expect(doublingCost(make, run, repeats)).toBeLessThan(3);
    // Reached only when the growth is linear, so a slow pattern fails above instead of running for minutes here
    const page = make(Math.ceil(HOSTILE_PAGE_CHARS / unit.length));
    expect(millisecondsFor(() => run(page))).toBeLessThan(1000);
  });
});
