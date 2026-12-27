/**
 * The built server, as the image runs it: the bundle reads its pages on a thread whose file lies beside it, and the image
 * copies every file the build writes. The server is built and started against stub upstreams; nothing leaves the machine.
 */
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { healthyUpstreams } from '../server/syncStubs.ts';

const REPO_ROOT = path.resolve(import.meta.dirname, '../..');
let built = '';

beforeAll(() => {
  built = fs.mkdtempSync(path.join(os.tmpdir(), 'wandelgang-bundle-'));
  execFileSync('npm', ['run', '--silent', 'build:server', '--', `--outdir=${built}`], { cwd: REPO_ROOT, stdio: 'pipe' });
}, 120_000);
afterAll(() => fs.rmSync(built, { recursive: true, force: true }));

/** Replaces fetch in the server process before it starts: the stub pages, and an error for every other address. */
function stubScript(): string {
  const { mensa, hours, ukino, tuHome, tuProgram, hm, sports, news } = healthyUpstreams();
  const answers = [
    ['studierendenwerk', mensa],
    ['ub.lmu.de', hours],
    ['u-kino.de', ukino],
    ['unifilm.de', hm],
    ['tu-film.de/program/', tuProgram],
    ['tu-film.de', tuHome],
    ['multi-search', JSON.stringify(sports)],
    ['zhs-muenchen.de', ''],
    ['lmu.de/api/', JSON.stringify(news)],
  ];
  return `const answers = ${JSON.stringify(answers)};
const local = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = String(input);
  if (url.startsWith('http://127.0.0.1:')) return local(input, init);
  const answer = answers.find(([part]) => url.includes(part));
  if (!answer) throw new Error('No stub for ' + url);
  return new Response(answer[1], { status: 200 });
};`;
}

async function freePort(): Promise<number> {
  const probe = net.createServer();
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address() as net.AddressInfo;
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

interface SourceStatus {
  source: string;
  lastSuccessAt: string | null;
  lastError: string | null;
}

/** The statuses once every source has finished its run, or what was there after 30 s. */
async function firstRuns(port: number): Promise<SourceStatus[]> {
  let sources: SourceStatus[] = [];
  const until = Date.now() + 30_000;
  while (Date.now() < until && !(sources.length === 5 && sources.every((entry) => entry.lastSuccessAt ?? entry.lastError))) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    try {
      const health = (await (await fetch(`http://127.0.0.1:${port}/api/health`)).json()) as { sources: SourceStatus[] };
      sources = health.sources;
    } catch {
      // Not listening yet
    }
  }
  return sources;
}

describe('the built server', () => {
  it('reads the pages of every source on its page thread', async () => {
    const stub = path.join(built, 'stub.cjs');
    fs.writeFileSync(stub, stubScript());
    const port = await freePort();
    const server = spawn(process.execPath, ['--require', stub, path.join(built, 'server.cjs')], {
      cwd: REPO_ROOT,
      // Nothing of this machine's environment: no key of a language model, no real address
      env: {
        PATH: process.env['PATH'],
        NODE_PATH: path.join(REPO_ROOT, 'node_modules'),
        NODE_ENV: 'development',
        PORT: String(port),
        DATABASE_PATH: path.join(built, 'wandelgang.db'),
        FETCH_ON_STARTUP: 'true',
        REFRESH_INTERVAL_MINUTES: '0',
      },
      stdio: 'ignore',
    });
    try {
      const sources = await firstRuns(port);
      expect(sources.map((entry) => [entry.source, entry.lastError]).sort()).toEqual(
        ['cinema', 'libraries', 'mensa', 'news', 'sports'].map((source) => [source, null])
      );
    } finally {
      server.kill();
    }
  }, 60_000);

  it('has every file of the build copied into the image, the page thread among them', () => {
    const files = fs.readdirSync(built).filter((name) => name.endsWith('.cjs') && name !== 'stub.cjs');
    expect(files.sort()).toEqual(['parseWorker.cjs', 'server.cjs']);
    const dockerfile = fs.readFileSync(path.join(REPO_ROOT, 'Dockerfile'), 'utf8');
    for (const name of files) expect(dockerfile).toContain(`COPY --from=builder /app/dist-server/${name} ./dist-server/${name}`);
  });
});
