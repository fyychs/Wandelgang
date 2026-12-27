/**
 * The deploy script's remote steps (scripts/deploy-home.mjs), read as text: it runs only against a real server.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const script = fs.readFileSync(path.resolve(import.meta.dirname, '../../scripts/deploy-home.mjs'), 'utf8');

describe('deploy-home.mjs', () => {
  it('writes the new .env with the secrets mode from its first byte', () => {
    const rewrite = script.split('\n').find((line) => line.includes('> .env.next'));
    expect(rewrite).toMatch(/umask 077 && .*> \.env\.next/);
  });

  it('waits for the image export as well as the import before it goes on', () => {
    expect(script).toMatch(/Promise\.all\(\[ended\(save, .*\), ended\(load, .*\)\]\)/);
  });

  it('removes older images on the server and on this machine only once the new one runs healthy, asks git first, and never prunes or forces (S46)', () => {
    const healthy = script.indexOf('runs healthy on');
    expect(healthy).toBeGreaterThan(script.indexOf("health !== 'healthy'"));
    expect(script.indexOf("removeOlderImages(host, 'docker', ssh, [tagOf(image), tagOf(running)])")).toBeGreaterThan(healthy);
    expect(script.indexOf("removeOlderImages('this machine', tool,")).toBeGreaterThan(healthy);
    expect(script.indexOf("['branch', '-r', '--contains', commit]")).toBeGreaterThan(0);
    expect(script.indexOf('const removable = older.filter((old) => onRemote(old.commit))')).toBeGreaterThan(
      script.indexOf('if (!fetchRemote())')
    );
    expect(script).toMatch(/\$\{cli\} image rm "\$\{REPOSITORY\}:\$tag"/);
    expect(script).not.toMatch(/\b(?:image|system|builder|container) prune\b|image rm -f|\brmi\b|--force/);
  });
});
