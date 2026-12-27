/**
 * Pure deterministic HTML table parser for LMU University Library (UB) regular opening hours
 * published at https://www.ub.lmu.de/de/standorte/regulaere-oeffnungszeiten.html.
 *
 * The page groups its rows under headings (2026-12-01): "UB-Services im LMU-Hauptgebäude" lists services of the
 * main building (loan desk, UB.info, a reading room), which become areas of the central library; departments of one
 * library ("Fachbibliothek Rechtswissenschaft Abteilung Strafrecht") become areas of that library instead of
 * overwriting its hours one after another; locations the catalog does not know are kept with a category.
 */
import { parse } from 'node-html-parser';
import { normalizeSearchText, parseGermanOpeningHours, type Library, type LibraryArea, type LibraryCategory } from '@wandelgang/shared';

const UB_HOURS_URL = 'https://www.ub.lmu.de/de/standorte/regulaere-oeffnungszeiten.html';
const ANNY_URL = 'https://auth.anny.eu/start-session?entityId=https://lmuidp.lrz.de/idp/shibboleth';

/** The UB groups its main-building services (loan desk, UB.info, reading rooms) under this heading. */
const SERVICE_SECTION = /ub-services/i;

function slugifyId(name: string): string {
  return normalizeSearchText(name)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
}

/** Category of a location the catalog does not know: from its UB page section, else from its name. */
function classifyLibrary(name: string, section: string): LibraryCategory {
  const text = `${section} ${name}`.toLowerCase();
  if (text.includes('lernzentr') || text.includes('pc-raum')) return 'study_center';
  if (text.includes('fachbibliothek')) return 'subject';
  return 'central';
}

/** Service windows (“Ausleihe von Tests: …”) are shown separately and never overwrite the main schedule. */
const SERVICE_LABEL_RE = /\b(Ausleihe(?:\s+von\s+[^:]+)?|Testothek|Beratung|Sprechstunde|Servicezeiten?|Gruppenräume?)\s*:\s*/gi;

function splitServiceHours(rawHours: string): { mainHours: string; areas: LibraryArea[] } {
  // A label ends with ":", so none lies behind the last one. Searching only up to it keeps the pattern linear: without the
  // cut, every "Ausleihe von" of a cell without a colon looks for one to the end of the cell.
  const labelled = rawHours.slice(0, rawHours.lastIndexOf(':') + 1);
  const firstLabel = labelled.search(SERVICE_LABEL_RE);
  if (firstLabel <= 0) return { mainHours: rawHours.trim(), areas: [] };

  const mainHours = rawHours.slice(0, firstLabel).trim();
  const serviceText = rawHours.slice(firstLabel);
  const matches = [...labelled.slice(firstLabel).matchAll(SERVICE_LABEL_RE)];
  const areas: LibraryArea[] = [];
  for (let index = 0; index < matches.length; index += 1) {
    const match = matches[index];
    if (match?.index === undefined) continue;
    const next = matches[index + 1];
    const start = match.index + match[0].length;
    const end = next?.index ?? serviceText.length;
    const hours = serviceText
      .slice(start, end)
      .trim()
      // The lookbehind lets a run be tried only where it starts, which keeps a long one linear
      .replace(/(?<![;.])[;.]+$/, '');
    if (hours.length > 0) areas.push({ name: match[1]?.trim() ?? 'Service', hours });
  }
  return { mainHours: mainHours || rawHours.trim(), areas };
}

function extractNote(rawHours: string): string | null {
  // Only the text up to the last ")" can hold a note; without the cut every "(" of an unclosed run is followed to the end
  const match = /\(([^)]+)\)/.exec(rawHours.slice(0, rawHours.lastIndexOf(')') + 1));
  return match?.[1]?.trim() ?? null;
}

interface BaselineMatch {
  library: Library;
  /** Set for a department row ("<library> Abteilung Strafrecht"): the department's name. */
  department: string | null;
}

