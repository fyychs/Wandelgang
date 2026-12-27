/**
 * A real server on a loopback port for the tests that watch what goes over the wire: bodies as sent (nothing decoded on
 * the way) and clients that ask and do not read.
 */
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { Express } from 'express';

export interface LocalServer {
  port: number;
  server: http.Server;
  /** The server's side of every connection so far. */
  connections: net.Socket[];
  close: () => Promise<void>;
}

export async function listen(app: Express): Promise<LocalServer> {
  const server = http.createServer(app);
  const connections: net.Socket[] = [];
  server.on('connection', (socket) => connections.push(socket));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as net.AddressInfo;
  const close = async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  };
  return { port, server, connections, close };
}

export interface RawAnswer {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
}

export function fetchRaw(
  port: number,
  target: string,
  headers: Record<string, string> = {},
  options: { method?: string; agent?: http.Agent } = {}
): Promise<RawAnswer> {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: target, headers, method: options.method, agent: options.agent }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end();
  });
}

/** A connection that sends its requests and never reads a byte of the answers. */
export function askAndNeverRead(port: number, targets: string[], client: string): net.Socket {
  const socket = net.connect(port, '127.0.0.1');
  socket.on('error', () => {});
  socket.pause();
  const request = (target: string) =>
    `GET ${target} HTTP/1.1\r\nHost: localhost\r\nX-Forwarded-For: ${client}\r\nAccept-Encoding: identity\r\n\r\n`;
  socket.write(targets.map(request).join(''));
  return socket;
}

/** A web build of the given files in a folder of its own. */
export function writeWebBuild(files: Record<string, string | Buffer>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wandelgang-dist-'));
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  }
  return dir;
}
