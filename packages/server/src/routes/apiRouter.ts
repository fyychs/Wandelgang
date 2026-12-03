/**
 * Express REST API router exposing all Wandelgang endpoints: health, mensa (including upcoming
 * dish lookups), roomfinder, libraries, timeline, campus life (including clubs), and an admin-only,
 * rate-limited feed refresh + JSON catalog hot reload.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import { Router, type RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';
import type Database from 'better-sqlite3';
import { z } from 'zod';
import {
  SyncSourceNameSchema,
  type CampusOverviewResponse,
  type DishUpcomingResponse,
  type HealthResponse,
  type LibrariesResponse,
  type MensaListResponse,
  type TimelineResponse,
} from '@wandelgang/shared';
import { createCatalogStore, type CatalogStore } from '../catalog/catalogLoader.ts';
import {
  getAllCanteenMenus,
  getAllCinemaScreenings,
  getAllLibraries,
  getAllNewsArticles,
  getAllSportCourses,
  getSyncStatuses,
  getUpcomingDishDates,
} from '../db/cacheRepo.ts';
import { applyRoomfinderAliases, reconcileLibrariesWithCatalog } from '../db/database.ts';
import { getTranslationCacheStats } from '../db/translationCacheRepo.ts';
import { getBuildingDetail, listBuildings, searchRoomfinder } from '../db/roomfinderRepo.ts';
import type { SyncService } from '../fetchers/syncService.ts';
import { readAppVersion } from '../version.ts';

export interface ApiRouterDeps {
  db: Database.Database;
  syncService: SyncService;
  catalogStore?: CatalogStore | undefined;
  startedAtMs: number;
  configuredModel?: string | null;
  enableRefreshRateLimit?: boolean;
  refreshIntervalMinutes: number;
  syncAdminToken?: string | null;
  /** False leaves the room routes out, so they answer like any unknown API route (ROOMFINDER_ENABLED). */
  roomfinderEnabled?: boolean;
}

const SearchQuerySchema = z.object({
  q: z.string().trim().min(1).max(120),
  limit: z.coerce.number().int().min(1).max(60).default(30),
});

const RefreshBodySchema = z
  .object({
    source: SyncSourceNameSchema.optional(),
  })
  .optional();

/** Adds whole days to an ISO calendar date without timezone drift. */
function addDaysIso(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function berlinTodayIso(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

/** Creates the /api Express router backed by SQLite repositories, CatalogStore, and SyncService. */
function registerRoomRoutes(router: Router, db: Database.Database): void {
  router.get('/rooms/buildings', (_req, res) => {
    res.json(listBuildings(db));
  });

  router.get('/rooms/buildings/:buildingId', (req, res) => {
    const buildingId = String(req.params.buildingId);
    const detail = getBuildingDetail(db, buildingId);
    if (!detail) {
      res.status(404).json({ error: 'Building not found' });
      return;
    }
    res.json(detail);
  });

  router.get('/rooms/search', (req, res) => {
    const parsed = SearchQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: 'Query parameter q must be between 1 and 120 characters' });
      return;
    }
    res.json(searchRoomfinder(db, parsed.data.q, parsed.data.limit));
  });
}

