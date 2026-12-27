/**
 * The files of the web build: their cache headers, and the hashed text files under assets/, read and compressed once at
 * start and sent from memory. Compressing them per request kept a Brotli encoder of 2 MB (gzip: 535 KiB) for every client
 * that did not read the 490 KB bundle; a waiting client now holds a reference to a Buffer that exists once.
 * express.static still answers HEAD and ranges, uncompressed.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import type { Request, RequestHandler, Response } from 'express';

const publicShareAssetRe = /(?:^|[\\/])(?:og-card\.png|apple-touch-icon\.png|favicon\.svg|favicon\.ico|icon\.svg)$|(?:^|[\\/])icons[\\/]/;
const compressibleRe = /\.(?:js|css|json|svg)$/;

interface BuiltAsset {
  filePath: string;
  identity: Buffer;
  br: Buffer;
  gzip: Buffer;
  etag: string;
  lastModified: string;
}

/** Cache and sharing headers of one file of the web build, for express.static and for the files sent from memory. */
export function setBuildHeaders(res: Response, filePath: string): void {
  if (filePath.endsWith('sw.js') || filePath.endsWith('index.html') || filePath.endsWith('manifest.json')) {
    res.setHeader('Cache-Control', 'no-cache');
  } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    // Nothing may start an encoder for these, whatever form of the path or part of the file a request asks for
    res.locals.encodedHere = true;
    res.setHeader('Vary', 'Accept-Encoding');
  } else if (publicShareAssetRe.test(filePath)) {
    // Link-preview web clients (WhatsApp Web, XMPP web, crawlers) load share cards and icons cross-origin.
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
  }
}

function readAsset(filePath: string): BuiltAsset {
  const identity = fs.readFileSync(filePath);
  const { size, mtime } = fs.statSync(filePath);
  return {
    filePath,
    identity,
    // The quality the compression middleware uses, so a visit downloads what it did before
    br: zlib.brotliCompressSync(identity, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } }),
    gzip: zlib.gzipSync(identity),
    // express.static's tag and date, so that HEAD, a range and a revalidation all speak of the same file
    etag: `W/"${size.toString(16)}-${mtime.getTime().toString(16)}"`,
    lastModified: mtime.toUTCString(),
  };
}

function send(req: Request, res: Response, asset: BuiltAsset): void {
  setBuildHeaders(res, asset.filePath);
  res.setHeader('ETag', asset.etag);
  res.setHeader('Last-Modified', asset.lastModified);
  res.setHeader('Accept-Ranges', 'bytes');
  if (req.fresh) {
    res.status(304).end();
    return;
  }
  const encoding = (['br', 'gzip'] as const).find((name) => req.acceptsEncodings(name) === name);
  if (encoding) res.setHeader('Content-Encoding', encoding);
  const body = encoding ? asset[encoding] : asset.identity;
  res.type(path.extname(asset.filePath));
  res.setHeader('Content-Length', body.length);
  res.end(body);
}

/** Answers GET for the text files under /assets from memory and leaves everything else to the next handler. */
export function serveBuiltAssets(webDistDir: string): RequestHandler {
  const dir = path.join(webDistDir, 'assets');
  const names = fs.existsSync(dir) ? fs.readdirSync(dir).filter((name) => compressibleRe.test(name)) : [];
  const assets = new Map(names.map((name) => [`/assets/${name}`, readAsset(path.join(dir, name))]));

  return (req, res, next) => {
    const asset = req.method === 'GET' && !req.headers.range ? assets.get(req.path) : undefined;
    if (asset) send(req, res, asset);
    else next();
  };
}
