/**
 * Collects the license notices of the npm packages whose code ends up in the web bundle, for `licenses.txt` next to the
 * app. MIT, ISC, BSD and Apache-2.0 ask that their notice travels with every copy of the code, and the minified bundle
 * drops the comments that carried it. Runs at build time only (vite.config.ts, licensesPlugin).
 */
import fs from 'node:fs';
import path from 'node:path';

export interface PackageNotice {
  name: string;
  version: string;
  license: string;
  text: string | null;
}

const LICENSE_FILE = /^(licen[cs]e|copying)(\.(md|txt))?$/i;
const NODE_MODULES = '/node_modules/';

/** Maps bundled module ids to the root folder of the npm package each comes from (the innermost node_modules). */
export function packageRootsOf(moduleIds: Iterable<string>): Set<string> {
  const roots = new Set<string>();
  for (const raw of moduleIds) {
    const id = raw.replace(/\\/g, '/').replace(/^\0/, '').split('?')[0] ?? '';
    const marker = id.lastIndexOf(NODE_MODULES);
    if (marker < 0) continue;
    const segments = id.slice(marker + NODE_MODULES.length).split('/');
    const nameParts = segments[0]?.startsWith('@') ? segments.slice(0, 2) : segments.slice(0, 1);
    if (nameParts.length === 0 || nameParts.some((part) => part.length === 0) || segments.length <= nameParts.length) continue;
    roots.add(`${id.slice(0, marker)}${NODE_MODULES}${nameParts.join('/')}`);
  }
  return roots;
}

function licenseOf(manifest: Record<string, unknown>): string {
  if (typeof manifest.license === 'string') return manifest.license;
  const legacy = manifest.licenses;
  if (Array.isArray(legacy)) {
    const types = legacy.map((entry: unknown) => (entry as { type?: unknown }).type).filter((type) => typeof type === 'string');
    if (types.length > 0) return types.join(' OR ');
  }
  return 'see the package';
}

/** Reads name, version, license and license text of the package in root; null when it has no package.json. */
export function readPackageNotice(root: string): PackageNotice | null {
  const manifestPath = path.join(root, 'package.json');
  if (!fs.existsSync(manifestPath)) return null;
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Record<string, unknown>;
  const licenseFile = fs.readdirSync(root).find((file) => LICENSE_FILE.test(file));
  return {
    name: typeof manifest.name === 'string' ? manifest.name : path.basename(root),
    version: typeof manifest.version === 'string' ? manifest.version : 'unknown',
    license: licenseOf(manifest),
    text: licenseFile ? fs.readFileSync(path.join(root, licenseFile), 'utf8').trim() : null,
  };
}

/** One plain-text document: the header, then each package once, sorted by name, with its license text. */
export function formatLicenseNotices(notices: readonly PackageNotice[], header: string): string {
  const unique = new Map(notices.map((notice) => [`${notice.name}@${notice.version}`, notice]));
  const sections = [...unique.values()]
    .sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version))
    .map((notice) => {
      const body = notice.text ?? 'The package ships no license file; its license is named above.';
      return `${notice.name} ${notice.version} (${notice.license})\n\n${body}\n`;
    });
  return [header.trim(), ...sections].join(`\n${'-'.repeat(80)}\n\n`);
}
