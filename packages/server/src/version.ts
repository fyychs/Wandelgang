/**
 * Single source of truth for the application version (S4): reads the root VERSION file once.
 */
import fs from 'node:fs';
import path from 'node:path';

let cachedVersion: string | null = null;

/** Returns the semantic version from the repository root VERSION file. */
export function readAppVersion(): string {
  if (cachedVersion !== null) return cachedVersion;
  const entryDir = process.argv[1] ? path.dirname(path.resolve(process.argv[1])) : process.cwd();
  const candidates = [
    path.resolve(process.cwd(), 'VERSION'),
    path.resolve(entryDir, '../VERSION'),
    path.resolve(entryDir, '../../../VERSION'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      const value = fs.readFileSync(candidate, 'utf8').trim();
      if (value.length > 0) {
        cachedVersion = value;
        return cachedVersion;
      }
    }
  }
  cachedVersion = '0.1.0';
  return cachedVersion;
}
