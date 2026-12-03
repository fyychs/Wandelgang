/**
 * Semantic version parsing and comparison for the S48 update notice (AMSY components/Aktualisierung).
 * Pure logic with zero platform dependencies (S36): compares major/minor/patch tuples strictly so
 * the notice appears only when the server runs a strictly newer release than the loaded client bundle.
 */

export type SemanticVersion = readonly [number, number, number];

const SEMVER_CORE_RE = /^[vV]?(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:[-+].*)?$/;

/** Strips surrounding whitespace and a leading "v" prefix so display labels never duplicate "v". */
export function normalizeVersionLabel(raw: string): string {
  return raw.trim().replace(/^[vV]/, '');
}

/** Parses a semantic version core (e.g. "0.1.17", "v1.2", "1.2.3-rc.1") into a numeric triple, or null when invalid. */
export function parseSemanticVersion(raw: string): SemanticVersion | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  const match = SEMVER_CORE_RE.exec(trimmed);
  if (!match?.[1]) return null;
  const major = Number.parseInt(match[1], 10);
  const minor = match[2] ? Number.parseInt(match[2], 10) : 0;
  const patch = match[3] ? Number.parseInt(match[3], 10) : 0;
  if (!Number.isSafeInteger(major) || !Number.isSafeInteger(minor) || !Number.isSafeInteger(patch)) {
    return null;
  }
  return [major, minor, patch];
}

/**
 * Compares two semantic version strings.
 * Returns 1 when `left > right`, -1 when `left < right`, and 0 when equal or either side is unparseable.
 */
export function compareSemanticVersions(left: string, right: string): -1 | 0 | 1 {
  const a = parseSemanticVersion(left);
  const b = parseSemanticVersion(right);
  if (!a || !b) return 0;
  for (let i = 0; i < 3; i += 1) {
    const leftPart = a[i] ?? 0;
    const rightPart = b[i] ?? 0;
    if (leftPart > rightPart) return 1;
    if (leftPart < rightPart) return -1;
  }
  return 0;
}

/** Returns true strictly when both strings parse as valid versions and `candidate` is newer than `current`. */
export function isNewerVersion(candidate: string, current: string): boolean {
  return compareSemanticVersions(candidate, current) === 1;
}
