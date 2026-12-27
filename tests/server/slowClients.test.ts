/**
 * Clients that ask and do not read, or barely: what one address can have waiting, how long an answer may wait, and that
 * ordinary visits and the operator's refresh are not touched. Real sockets against createApp, with short limits.
 */
import fs from 'node:fs';
import http from 'node:http';
import type net from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../../packages/server/src/app.ts';
import { loadServerConfig } from '../../packages/server/src/config.ts';
import { openDatabase } from '../../packages/server/src/db/database.ts';
import { boundConnections, SLOW_CLIENT_LIMITS } from '../../packages/server/src/slowClients.ts';
import { askAndNeverRead, fetchRaw, listen, writeWebBuild, type LocalServer } from './localServer.ts';

/** Larger than the kernel's buffers on both ends, so an unread answer stays with the server. */
const HUGE = 24 * 1024 * 1024;
const HUGE_PATH = '/assets/huge.js';
const VISIT = [
  '/',
  '/theme-init.js',
  '/assets/app.js',
  '/assets/app.css',
  '/assets/messages.js',
  '/manifest.json',
  '/favicon.svg',
  '/icons/icon-192.png',
  '/sw.js',
  '/api/mensa',
  '/api/campus',
];

const dist = writeWebBuild({
  'index.html': '<!doctype html><title>Wandelgang</title><div id="root"></div>',
  'assets/huge.js': '/'.repeat(HUGE),
  'assets/app.js': 'export const answer = 42;\n'.repeat(19_000),
  'assets/app.css': '.a{color:red}\n'.repeat(3_800),
  'assets/messages.js': 'export const m = "Mensa";\n'.repeat(800),
  'theme-init.js': 'document.documentElement.dataset.theme = "system";',
  'manifest.json': '{"name":"Wandelgang"}',
  'favicon.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>',
  'icons/icon-192.png': Buffer.alloc(9_000, 1),
  'sw.js': 'self.addEventListener("fetch", () => {});',
});

interface Limits {
  perAddress?: number;
  stallMs?: number;
  answerMs?: number;
  connections?: number;
}

const running: { server: LocalServer; db: ReturnType<typeof openDatabase> }[] = [];
const clients: net.Socket[] = [];

/** The app behind one proxy; without `limits` as it is deployed. */
async function serve(limits?: Limits, refreshAll: () => Promise<object> = async () => ({})) {
  const db = openDatabase(':memory:', { seedRoomfinderData: false });
  const config = loadServerConfig({ NODE_ENV: 'test', TRUST_PROXY: '1', WEB_DIST_DIR: dist, SYNC_ADMIN_TOKEN: 'token' });
  const app = createApp({
    db,
    config,
    syncService: { refreshAll } as never,
    ...(limits ? { slowClientLimits: { perAddress: 100, stallMs: 30_000, answerMs: 60_000, connections: 1000, ...limits } } : {}),
  });
  const server = await listen(app);
  running.push({ server, db });
  return server;
}

function hold(server: LocalServer, client: string, targets: string[] = [HUGE_PATH]) {
  const socket = askAndNeverRead(server.port, targets, client);
  clients.push(socket);
  return socket;
}

const statusFor = async (server: LocalServer, client: string) =>
  (await fetchRaw(server.port, '/theme-init.js', { 'X-Forwarded-For': client })).status;

/** The status of a connection that reads the start of its answer and then stops reading again. */
const statusOf = (socket: net.Socket) =>
  new Promise<number>((resolve) => {
    socket.once('data', (chunk: Buffer) => {
      socket.pause();
      resolve(Number(chunk.toString('latin1', 9, 12)));
    });
    socket.resume();
  });

/** Reads the huge file, pausing after every piece; resolves with what arrived when the connection is through with it. */
function readSlowly(port: number, pauseMs: number): Promise<{ bytes: number; complete: boolean; ms: number }> {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    let answered = false;
    http
      .get({ host: '127.0.0.1', port, path: HUGE_PATH, headers: { 'Accept-Encoding': 'identity' } }, (res) => {
        answered = true;
        let bytes = 0;
        res.on('data', (chunk: Buffer) => {
          bytes += chunk.length;
          res.pause();
          setTimeout(() => res.resume(), pauseMs);
        });
        res.on('error', () => {});
        res.on('close', () => resolve({ bytes, complete: res.complete, ms: Date.now() - started }));
      })
      // A reset that cuts a running answer also reaches the request; only one that prevents any answer fails the read
      .on('error', (err) => (answered ? undefined : reject(err)));
  });
}

