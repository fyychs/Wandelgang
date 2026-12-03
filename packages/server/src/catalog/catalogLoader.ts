/**
 * Loads and Zod-validates the editable KISS JSON catalog files (ADR 0004) from the bundled seed
 * directory with optional per-file overrides from CATALOG_DIR, supporting hot reload without restart.
 * The JSON files are the only source of catalog data (S38): there is no code-level copy to fall back to.
 * Error messages name the file and the JSON path but never a server directory, because /api/sync/refresh returns them.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { z } from 'zod';
import {
  BenefitsCatalogFileSchema,
  CanteensCatalogFileSchema,
  ClubsCatalogFileSchema,
  LibrariesCatalogFileSchema,
  LinksCatalogFileSchema,
  RoomfinderAliasesCatalogFileSchema,
  TimelineCatalogFileSchema,
  type CatalogStatus,
  type EditableCatalogData,
} from '@wandelgang/shared';

export const CATALOG_FILENAMES = [
  'canteens.json',
  'libraries.json',
  'links.json',
  'benefits.json',
  'clubs.json',
  'timeline.json',
  'roomfinder-aliases.json',
] as const;

export type CatalogFilename = (typeof CATALOG_FILENAMES)[number];

export interface CatalogSnapshot {
  data: EditableCatalogData;
  status: CatalogStatus;
}

export type CatalogReloadResult = { ok: true; status: CatalogStatus } | { ok: false; error: string };

export interface CatalogStore {
  get(): EditableCatalogData;
  getStatus(): CatalogStatus;
  reload(): CatalogReloadResult;
}

export interface CreateCatalogStoreOptions {
  overrideDir?: string | null;
  bundledDir?: string | null;
}

interface CatalogDirs {
  bundledDir: string | null;
  overrideDir: string | null;
}

/** Resolves the bundled JSON catalog directory across dev (`src/data/catalog`) and Docker (`data-seed/catalog`). */
export function resolveBundledCatalogDir(): string | null {
  const entryDir = process.argv[1] ? path.dirname(path.resolve(process.argv[1])) : process.cwd();
  const candidates = [
    path.resolve(process.cwd(), 'packages/server/src/data/catalog'),
    path.resolve(process.cwd(), 'data-seed/catalog'),
    path.resolve(entryDir, '../data-seed/catalog'),
    path.resolve(entryDir, '../data/catalog'),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) ?? null;
}

function readJsonFile<T>(filePath: string, schema: z.ZodType<T>, label: string): T {
  let text: string;
  try {
    text = fs.readFileSync(filePath, 'utf8');
  } catch (err) {
    const code = err instanceof Error && 'code' in err ? String(err.code) : 'unknown error';
    throw new Error(`${label}: cannot read the file (${code})`);
  }

  let raw: unknown;
  try {
    raw = JSON.parse(text) as unknown;
  } catch (err) {
    throw new Error(`${label}: invalid JSON (${err instanceof Error ? err.message : String(err)})`);
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue ? `${issue.path.join('.') || 'root'}: ${issue.message}` : parsed.error.message;
    throw new Error(`${label}: schema validation failed at ${where}`);
  }
  return parsed.data;
}

function resolveCatalogFile(filename: CatalogFilename, dirs: CatalogDirs): { filePath: string; isOverride: boolean } | null {
  if (dirs.overrideDir) {
    const candidate = path.join(dirs.overrideDir, filename);
    if (fs.existsSync(candidate)) return { filePath: candidate, isOverride: true };
  }
  if (dirs.bundledDir) {
    const candidate = path.join(dirs.bundledDir, filename);
    if (fs.existsSync(candidate)) return { filePath: candidate, isOverride: false };
  }
  return null;
}

function loadSection<T>(filename: CatalogFilename, schema: z.ZodType<T>, dirs: CatalogDirs, overriddenFiles: string[]): T {
  const resolved = resolveCatalogFile(filename, dirs);
  if (!resolved) {
    throw new Error(`${filename}: file not found in the bundled catalog or in CATALOG_DIR`);
  }
  const parsed = readJsonFile(resolved.filePath, schema, resolved.isOverride ? `${filename} (CATALOG_DIR)` : filename);
  if (resolved.isOverride) overriddenFiles.push(filename);
  return parsed;
}

/** Loads and validates all seven editable JSON catalog files from disk; throws on the first missing or invalid file. */
export function loadCatalogFromDisk(options: CreateCatalogStoreOptions = {}): CatalogSnapshot {
  const dirs: CatalogDirs = {
    bundledDir: options.bundledDir === undefined ? resolveBundledCatalogDir() : options.bundledDir,
    overrideDir: options.overrideDir ?? null,
  };
  const overriddenFiles: string[] = [];

  const canteensFile = loadSection('canteens.json', CanteensCatalogFileSchema, dirs, overriddenFiles);
  const librariesFile = loadSection('libraries.json', LibrariesCatalogFileSchema, dirs, overriddenFiles);
  const linksFile = loadSection('links.json', LinksCatalogFileSchema, dirs, overriddenFiles);
  const benefitsFile = loadSection('benefits.json', BenefitsCatalogFileSchema, dirs, overriddenFiles);
  const clubsFile = loadSection('clubs.json', ClubsCatalogFileSchema, dirs, overriddenFiles);
  const timelineFile = loadSection('timeline.json', TimelineCatalogFileSchema, dirs, overriddenFiles);
  const aliasesFile = loadSection('roomfinder-aliases.json', RoomfinderAliasesCatalogFileSchema, dirs, overriddenFiles);

  const data: EditableCatalogData = {
    canteens: canteensFile.canteens,
    libraries: librariesFile.libraries,
    links: linksFile.links,
    benefits: benefitsFile.benefits,
    clubs: clubsFile.clubs,
    semesters: timelineFile.semesters,
    timelineEvents: timelineFile.events,
    roomfinderAliases: aliasesFile.aliasesByBuildingId,
  };

  const aliasEntryCount = Object.values(data.roomfinderAliases).reduce((sum, items) => sum + items.length, 0);
  const status: CatalogStatus = {
    overrideActive: overriddenFiles.length > 0,
    overriddenFiles,
    counts: {
      canteens: data.canteens.length,
      libraries: data.libraries.length,
      links: data.links.length,
      benefits: data.benefits.length,
      clubs: data.clubs.length,
      semesters: data.semesters.length,
      roomfinderAliases: aliasEntryCount,
    },
  };

  return { data, status };
}

/**
 * Creates an in-memory CatalogStore. The first load throws so a broken catalog stops the server at start (S40);
 * a later reload swaps the data atomically on success and keeps the previous data on any error.
 */
export function createCatalogStore(options: CreateCatalogStoreOptions = {}): CatalogStore {
  let snapshot = loadCatalogFromDisk(options);

  return {
    get(): EditableCatalogData {
      return snapshot.data;
    },
    getStatus(): CatalogStatus {
      return snapshot.status;
    },
    reload(): CatalogReloadResult {
      try {
        snapshot = loadCatalogFromDisk(options);
        return { ok: true, status: snapshot.status };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    },
  };
}
