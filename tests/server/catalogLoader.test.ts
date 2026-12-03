import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { ResourceLink } from '@wandelgang/shared';
import {
  createCatalogStore,
  loadCatalogFromDisk,
  resolveBundledCatalogDir,
  type CatalogFilename,
} from '../../packages/server/src/catalog/catalogLoader.ts';

const EXPECTED_COUNTS = {
  canteens: 32,
  libraries: 23,
  links: 16,
  benefits: 14,
  clubs: 19,
  semesters: 5,
  roomfinderAliases: 76,
} as const;

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wandelgang-catalog-test-'));
  tempDirs.push(dir);
  return dir;
}

afterAll(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop() ?? '', { recursive: true, force: true });
  }
});

function bundledCatalogDir(): string {
  const dir = resolveBundledCatalogDir();
  if (dir === null) {
    throw new Error('Bundled catalog directory not found; run vitest from the repository root');
  }
  return dir;
}

function readBundledJson(filename: CatalogFilename): Record<string, unknown> {
  return JSON.parse(fs.readFileSync(path.join(bundledCatalogDir(), filename), 'utf8')) as Record<string, unknown>;
}

/** Returns the thrown error; its message reaches /api/sync/refresh clients, so it must not leak server paths. */
function captureLoadError(fn: () => void): Error {
  try {
    fn();
  } catch (err) {
    return err instanceof Error ? err : new Error(String(err));
  }
  return new Error('loadCatalogFromDisk did not throw');
}

const OVERRIDE_LINK: ResourceLink = {
  id: 'test-override-link',
  category: 'study',
  title: { en: 'Override Link', de: 'Override-Link' },
  description: { en: 'Exists only in the override directory', de: 'Existiert nur im Override-Verzeichnis' },
  url: 'https://www.lmu.de/',
  facultyIds: [],
};

function writeOverrideLinks(dir: string, extraLinks: readonly ResourceLink[]): void {
  const bundled = readBundledJson('links.json') as { version: number; links: ResourceLink[] };
  fs.writeFileSync(path.join(dir, 'links.json'), JSON.stringify({ ...bundled, links: [...bundled.links, ...extraLinks] }));
}

describe('loadCatalogFromDisk', () => {
  it('loads the bundled catalog with the expected counts and no override active', () => {
    const { data, status } = loadCatalogFromDisk();

    expect(status.overrideActive).toBe(false);
    expect(status.overriddenFiles).toEqual([]);
    expect(status.counts).toEqual(EXPECTED_COUNTS);
    expect(data.canteens).toHaveLength(32);
    expect(data.links.at(-1)?.id).not.toBe('test-override-link');
  });

  it('lets a CATALOG_DIR override file win while every other file stays bundled', () => {
    const overrideDir = makeTempDir();
    writeOverrideLinks(overrideDir, [OVERRIDE_LINK]);

    const { data, status } = loadCatalogFromDisk({ overrideDir });

    expect(status.overrideActive).toBe(true);
    expect(status.overriddenFiles).toEqual(['links.json']);
    expect(status.counts.links).toBe(17);
    expect(data.links).toHaveLength(17);
    expect(data.links.at(-1)?.id).toBe('test-override-link');
    expect(data.canteens).toHaveLength(32);
    expect(status.counts.canteens).toBe(32);
  });

  it('throws on a missing file, naming only the file and never a server path', () => {
    const emptyDir = makeTempDir();
    const emptyError = captureLoadError(() => loadCatalogFromDisk({ bundledDir: emptyDir }));
    expect(emptyError.message).toMatch(/canteens\.json/);
    expect(emptyError.message).toContain('file not found');
    expect(emptyError.message).not.toMatch(/\/|\\/);

    const partialDir = makeTempDir();
    fs.cpSync(bundledCatalogDir(), partialDir, { recursive: true });
    fs.rmSync(path.join(partialDir, 'links.json'));
    const missingLinksError = captureLoadError(() => loadCatalogFromDisk({ bundledDir: partialDir }));
    expect(missingLinksError.message).toMatch(/links\.json/);
    expect(missingLinksError.message).not.toMatch(/\/|\\/);
  });

  it('throws on invalid JSON with the file name but without a server path', () => {
    const overrideDir = makeTempDir();
    fs.writeFileSync(path.join(overrideDir, 'links.json'), '{"links": [}');

    const err = captureLoadError(() => loadCatalogFromDisk({ overrideDir }));

    expect(err.message).toMatch(/links\.json/);
    expect(err.message).toContain('invalid JSON');
    expect(err.message).not.toMatch(/\/|\\/);
  });

  it('throws on Zod violations with the file name and JSON path but without a server path', () => {
    const canteenDir = makeTempDir();
    const canteensFile = readBundledJson('canteens.json') as { canteens: Array<Record<string, unknown>> };
    canteensFile.canteens[2]!.type = 'brauhaus';
    fs.writeFileSync(path.join(canteenDir, 'canteens.json'), JSON.stringify(canteensFile));
    const canteenError = captureLoadError(() => loadCatalogFromDisk({ overrideDir: canteenDir }));
    expect(canteenError.message).toMatch(/canteens\.json/);
    expect(canteenError.message).toMatch(/canteens\.2\.type/);
    expect(canteenError.message).not.toMatch(/\/|\\/);

    const librariesDir = makeTempDir();
    const librariesFile = readBundledJson('libraries.json') as { libraries: Array<Record<string, unknown>> };
    librariesFile.libraries[2]!.websiteUrl = 'not a url';
    fs.writeFileSync(path.join(librariesDir, 'libraries.json'), JSON.stringify(librariesFile));
    const libraryError = captureLoadError(() => loadCatalogFromDisk({ overrideDir: librariesDir }));
    expect(libraryError.message).toMatch(/libraries\.json/);
    expect(libraryError.message).toMatch(/libraries\.2\.websiteUrl/);
    expect(libraryError.message).not.toMatch(/\/|\\/);
  });
});

describe('createCatalogStore', () => {
  it('reloads override data on demand and keeps the previous snapshot when the catalog breaks', () => {
    const overrideDir = makeTempDir();
    writeOverrideLinks(overrideDir, [OVERRIDE_LINK]);
    const store = createCatalogStore({ overrideDir, bundledDir: bundledCatalogDir() });

    expect(store.get().links).toHaveLength(17);
    expect(store.getStatus()).toMatchObject({ overrideActive: true, overriddenFiles: ['links.json'] });

    writeOverrideLinks(overrideDir, [OVERRIDE_LINK, { ...OVERRIDE_LINK, id: 'test-override-link-2' }]);
    const reloaded = store.reload();
    expect(reloaded).toMatchObject({ ok: true });
    expect(store.get().links).toHaveLength(18);
    expect(store.getStatus().counts.links).toBe(18);
    expect(store.get().canteens).toHaveLength(32);

    fs.writeFileSync(path.join(overrideDir, 'links.json'), '{"links": [}');
    const failed = store.reload();
    expect(failed).toEqual({ ok: false, error: expect.stringMatching(/links\.json/) });
    expect(store.get().links).toHaveLength(18);
    expect(store.getStatus().counts.links).toBe(18);
  });
});
