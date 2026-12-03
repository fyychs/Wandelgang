#!/usr/bin/env node
/**
 * Validates all editable KISS JSON catalog files (ADR 0004) against their shared Zod schemas,
 * checks unique IDs across every collection, and verifies that every building ID in
 * roomfinder-aliases.json exists in roomfinder.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { CATALOG_FILENAMES, loadCatalogFromDisk } from '../packages/server/src/catalog/catalogLoader.ts';

const repoRoot = path.resolve(import.meta.dirname, '..');
const targetDir = path.resolve(process.argv[2] ?? process.env.CATALOG_DIR ?? path.join(repoRoot, 'packages/server/src/data/catalog'));

function assertUniqueIds(label, items) {
  const seen = new Set();
  const dupes = [];
  for (const item of items) {
    if (seen.has(item.id)) dupes.push(item.id);
    seen.add(item.id);
  }
  if (dupes.length > 0) {
    throw new Error(`Duplicate IDs in ${label}: ${dupes.join(', ')}`);
  }
}

function main() {
  if (!fs.existsSync(targetDir) || !fs.statSync(targetDir).isDirectory()) {
    throw new Error(`Catalog directory does not exist: ${targetDir}`);
  }

  for (const file of CATALOG_FILENAMES) {
    const full = path.join(targetDir, file);
    if (!fs.existsSync(full)) {
      throw new Error(`Missing catalog file: ${full}`);
    }
  }

  const snapshot = loadCatalogFromDisk({ bundledDir: targetDir, overrideDir: null });
  const { data, status } = snapshot;

  assertUniqueIds('canteens.json', data.canteens);
  assertUniqueIds('libraries.json', data.libraries);
  assertUniqueIds('links.json', data.links);
  assertUniqueIds('benefits.json', data.benefits);
  assertUniqueIds('clubs.json', data.clubs);
  assertUniqueIds('timeline.json (semesters)', data.semesters);
  assertUniqueIds('timeline.json (events)', data.timelineEvents);

  const semesterIds = new Set(data.semesters.map((s) => s.id));
  for (const event of data.timelineEvents) {
    if (!semesterIds.has(event.semesterId)) {
      throw new Error(`timeline.json event "${event.id}" references unknown semesterId "${event.semesterId}"`);
    }
  }

  const rfSeedPath = path.join(repoRoot, 'packages/server/src/data/roomfinder.json');
  if (fs.existsSync(rfSeedPath)) {
    const rf = JSON.parse(fs.readFileSync(rfSeedPath, 'utf8'));
    const validIds = new Set(rf.buildings.map((b) => b.id));
    const unknownIds = Object.keys(data.roomfinderAliases).filter((id) => !validIds.has(id));
    if (unknownIds.length > 0) {
      throw new Error(`roomfinder-aliases.json references unknown building IDs: ${unknownIds.join(', ')}`);
    }
  }

  console.log(
    `Catalog valid (${targetDir}): ${status.counts.canteens} canteens, ${status.counts.libraries} libraries, ` +
      `${status.counts.links} links, ${status.counts.benefits} benefits, ${status.counts.clubs} clubs, ` +
      `${status.counts.semesters} semesters, ${status.counts.roomfinderAliases} roomfinder aliases.`
  );
}

try {
  main();
} catch (err) {
  console.error(`Catalog validation failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