describe('clients that do not read', () => {
  afterEach(async () => {
    for (const socket of clients.splice(0)) socket.destroy();
    for (const { server, db } of running.splice(0)) {
      await server.close();
      db.close();
    }
  });

  afterAll(() => fs.rmSync(dist, { recursive: true, force: true }));

  it('has at most so many answers waiting for one address, and no fewer for the others', async () => {
    const server = await serve({ perAddress: 3 });
    const held = [1, 2, 3].map(() => hold(server, '203.0.113.66'));

    await expect.poll(() => statusFor(server, '203.0.113.66')).toBe(429);
    expect(await statusFor(server, '198.51.100.7')).toBe(200);

    held[0]!.destroy();
    await expect.poll(() => statusFor(server, '203.0.113.66')).toBe(200);
  });

  it('still answers others while one address holds its forty answers unread', async () => {
    const server = await serve();
    const held = Array.from({ length: 40 }, () => statusOf(hold(server, '203.0.113.66')));
    expect(new Set(await Promise.all(held))).toEqual(new Set([200]));

    expect(await statusFor(server, '203.0.113.66')).toBe(429);
    expect(await statusFor(server, '198.51.100.7')).toBe(200);
    const mensa = await fetchRaw(server.port, '/api/mensa', { 'X-Forwarded-For': '198.51.100.7' });
    expect(mensa.status).toBe(200);
  });

  it('counts answers queued on one connection, and frees each once when the connection goes', async () => {
    const server = await serve({ perAddress: 3 });
    const pipelined = hold(server, '203.0.113.66', [HUGE_PATH, HUGE_PATH, HUGE_PATH]);
    await expect.poll(() => statusFor(server, '203.0.113.66')).toBe(429);

    pipelined.destroy();
    await expect.poll(() => statusFor(server, '203.0.113.66')).toBe(200);
    // All three places are free again: three new answers begin, and the fourth is refused
    const next = [1, 2, 3].map(() => statusOf(hold(server, '203.0.113.66')));
    expect(await Promise.all(next)).toEqual([200, 200, 200]);
    expect(await statusFor(server, '203.0.113.66')).toBe(429);
  });

  it('drops a connection that pipelines more than its address may have waiting', async () => {
    const server = await serve({ perAddress: 3 });
    // Each refusal would wait behind the unread answers, in memory, as long as the client likes
    hold(server, '203.0.113.66', Array<string>(50).fill(HUGE_PATH));

    await expect.poll(() => server.connections[0]?.destroyed).toBe(true);
    await expect.poll(() => statusFor(server, '203.0.113.66')).toBe(200);
  });

  it('has at most as many answers waiting in all as it takes connections, also when they queue on few', async () => {
    const server = await serve({ perAddress: 3, connections: 4 });
    hold(server, '203.0.113.66', [HUGE_PATH, HUGE_PATH, HUGE_PATH]);
    hold(server, '203.0.113.67');

    await expect.poll(() => statusFor(server, '198.51.100.7')).toBe(503);
  });

  it('takes no more connections than its limit', async () => {
    const server = await serve();
    boundConnections(server.server, { ...SLOW_CLIENT_LIMITS, connections: 2 });
    await Promise.all([1, 2].map(() => statusOf(hold(server, '203.0.113.66'))));

    await expect(statusFor(server, '198.51.100.7')).rejects.toThrow();
  });

  it('resets a connection that takes no byte', async () => {
    const server = await serve({ stallMs: 300 });
    const client = hold(server, '203.0.113.66');
    const failure = new Promise<string | undefined>((resolve) => client.on('error', (err: NodeJS.ErrnoException) => resolve(err.code)));

    await expect.poll(() => server.connections[0]?.destroyed, { timeout: 3_000 }).toBe(true);
    client.resume();
    // Reset, not closed: a close would leave the unsent bytes with the kernel, on the container's account
    expect(await failure).toBe('ECONNRESET');
  });

  it('gives a slow client that keeps reading the whole answer', async () => {
    const server = await serve({ stallMs: 300 });

    const read = await readSlowly(server.port, 4);

    expect(read).toMatchObject({ bytes: HUGE, complete: true });
    expect(read.ms).toBeGreaterThan(900);
  });

  it('ends an answer that is still waiting after the absolute limit', async () => {
    const server = await serve({ answerMs: 700 });

    const read = await readSlowly(server.port, 20);

    expect(read.complete).toBe(false);
    expect(read.bytes).toBeLessThan(HUGE);
  });

  it('waits for the operator’s refresh however long the server works on it', async () => {
    const server = await serve({ stallMs: 200, answerMs: 300 }, async () => {
      await delay(1_200);
      return { mensa: { ok: true } };
    });

    const res = await fetchRaw(server.port, '/api/sync/refresh', { Authorization: 'Bearer token' }, { method: 'POST' });

    expect(res.status).toBe(200);
    expect(JSON.parse(res.body.toString())).toMatchObject({ results: { mensa: { ok: true } } });
  });

  it('gives twenty first visits at once from one address every file', async () => {
    const server = await serve();
    const visit = async () => {
      const agent = new http.Agent({ keepAlive: true, maxSockets: 5 });
      const headers = { 'X-Forwarded-For': '203.0.113.66', 'Accept-Encoding': 'gzip, deflate, br' };
      const answers = await Promise.all(VISIT.map((target) => fetchRaw(server.port, target, headers, { agent })));
      agent.destroy();
      return answers.map((answer) => answer.status);
    };

    const statuses = (await Promise.all(Array.from({ length: 20 }, visit))).flat();

    expect(statuses).toHaveLength(220);
    expect(statuses.filter((status) => status !== 200)).toEqual([]);
  });
});
