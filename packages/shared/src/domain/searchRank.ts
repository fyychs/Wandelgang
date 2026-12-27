/**
 * Pure diacritic-, German-umlaut-, and street/room-code-aware search normalization and deterministic ranking.
 */

/** Normalizes text for case-, accent-, and German-umlaut-insensitive search matching. */
export function normalizeSearchText(input: string): string {
  return input
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Strips leading zeros from digit runs that start the key or directly follow a letter. Because this
 * runs after punctuation removal, it applies identically to glued (`N071`), spaced (`N 071`), and
 * zero-padded (`N 71`) forms on both the query side and the indexed side (v2 of the compact
 * normalizer; `COMPACT_NORMALIZER_VERSION` in `database.ts` must be bumped on any further change).
 */
function stripLeadingZeros(compactText: string): string {
  return compactText.replace(/(^|[a-z])0+(?=\d)/g, '$1');
}

/**
 * Produces a compact search key that ignores spaces, punctuation, German street abbreviations
 * (`straße`/`strasse` -> `str`), and leading zeros on digit runs (`03` -> `3`).
 * Examples: `"M 118"`, `"M118"`, and `"M 0118"` all normalize to `"m118"`; `"Schellingstr. 03"` and
 * `"Schellingstraße 3"` both normalize to `"schellingstr3"`. Distinct structured codes stay
 * distinct: `"M 118"` -> `"m118"` but `"M 01.018"` -> `"m1018"`.
 */
export function normalizeCompactSearchText(input: string): string {
  const compacted = normalizeSearchText(input).replace(/[^a-z0-9]+/g, '');
  return stripLeadingZeros(compacted.replace(/strasse/g, 'str'));
}

/** Splits a user query into normalized alphanumeric tokens for multi-word fallback search. */
export function tokenizeSearchQuery(input: string): string[] {
  const normalized = normalizeSearchText(input).replace(/strasse\b/g, 'str');
  return normalized
    .split(/[^a-z0-9]+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 0)
    .map(stripLeadingZeros);
}

/**
 * Scores a candidate against a query: 100 exact primary match, 80 primary prefix, 60 primary word match,
 * 45 primary substring, 30 secondary match, 0 no match.
 */
export function scoreTextMatch(query: string, primary: string, secondary: readonly string[] = []): number {
  const q = normalizeSearchText(query);
  if (q.length === 0) return 1;
  const p = normalizeSearchText(primary);
  if (p === q) return 100;
  if (p.startsWith(q)) return 80;
  if (p.split(/[\s\-/.,()]+/).some((word) => word.startsWith(q))) return 60;
  if (p.includes(q)) return 45;
  const compactQ = normalizeCompactSearchText(query);
  if (compactQ.length > 0 && normalizeCompactSearchText(primary).includes(compactQ)) return 42;
  for (const field of secondary) {
    const s = normalizeSearchText(field);
    if (s === q) return 40;
    if (s.includes(q)) return 30;
    if (compactQ.length > 0 && normalizeCompactSearchText(field).includes(compactQ)) return 28;
  }
  return 0;
}

/** Returns items matching a query ordered by descending score while preserving relative ties. */
export function rankByQuery<T>(
  items: readonly T[],
  query: string,
  extract: (item: T) => { primary: string; secondary?: readonly string[] }
): T[] {
  const trimmed = normalizeSearchText(query);
  if (trimmed.length === 0) return [...items];

  const scored = items
    .map((item, index) => {
      const fields = extract(item);
      return { item, index, score: scoreTextMatch(trimmed, fields.primary, fields.secondary ?? []) };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index);

  return scored.map((entry) => entry.item);
}
