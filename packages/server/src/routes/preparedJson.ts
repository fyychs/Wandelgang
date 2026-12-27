/**
 * The large /api answers (the mensa plan, campus, a building with its rooms), each built once per change of its data and
 * kept as one gzipped Buffer. Clients that take gzip share that Buffer; the others get it through a small inflate
 * stream. A client that does not read then holds one block, not a copy of the answer (on 0.1.28 an unread mensa answer
 * cost the process 877 KiB).
 */
import zlib from 'node:zlib';
import type Database from 'better-sqlite3';
import type { Request, Response } from 'express';
import type { CatalogStore } from '../catalog/catalogLoader.ts';

interface PreparedAnswer {
  gzip: Buffer;
  /** Length of the answer inflated. */
  length: number;
  etag: string;
  /** The state of the database and the catalog it was built from. */
  database: string;
  catalog: object;
}

// Node hands highWaterMark on to the stream, although @types/node does not list it among the zlib options
const SMALL_BUFFERS: zlib.ZlibOptions & { highWaterMark: number } = { chunkSize: 4096, highWaterMark: 4096 };

/** Sends the answer called `name`; false when `build` finds nothing, so that the route can answer 404. */
export type SendPreparedJson = (req: Request, res: Response, name: string, build: () => object | null) => boolean;

function send(req: Request, res: Response, answer: PreparedAnswer): void {
  res.setHeader('ETag', answer.etag);
  res.vary('Accept-Encoding');
  // Tells the compression middleware to stay out (app.ts), also for a client that accepts only Brotli
  res.locals.encodedHere = true;
  if (req.fresh) {
    res.status(304).end();
    return;
  }
  res.type('json');
  const gzipped = req.method !== 'HEAD' && req.acceptsEncodings('gzip') === 'gzip';
  if (gzipped) res.setHeader('Content-Encoding', 'gzip');
  res.setHeader('Content-Length', gzipped ? answer.gzip.length : answer.length);
  if (req.method === 'HEAD') res.end();
  else if (gzipped) res.end(answer.gzip);
  else {
    const inflate = zlib.createGunzip(SMALL_BUFFERS);
    res.once('close', () => inflate.destroy());
    // One chunk at a time: piped, both streams buffer up to their limits, 231 KiB for each client that does not read
    inflate.on('data', (chunk: Buffer) => {
      inflate.pause();
      res.write(chunk, () => inflate.resume());
    });
    inflate.on('end', () => res.end());
    inflate.end(answer.gzip);
  }
}

export function createPreparedJson(db: Database.Database, catalogStore: CatalogStore): SendPreparedJson {
  const prepared = new Map<string, PreparedAnswer>();
  // total_changes counts this connection's writes, data_version the commits of any other
  const ownChanges = db.prepare('SELECT total_changes()').pluck();
  const otherChanges = db.prepare('PRAGMA data_version').pluck();

  function current(name: string, build: () => object | null, etagOf: (body: Buffer) => string): PreparedAnswer | null {
    const database = `${String(ownChanges.get())}.${String(otherChanges.get())}`;
    const catalog = catalogStore.get();
    const held = prepared.get(name);
    if (held?.database === database && held.catalog === catalog) return held;
    const value = build();
    if (value === null) return null;
    const body = Buffer.from(JSON.stringify(value));
    const etag = etagOf(body);
    // Most writes leave an answer as it was; those still waiting for it keep sharing the one Buffer
    const gzip = held?.etag === etag ? held.gzip : zlib.gzipSync(body);
    const answer = { gzip, length: body.length, etag, database, catalog };
    prepared.set(name, answer);
    return answer;
  }

  return (req, res, name, build) => {
    // Express's own ETag, as res.json set it before
    const answer = current(name, build, req.app.get('etag fn') as (body: Buffer) => string);
    if (answer) send(req, res, answer);
    return answer !== null;
  };
}