/** Name for matching: lower case, umlauts spelled out, punctuation as spaces (the UB writes "X, Abteilung Y" and "X Abteilung Y"). */
function matchKey(name: string): string {
  return normalizeSearchText(name)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function findMatchingBaseline(liveName: string, baselines: readonly Library[]): BaselineMatch | null {
  const liveKey = matchKey(liveName);
  for (const item of baselines) {
    const key = matchKey(item.name);
    const sameLocation =
      liveKey === key || key.startsWith(liveKey) || (liveKey.includes('ausleih und ausstellungshalle') && item.category === 'central');
    if (sameLocation) return { library: item, department: null };
  }
  for (const item of baselines) {
    const key = matchKey(item.name);
    if (liveKey.startsWith(`${key} `)) {
      // The department is what follows the library's words in the live name, in its original spelling
      const words = liveName.split(/\s+/);
      const department = words.slice(key.split(' ').length).join(' ').trim();
      return { library: item, department: department || liveName };
    }
  }
  return null;
}

function isUsefulLibraryRow(name: string): boolean {
  const lower = name.toLowerCase();
  return name.length > 0 && lower !== 'standort' && !lower.includes('telefon- und chat-auskunft');
}

interface UbRow {
  section: string;
  name: string;
  rawHours: string;
}

/** Reads the hours tables in document order with the last non-empty h2/h3 above each row (an empty h2 precedes every table). */
export function readUbRows(html: string): UbRow[] {
  const root = parse(html);
  const rows: UbRow[] = [];
  let section = '';
  for (const element of root.querySelectorAll('h2, h3, tr')) {
    if (element.tagName === 'H2' || element.tagName === 'H3') {
      const heading = element.text.replace(/\s+/g, ' ').trim();
      if (heading) section = heading;
      continue;
    }
    const cells = element.querySelectorAll('td');
    if (cells.length < 2) continue;
    rows.push({
      section,
      name: (cells[0]?.text ?? '').replace(/\s+/g, ' ').trim(),
      rawHours: (cells[1]?.text ?? '').replace(/\s+/g, ' ').trim(),
    });
  }
  return rows;
}

function unknownLocation(row: UbRow, mainHours: string, openingHours: Library['openingHours'], areas: LibraryArea[]): Library {
  return {
    id: `ub-${slugifyId(row.name)}`,
    name: row.name,
    category: classifyLibrary(row.name, row.section),
    address: 'LMU München',
    coordinates: null,
    rawHoursText: mainHours,
    openingHours,
    websiteUrl: UB_HOURS_URL,
    reservationUrl: ANNY_URL,
    note: extractNote(row.rawHours),
    noteEn: null,
    phone: null,
    subjectAreas: [],
    facilities: [],
    areas,
  };
}

/** Collects what one parse learns per library, so rows of the same library merge instead of overwriting each other. */
class LiveMerge {
  readonly libraries: Map<string, Library>;
  private readonly liveAreas = new Map<string, LibraryArea[]>();
  private readonly ownRow = new Set<string>();
  private readonly departmentHours = new Set<string>();

  constructor(baselines: readonly Library[]) {
    this.libraries = new Map(baselines.map((lib) => [lib.id, lib]));
  }

  addArea(id: string, area: LibraryArea): void {
    const areas = this.liveAreas.get(id) ?? [];
    if (!areas.some((existing) => existing.name === area.name)) areas.push(area);
    this.liveAreas.set(id, areas);
  }

  /** Hours from the library's own row win; a department row sets them only while no own or earlier row did. */
  setHours(id: string, row: UbRow, mainHours: string, openingHours: Library['openingHours'], fromOwnRow: boolean): void {
    const library = this.libraries.get(id);
    if (!library || this.ownRow.has(id) || (!fromOwnRow && this.departmentHours.has(id))) return;
    const liveNote = extractNote(row.rawHours);
    this.libraries.set(id, {
      ...library,
      rawHoursText: mainHours,
      openingHours,
      note: liveNote ?? library.note,
      noteEn: liveNote ? null : library.noteEn,
    });
    (fromOwnRow ? this.ownRow : this.departmentHours).add(id);
  }

  result(): Library[] {
    for (const [id, areas] of this.liveAreas) {
      const library = this.libraries.get(id);
      if (library && areas.length > 0) this.libraries.set(id, { ...library, areas });
    }
    return [...this.libraries.values()].sort((a, b) => a.name.localeCompare(b.name, 'de'));
  }
}

/** A row the catalog does not know: a main-building service, the UB.info desk, or a new location. */
function applyUnknownRow(merge: LiveMerge, row: UbRow, mainHours: string, areas: LibraryArea[], central: Library | undefined): void {
  if (central && SERVICE_SECTION.test(row.section)) {
    merge.addArea(central.id, { name: row.name, hours: mainHours });
    return;
  }
  if (row.name.toLowerCase() === 'ub.info') return;
  const openingHours = parseGermanOpeningHours(mainHours);
  if (openingHours.length > 0) merge.libraries.set(`ub-${slugifyId(row.name)}`, unknownLocation(row, mainHours, openingHours, areas));
}

function applyRow(merge: LiveMerge, row: UbRow, baselines: readonly Library[], central: Library | undefined): void {
  const { mainHours, areas } = splitServiceHours(row.rawHours);
  const match = findMatchingBaseline(row.name, baselines);
  if (!match) {
    applyUnknownRow(merge, row, mainHours, areas, central);
    return;
  }
  const id = match.library.id;
  if (match.department) merge.addArea(id, { name: match.department, hours: mainHours });
  for (const area of areas) merge.addArea(id, area);
  const openingHours = parseGermanOpeningHours(mainHours);
  if (openingHours.length > 0) merge.setHours(id, row, mainHours, openingHours, match.department === null);
}

/**
 * Parses live UB LMU opening-hours HTML and merges updated hours with curated JSON-catalog metadata
 * (addresses, coordinates, phone, subjects, facilities, and Anny links).
 */
export function parseUbOpeningHoursHtml(html: string, baselineLibraries: readonly Library[]): Library[] {
  const merge = new LiveMerge(baselineLibraries);
  const central = baselineLibraries.find((lib) => lib.category === 'central');
  for (const row of readUbRows(html)) {
    if (isUsefulLibraryRow(row.name) && row.rawHours) applyRow(merge, row, baselineLibraries, central);
  }
  return merge.result();
}
