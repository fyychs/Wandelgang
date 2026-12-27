/**
 * Pure HTML parsers for Munich student campus cinemas: U-Kino (LMU), TU-Film (TUM), and HM Kino (HM / unifilm.de).
 */
import { parse, type HTMLElement } from 'node-html-parser';
import type { CinemaScreening } from '@wandelgang/shared';

const LMU_CINEMA_URL = 'https://u-kino.de/programm/';
const TUM_CINEMA_BASE = 'https://www.tu-film.de';
const HM_CINEMA_BASE = 'https://www.unifilm.de';
const HM_CINEMA_URL = `${HM_CINEMA_BASE}/studentenkinos/muenchen_hm`;

function parseShortGermanDate(ddmmyy: string, time = '20:00'): string | null {
  const match = /(\d{2})\.(\d{2})\.(\d{2,4})/.exec(ddmmyy.trim());
  if (!match?.[1] || !match[2] || !match[3]) return null;
  const year = match[3].length === 2 ? `20${match[3]}` : match[3];
  const cleanTime = /^\d{2}:\d{2}$/.test(time.trim()) ? time.trim() : '20:00';
  return `${year}-${match[2]}-${match[1]}T${cleanTime}:00`;
}

/** The year closes a parenthesis, alone or behind a comma: "(1992)", "(R: David Cronenberg, 1981)". */
function findYear(closedText: string): number | null {
  for (const group of closedText.match(/\([^)]*\)/g) ?? []) {
    const year = /(?:\(|,\s*)(\d{4})\)$/.exec(group)?.[1];
    if (year) return Number(year);
  }
  return null;
}

function cleanUkinoEntry(rawTitle: string): { title: string; director: string | null; year: number | null } {
  // Patterns that need a ")" see only the text up to the last one: on an unclosed run they would follow every "(" to the
  // end of the title, which costs quadratic time.
  const cut = rawTitle.lastIndexOf(')') + 1;
  const closedText = rawTitle.slice(0, cut);
  const year = findYear(closedText);
  const directorMatch = /\(R:\s*([^,)]+)/i.exec(rawTitle);
  const director = directorMatch?.[1]?.trim() ?? null;
  const title = (closedText.replace(/\(R:[^)]*\)/gi, '') + rawTitle.slice(cut))
    .replace(/\(\d{4}\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return { title: title || rawTitle.trim(), director, year };
}

/** Parses U-Kino LMU program HTML (https://u-kino.de/programm/) into normalized screenings. */
export function parseUkinoHtml(html: string): CinemaScreening[] {
  const root = parse(html);
  const primary = root.querySelector('#primary') ?? root;
  const listItems = primary.querySelectorAll('ul > li');
  const screenings: CinemaScreening[] = [];

  for (let index = 0; index < listItems.length; index++) {
    const item = listItems[index];
    if (!item) continue;
    const raw = item.text.replace(/\s+/g, ' ').trim();
    const match = /^(\d{2}\.\d{2}\.\d{2,4})\s*:\s*(.+)$/.exec(raw);
    if (!match?.[1] || !match[2]) continue;

    const isoDate = parseShortGermanDate(match[1]);
    if (!isoDate) continue;
    const { title, director, year } = cleanUkinoEntry(match[2]);

    screenings.push({
      id: `lmu:${isoDate}:${index}`,
      host: 'lmu',
      cinemaName: 'U-Kino (LMU)',
      title,
      director,
      year,
      date: isoDate,
      isOriginalVersion: true,
      priceEur: 3.5,
      location: 'LMU Hauptgebäude, Geschwister-Scholl-Platz 1',
      url: LMU_CINEMA_URL,
      description: null,
      posterUrl: null,
    });
  }
  return screenings;
}

// Venue codes of the TU-Film program table; both venues start their films at 20:00 (tu-film.de/infos/, 2026-12-02)
// A Map, because the venue code is a word from the page: a plain object answers "constructor" with an inherited member
const TUM_VENUES: ReadonlyMap<string, string> = new Map([
  ['MUC', 'TUM Carl-von-Linde-Hörsaal, Arcisstr. 21'],
  ['GAR', 'TUM Garching, Maschinenwesen, Hörsaal MW 1801'],
]);
const TUM_START_TIME = '20:00';
const TUM_PROGRAM_PATH_RE = /^\/program\/[a-z]{2}\d{4}\/$/;
const TUM_ENTRY_PATH_RE = /^\/program\/[^/]+\/\d+\/?$/;
// OmdU and OmeU are original versions with German or English subtitles
const ORIGINAL_VERSION_RE = /\b(?:OV|OmU|OmdU|OmeU)\b/i;

/** Finds the current semester's program page (for example /program/ws2026/) in the TU-Film homepage navigation. */
export function findTuFilmProgramPath(homeHtml: string): string | null {
  for (const link of parse(homeHtml).querySelectorAll('nav a[href]')) {
    const href = link.getAttribute('href')?.trim() ?? '';
    if (TUM_PROGRAM_PATH_RE.test(href)) return href;
  }
  return null;
}

function parseTuFilmRow(row: HTMLElement): CinemaScreening | null {
  const titleCell = row.querySelector('td.title');
  const link = titleCell?.querySelector('a[href]');
  const href = link?.getAttribute('href')?.trim() ?? '';
  const title = link?.text.replace(/\s+/g, ' ').trim() ?? '';
  // "08. 12. '26": a row without a readable date is skipped, never dated with the sync time
  const dateMatch = /(\d{1,2})\.\s*(\d{1,2})\.\s*'?(\d{2}|\d{4})\b/.exec(row.querySelector('td.date')?.text ?? '');
  if (!titleCell || !TUM_ENTRY_PATH_RE.test(href) || title.length < 2 || !dateMatch?.[1] || !dateMatch[2] || !dateMatch[3]) return null;
  const isoDate = parseShortGermanDate(`${dateMatch[1].padStart(2, '0')}.${dateMatch[2].padStart(2, '0')}.${dateMatch[3]}`, TUM_START_TIME);
  if (!isoDate) return null;
  const place = row.querySelector('td.place')?.text.trim() ?? '';

  return {
    id: `tum:${href}`,
    host: 'tum',
    cinemaName: 'der tu film',
    title,
    director: null,
    year: null,
    date: isoDate,
    isOriginalVersion: ORIGINAL_VERSION_RE.test(titleCell.text),
    priceEur: 3.3,
    location: TUM_VENUES.get(place) ?? 'TUM',
    url: `${TUM_CINEMA_BASE}${href}`,
    description: null,
    posterUrl: null,
  };
}

/**
 * Parses the TU-Film semester program table (https://www.tu-film.de/program/ws2026/) into normalized screenings. The
 * site's rebuild in late 2026 left the homepage with only a banner and the next five films without year or venue, so
 * the sync reads the program page the homepage navigation links.
 */
export function parseTuFilmProgramHtml(html: string): CinemaScreening[] {
  const screenings: CinemaScreening[] = [];
  const seen = new Set<string>();
  for (const row of parse(html).querySelectorAll('tr')) {
    const screening = parseTuFilmRow(row);
    if (!screening || seen.has(screening.id)) continue;
    seen.add(screening.id);
    screenings.push(screening);
  }
  return screenings;
}

function resolveHmPosterUrl(rawSrc: string | undefined): string | null {
  if (!rawSrc) return null;
  const trimmed = rawSrc.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('https://')) return trimmed;
  if (trimmed.startsWith('/')) return `${HM_CINEMA_BASE}${trimmed}`;
  return `${HM_CINEMA_BASE}/${trimmed}`;
}

