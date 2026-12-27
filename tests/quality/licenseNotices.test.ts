/**
 * Build-time license notices for the web bundle (licenses.txt): package roots from module ids, the notice of one
 * package, and the formatted document.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { formatLicenseNotices, packageRootsOf, readPackageNotice } from '../../packages/web/build/licenseNotices.ts';

describe('packageRootsOf', () => {
  it('finds the innermost package of plain, scoped, nested, virtual and query ids and skips own code', () => {
    const roots = packageRootsOf([
      '/repo/node_modules/react/index.js',
      '/repo/node_modules/react/cjs/react.production.js',
      '/repo/node_modules/@lingui/core/dist/index.mjs',
      '/repo/node_modules/a/node_modules/b/lib/x.js',
      '\0/repo/node_modules/zod/v4/index.js?commonjs-proxy',
      'C:\\repo\\node_modules\\zustand\\esm\\index.mjs',
      '/repo/packages/web/src/main.tsx',
      '/repo/node_modules/broken',
    ]);
    expect([...roots].sort()).toEqual(
      [
        'C:/repo/node_modules/zustand',
        '/repo/node_modules/@lingui/core',
        '/repo/node_modules/a/node_modules/b',
        '/repo/node_modules/react',
        '/repo/node_modules/zod',
      ].sort()
    );
  });
});

describe('readPackageNotice and formatLicenseNotices', () => {
  const dirs: string[] = [];
  afterEach(() => {
    while (dirs.length > 0) fs.rmSync(dirs.pop() ?? '', { recursive: true, force: true });
  });

  function fakePackage(manifest: Record<string, unknown>, licenseFile?: [string, string]): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wandelgang-license-'));
    dirs.push(dir);
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify(manifest));
    if (licenseFile) fs.writeFileSync(path.join(dir, licenseFile[0]), licenseFile[1]);
    return dir;
  }

  it('reads the manifest and any common license file name', () => {
    const dir = fakePackage({ name: 'tiny', version: '1.2.3', license: 'MIT' }, ['LICENSE.md', ' MIT License\n\nCopyright (c) Tiny \n']);
    expect(readPackageNotice(dir)).toEqual({ name: 'tiny', version: '1.2.3', license: 'MIT', text: 'MIT License\n\nCopyright (c) Tiny' });
  });

  it('understands the old licenses array and a package without a license file', () => {
    const dir = fakePackage({ name: 'old', version: '0.1.0', licenses: [{ type: 'BSD-2-Clause' }, { type: 'MIT' }] });
    expect(readPackageNotice(dir)).toEqual({ name: 'old', version: '0.1.0', license: 'BSD-2-Clause OR MIT', text: null });
    expect(readPackageNotice(path.join(dir, 'missing'))).toBeNull();
  });

  it('lists each package once, sorted, after the header', () => {
    const text = formatLicenseNotices(
      [
        { name: 'zeta', version: '1.0.0', license: 'ISC', text: 'ISC text' },
        { name: 'alpha', version: '2.0.0', license: 'MIT', text: null },
        { name: 'zeta', version: '1.0.0', license: 'ISC', text: 'ISC text' },
      ],
      'Header'
    );
    expect(text.startsWith('Header\n')).toBe(true);
    expect(text.indexOf('alpha 2.0.0 (MIT)')).toBeLessThan(text.indexOf('zeta 1.0.0 (ISC)'));
    expect(text.match(/zeta 1\.0\.0/g)).toHaveLength(1);
    expect(text).toContain('The package ships no license file; its license is named above.');
  });
});
