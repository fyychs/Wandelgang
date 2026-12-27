import { fc, test } from '@fast-check/vitest';
import { describe, expect, it } from 'vitest';
import { compareSemanticVersions, isNewerVersion, normalizeVersionLabel, parseSemanticVersion } from '@wandelgang/shared';

describe('semantic version comparison (S48)', () => {
  it('normalizes leading v prefixes and surrounding whitespace', () => {
    expect(normalizeVersionLabel('0.1.17')).toBe('0.1.17');
    expect(normalizeVersionLabel('v0.1.17')).toBe('0.1.17');
    expect(normalizeVersionLabel(' V1.2.3 ')).toBe('1.2.3');
  });

  it('parses valid semver cores and rejects invalid strings', () => {
    expect(parseSemanticVersion('0.1.17')).toEqual([0, 1, 17]);
    expect(parseSemanticVersion('v2.4')).toEqual([2, 4, 0]);
    expect(parseSemanticVersion('1.2.3-rc.1')).toEqual([1, 2, 3]);
    expect(parseSemanticVersion('1.2.3+build.9')).toEqual([1, 2, 3]);
    expect(parseSemanticVersion('')).toBeNull();
    expect(parseSemanticVersion('dev')).toBeNull();
    expect(parseSemanticVersion('1.x.3')).toBeNull();
  });

  it('reports strictly newer versions only', () => {
    expect(isNewerVersion('0.1.18', '0.1.17')).toBe(true);
    expect(isNewerVersion('0.2.0', '0.1.99')).toBe(true);
    expect(isNewerVersion('1.0.0', '0.9.9')).toBe(true);
    expect(isNewerVersion('v0.1.18', '0.1.17')).toBe(true);

    expect(isNewerVersion('0.1.17', '0.1.17')).toBe(false);
    expect(isNewerVersion('0.1.16', '0.1.17')).toBe(false);
    expect(isNewerVersion('', '0.1.17')).toBe(false);
    expect(isNewerVersion('0.1.18', '')).toBe(false);
    expect(isNewerVersion('dev', '0.1.17')).toBe(false);
  });

  const versionTuple = fc.tuple(fc.nat(99), fc.nat(99), fc.nat(99));
  const formatTuple = ([major, minor, patch]: readonly [number, number, number]) => `${major}.${minor}.${patch}`;

  test.prop([versionTuple, versionTuple])('forms a strict antisymmetric order invariant to v prefixes', (left, right) => {
    const a = formatTuple(left);
    const b = formatTuple(right);
    const forward = compareSemanticVersions(a, b);
    const reverse = compareSemanticVersions(b, a);

    expect(forward).toBe(-reverse);
    expect(compareSemanticVersions(`v${a}`, b)).toBe(forward);
    expect(isNewerVersion(a, a)).toBe(false);
    expect(isNewerVersion(a, b)).toBe(forward === 1);
  });
});