/** Parses HM Kino program HTML (https://www.unifilm.de/studentenkinos/muenchen_hm) into normalized screenings. */
export function parseHmKinoHtml(html: string): CinemaScreening[] {
  const root = parse(html);
  const cards = root.querySelectorAll('.film-showcase');
  const screenings: CinemaScreening[] = [];
  const seen = new Set<string>();

  for (let index = 0; index < cards.length; index++) {
    const card = cards[index];
    if (!card) continue;
    const title = card.querySelector('.text_container h1, .headline-h3')?.text.replace(/\s+/g, ' ').trim() ?? '';
    const dateText = card.querySelector('.film-info-text.datum')?.text.replace(/\s+/g, ' ').trim() ?? '';
    const timeText = card.querySelector('.film-info-text.uhrzeit')?.text.replace(/\s+/g, ' ').trim() ?? '18:00';
    const roomText = card.querySelector('.film-info-text.raum')?.text.replace(/\s+/g, ' ').trim() ?? 'HM Lothstraße 64';
    const isoDate = parseShortGermanDate(dateText, timeText);
    if (!title || !isoDate) continue;

    const sid = card.getAttribute('data-sid') ?? `${isoDate}:${index}`;
    const id = `hm:${sid}`;
    if (seen.has(id)) continue;
    seen.add(id);

    const paragraphs = card
      .querySelectorAll('.text_container p')
      .map((p) => p.text.replace(/\s+/g, ' ').trim())
      .filter((t) => t.length > 0);
    const rawDesc = paragraphs[0] ?? null;
    const description = rawDesc && rawDesc.length > 240 ? `${rawDesc.slice(0, 237).trimEnd()}...` : rawDesc;
    const posterUrl = resolveHmPosterUrl(card.querySelector('figure img')?.getAttribute('src'));

    screenings.push({
      id,
      host: 'hm',
      cinemaName: 'HM Kino',
      title,
      director: null,
      year: null,
      date: isoDate,
      isOriginalVersion: /\bOV\b|\bOmU\b/i.test(`${title} ${rawDesc ?? ''}`),
      priceEur: 3.0,
      location: roomText,
      url: HM_CINEMA_URL,
      description,
      posterUrl,
    });
  }
  return screenings;
}
