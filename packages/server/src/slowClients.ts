/**
 * The bounds on a client that asks and does not read, or barely. Every answer waits in the container's 256 MB until it is
 * taken, and without bounds about 300 unread answers from one address filled them. An address has a limited number of
 * answers in flight, an answer is cut when its client takes no byte or takes too long, and the server takes a limited
 * number of connections and of answers in flight in all. The answers themselves are made cheap to wait with elsewhere
 * (builtAssets.ts, routes/preparedJson.ts and the send buffer set in the compose files). An answer that fits into that
 * buffer counts as sent, read or not, so its size is part of the bound. What a closed connection still holds for a client
 * that does not read is the kernel's affair and not bounded here: the server belongs behind a reverse proxy.
 */
import type { Server } from 'node:http';
import type { Socket } from 'node:net';
import type { Request, RequestHandler, Response } from 'express';
import { ipKeyGenerator } from 'express-rate-limit';

export interface SlowClientLimits {
  /** Answers in flight for one client address (req.ip, IPv6 by /56). */
  perAddress: number;
  /** An answer is cut when its client has taken no byte for this long; Node allows one more period after a write. */
  stallMs: number;
  /** The longest an answer may take, however steadily it is read. */
  answerMs: number;
  /** Connections the server takes at once, and answers in flight over all of them: pipelining queues many on one. */
  connections: number;
}

export const SLOW_CLIENT_LIMITS: SlowClientLimits = {
  // A first visit has some ten requests open at once at the most (the service worker alone fetches 7 files), and an
  // answer leaves the count as soon as it is sent. Well under the 100 connections a proxy in front opens to the server,
  // so that one address cannot hold them all
  perAddress: 40,
  // A stalled connection ends after 20 to 40 s; a client taking 1 to 2 KB a second still shows progress in every period
  stallMs: 20_000,
  // A generous bound on a trickle: the largest file, 490 KB, needs less than 2 KB a second to arrive in time
  answerMs: 5 * 60_000,
  connections: 768,
};

/** Runs `done` once when the answer is over: sent, aborted, or lost with its connection. */
function createAnswerEnd() {
  // Node before 26 does not say that an answer queued behind another on its connection (pipelining) closed
  const onConnections = new WeakMap<Socket, Set<() => void>>();
  return (socket: Socket, res: Response, done: () => void): void => {
    let ends = onConnections.get(socket);
    if (!ends) {
      const created = new Set<() => void>();
      socket.once('close', () => created.forEach((end) => end()));
      onConnections.set(socket, created);
      ends = created;
    }
    const pending = ends;
    // Removing itself is what makes it run once, whichever of the three comes first
    const end = () => {
      if (pending.delete(end)) done();
    };
    pending.add(end);
    res.once('finish', end);
    res.once('close', end);
  };
}

/** Cuts the connection when the answer stalls or takes too long; returns what stops the clock. */
function limitAnswerTime(req: Request, res: Response, { stallMs, answerMs }: SlowClientLimits): () => void {
  const socket = req.socket;
  // A complete request whose answer has not begun waits for the server, not for the client (the operator's feed refresh)
  const serverIsWorking = () => req.complete && !res.headersSent;
  // A reset discards what the kernel still holds for this client; a close would keep it on the container's account
  const overdue = (waitOn: () => void) => () => {
    if (serverIsWorking()) waitOn();
    else socket.resetAndDestroy();
  };

  // Node counts bytes the kernel takes from a pending write as activity, so this fires only when a client takes none
  const watchProgress = () => socket.setTimeout(stallMs);
  watchProgress();
  res.on('timeout', overdue(watchProgress));

  let timer: NodeJS.Timeout;
  const startClock = () => {
    timer = setTimeout(overdue(startClock), answerMs).unref();
  };
  startClock();
  return () => clearTimeout(timer);
}

function refuse(res: Response, status: 429 | 503): void {
  res.status(status).set({ 'Retry-After': '5', 'Cache-Control': 'no-store' });
  res.json({ error: 'Too many requests at once. Try again shortly.' });
}

/** Limits how long every answer may wait and how many wait at once; goes before all other middleware. */
export function limitSlowClients(limits: SlowClientLimits = SLOW_CLIENT_LIMITS): RequestHandler {
  const inFlight = new Map<string, number>();
  let inAll = 0;
  const whenOver = createAnswerEnd();

  return (req, res, next) => {
    // Requests that arrived with one that ended their connection: nothing to answer, nothing to keep
    if (req.socket.destroyed) return;
    const address = ipKeyGenerator(req.ip ?? '');
    const waiting = inFlight.get(address) ?? 0;
    const refusal = waiting >= limits.perAddress ? 429 : inAll >= limits.connections ? 503 : null;
    // A refusal waits in memory like any answer, so a client that pipelines past a bound loses the connection instead.
    // An answer without a socket is queued behind another one.
    if (refusal && !res.socket) {
      req.socket.resetAndDestroy();
      return;
    }
    const stopClock = limitAnswerTime(req, res, limits);
    if (refusal) {
      whenOver(req.socket, res, stopClock);
      refuse(res, refusal);
      return;
    }
    inFlight.set(address, waiting + 1);
    inAll += 1;
    whenOver(req.socket, res, () => {
      stopClock();
      inAll -= 1;
      const left = (inFlight.get(address) ?? 1) - 1;
      if (left > 0) inFlight.set(address, left);
      else inFlight.delete(address);
    });
    next();
  };
}

/** Connections beyond the total are closed as they come, so all waiting answers together stay bounded. */
export function boundConnections(server: Server, { connections }: SlowClientLimits = SLOW_CLIENT_LIMITS): void {
  server.maxConnections = connections;
}