export function createApiRouter(deps: ApiRouterDeps): Router {
  const router = Router();
  const { db, syncService, startedAtMs } = deps;
  const catalogStore = deps.catalogStore ?? createCatalogStore();

  router.get('/health', (_req, res) => {
    const payload: HealthResponse = {
      status: 'ok',
      version: readAppVersion(),
      uptimeSeconds: Math.floor((Date.now() - startedAtMs) / 1000),
      refreshIntervalMinutes: deps.refreshIntervalMinutes,
      sources: getSyncStatuses(db).map((source) => ({ ...source, lastError: source.lastError ? 'Sync failed' : null })),
      translationCache: getTranslationCacheStats(db, deps.configuredModel ?? null),
      catalog: catalogStore.getStatus(),
    };
    res.json(payload);
  });

  router.get('/mensa', (_req, res) => {
    const menusMap = getAllCanteenMenus(db);
    const mensaSync = getSyncStatuses(db).find((s) => s.source === 'mensa');
    const payload: MensaListResponse = {
      canteens: catalogStore.get().canteens.map((canteen) => ({
        ...canteen,
        menus: menusMap.get(canteen.id) ?? [],
      })),
      updatedAt: mensaSync?.lastSuccessAt ?? null,
    };
    res.json(payload);
  });

  router.get('/mensa/dishes/upcoming', (req, res) => {
    const parsed = SearchQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: 'Query parameter q must be between 1 and 120 characters' });
      return;
    }
    const occurrences = getUpcomingDishDates(
      db,
      parsed.data.q,
      catalogStore.get().canteens,
      addDaysIso(berlinTodayIso(), 1),
      parsed.data.limit
    );
    const payload: DishUpcomingResponse = { query: parsed.data.q, occurrences };
    res.json(payload);
  });

  router.get('/mensa/:canteenId', (req, res) => {
    const canteenId = String(req.params.canteenId);
    const canteen = catalogStore.get().canteens.find((c) => c.id === canteenId);
    if (!canteen) {
      res.status(404).json({ error: 'Canteen not found' });
      return;
    }
    const menusMap = getAllCanteenMenus(db);
    res.json({ ...canteen, menus: menusMap.get(canteen.id) ?? [] });
  });

  if (deps.roomfinderEnabled !== false) {
    registerRoomRoutes(router, db);
  }

  router.get('/libraries', (_req, res) => {
    const libSync = getSyncStatuses(db).find((s) => s.source === 'libraries');
    const payload: LibrariesResponse = {
      libraries: getAllLibraries(db),
      updatedAt: libSync?.lastSuccessAt ?? null,
    };
    res.json(payload);
  });

  router.get('/timeline', (_req, res) => {
    const catalog = catalogStore.get();
    const payload: TimelineResponse = {
      semesters: [...catalog.semesters],
      events: [...catalog.timelineEvents],
    };
    res.json(payload);
  });

  router.get('/campus', (_req, res) => {
    const catalog = catalogStore.get();
    const statuses = new Map(getSyncStatuses(db).map((s) => [s.source, s.lastSuccessAt]));
    const payload: CampusOverviewResponse = {
      screenings: getAllCinemaScreenings(db),
      sports: getAllSportCourses(db),
      news: getAllNewsArticles(db),
      clubs: [...catalog.clubs],
      links: [...catalog.links],
      benefits: [...catalog.benefits],
      updatedAt: {
        cinema: statuses.get('cinema') ?? null,
        sports: statuses.get('sports') ?? null,
        news: statuses.get('news') ?? null,
      },
    };
    res.json(payload);
  });

  const refreshLimiter = rateLimit({
    windowMs: 60_000,
    keyGenerator: (req) => req.socket.remoteAddress ?? 'unknown',
    limit: deps.enableRefreshRateLimit === false ? 1000 : 4,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Refresh rate limit reached. Try again in one minute.' },
  });

  const requireSyncAdmin: RequestHandler = (req, res, next) => {
    const configuredToken = deps.syncAdminToken ?? null;
    if (!configuredToken) {
      res.status(404).json({ error: 'API route not found' });
      return;
    }
    const header = req.get('authorization') ?? '';
    const match = /^Bearer\s+(.+)$/i.exec(header);
    const providedToken = match?.[1]?.trim() ?? '';
    const expectedHash = createHash('sha256').update(configuredToken).digest();
    const providedHash = createHash('sha256').update(providedToken).digest();
    if (!timingSafeEqual(expectedHash, providedHash)) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    next();
  };

  router.post('/sync/refresh', refreshLimiter, requireSyncAdmin, async (req, res) => {
    const parsed = RefreshBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid sync source' });
      return;
    }

    const catalogReload = catalogStore.reload();
    if (catalogReload.ok) {
      const updated = catalogStore.get();
      applyRoomfinderAliases(db, updated.roomfinderAliases);
      reconcileLibrariesWithCatalog(db, updated.libraries);
    }

    if (parsed.data?.source) {
      const outcome = await syncService.refreshSource(parsed.data.source);
      res.json({ source: parsed.data.source, ...outcome, catalogReload });
      return;
    }
    const results = await syncService.refreshAll();
    res.json({ results, catalogReload });
  });

  return router;
}
