/**
 * Express 5 application factory (testable directly with supertest and an in-memory SQLite database).
 * Serves the JSON REST API under /api and the built PWA bundle with strict security headers and SPA fallback.
 */
import fs from 'node:fs';
import path from 'node:path';
import compression from 'compression';
import express, { type ErrorRequestHandler, type Express } from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import type Database from 'better-sqlite3';
import type { CatalogStore } from './catalog/catalogLoader.ts';
import type { ServerConfig } from './config.ts';
import type { SyncService } from './fetchers/syncService.ts';
import { renderImprintPage } from './legal/imprintPage.ts';
import { createApiRouter } from './routes/apiRouter.ts';
import {
  injectAppHead,
  isKnownAppRoute,
  renderHeadMeta,
  renderLegalHeadMeta,
  renderRobotsTxt,
  renderSitemapXml,
  resolvePublicOrigin,
} from './seo/meta.ts';
import { readAppVersion } from './version.ts';

export interface CreateAppOptions {
  db: Database.Database;
  config: ServerConfig;
  syncService: SyncService;
  catalogStore?: CatalogStore | undefined;
  startedAtMs?: number | undefined;
}

const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  const status = typeof (err as { status?: unknown })?.status === 'number' ? (err as { status: number }).status : 500;
  const errorType = (err as { type?: unknown })?.type;
  const message =
    status < 500 && err instanceof Error
      ? errorType === 'entity.parse.failed'
        ? 'Invalid JSON body'
        : status === 413
          ? 'Payload too large'
          : err.message
      : 'Internal server error';
  res.status(status).json({ error: message });
};

/** Constructs the configured Express application without binding a network socket. */
export function createApp(options: CreateAppOptions): Express {
  const app = express();
  const { config, db, syncService } = options;
  const version = readAppVersion();

  if (config.trustProxy > 0) {
    app.set('trust proxy', config.trustProxy);
  }

  app.disable('x-powered-by');
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          imgSrc: [
            "'self'",
            'data:',
            'https://www.lmu.de',
            'https://*.uni-muenchen.de',
            'https://lmuprod-media.e-spirit.cloud',
            'https://www.unifilm.de',
            'https://sgx.geodatenzentrum.de',
          ],
          connectSrc: ["'self'"],
          manifestSrc: ["'self'"],
          workerSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
      crossOriginEmbedderPolicy: false,
    })
  );
  app.use((_req, res, next) => {
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });
  app.use(compression());
  app.use(express.json({ limit: '64kb' }));
  app.use((_req, res, next) => {
    res.setHeader('X-App-Version', version);
    next();
  });

  const apiLimiter = rateLimit({
    windowMs: 60_000,
    limit: config.nodeEnv === 'test' ? 10_000 : 600,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests. Try again in one minute.' },
  });

  app.use('/api', apiLimiter);
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.use(
    '/api',
    createApiRouter({
      db,
      syncService,
      catalogStore: options.catalogStore,
      startedAtMs: options.startedAtMs ?? Date.now(),
      configuredModel: config.llmApiKey ? config.llmModel : null,
      enableRefreshRateLimit: config.nodeEnv !== 'test',
      refreshIntervalMinutes: config.refreshIntervalMinutes,
      syncAdminToken: config.syncAdminToken,
      roomfinderEnabled: config.roomfinderEnabled,
    })
  );

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  // The legal pages stay out of search engines: the header tells every crawler, and the meta tag in each page does the
  // same for a copy served elsewhere. robots.txt must never disallow them: a crawler that may not fetch them never sees
  // either.
  app.use(['/imprint.html', '/privacy.html'], (_req, res, next) => {
    res.setHeader('X-Robots-Tag', 'noindex');
    next();
  });

  // Rendered once: the imprint only changes with the configuration, which is read at startup (S40, ADR 0007). Each
  // response fills in the link preview (S50), whose absolute URLs depend on the public origin.
  const imprintHtml = renderImprintPage(config.imprint);
  app.get('/imprint.html', (req, res) => {
    const origin = resolvePublicOrigin(config.publicUrl, req.protocol, req.get('host'));
    res.setHeader('Cache-Control', 'no-cache');
    res.type('html').send(injectAppHead(imprintHtml, renderLegalHeadMeta('/imprint.html', origin)));
  });

  // The privacy policy is a static page of the web build; it gets its link preview the same way, before the static files
  const privacyPath = path.join(config.webDistDir, 'privacy.html');
  const privacyTemplate = fs.existsSync(privacyPath) ? fs.readFileSync(privacyPath, 'utf8') : null;
  app.get('/privacy.html', (req, res, next) => {
    if (privacyTemplate === null) {
      next();
      return;
    }
    const origin = resolvePublicOrigin(config.publicUrl, req.protocol, req.get('host'));
    res.setHeader('Cache-Control', 'no-cache');
    res.type('html').send(injectAppHead(privacyTemplate, renderLegalHeadMeta('/privacy.html', origin)));
  });

  app.get('/robots.txt', (req, res) => {
    const origin = resolvePublicOrigin(config.publicUrl, req.protocol, req.get('host'));
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.type('text/plain; charset=utf-8').send(renderRobotsTxt(origin));
  });

  app.get('/sitemap.xml', (req, res) => {
    const origin = resolvePublicOrigin(config.publicUrl, req.protocol, req.get('host'));
    if (!origin) {
      res.status(404).type('text/plain').send('Public origin unavailable');
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.type('application/xml; charset=utf-8').send(renderSitemapXml(origin, config.roomfinderEnabled));
  });

  if (fs.existsSync(config.webDistDir)) {
    const publicShareAssetRe =
      /(?:^|[\\/])(?:og-card\.png|apple-touch-icon\.png|favicon\.svg|favicon\.ico|icon\.svg)$|(?:^|[\\/])icons[\\/]/;
    app.use(
      express.static(config.webDistDir, {
        index: false,
        setHeaders(res, filePath) {
          if (filePath.endsWith('sw.js') || filePath.endsWith('index.html') || filePath.endsWith('manifest.json')) {
            res.setHeader('Cache-Control', 'no-cache');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (publicShareAssetRe.test(filePath)) {
            // Link-preview web clients (WhatsApp Web, XMPP web, crawlers) load share cards and icons cross-origin.
            res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
            res.setHeader('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
          }
        },
      })
    );

    const indexPath = path.join(config.webDistDir, 'index.html');
    const indexTemplate = fs.existsSync(indexPath) ? fs.readFileSync(indexPath, 'utf8') : null;
    app.get('{*splat}', (req, res, next) => {
      if (indexTemplate === null) {
        next();
        return;
      }
      const origin = resolvePublicOrigin(config.publicUrl, req.protocol, req.get('host'));
      const html = injectAppHead(indexTemplate, renderHeadMeta(req.path, origin, config.roomfinderEnabled));
      const known = isKnownAppRoute(req.path, config.roomfinderEnabled);
      res.setHeader('Cache-Control', 'no-cache');
      if (!known) {
        res.setHeader('X-Robots-Tag', 'noindex');
      }
      res
        .status(known ? 200 : 404)
        .type('html')
        .send(html);
    });
  }

  app.use(errorHandler);
  return app;
}
