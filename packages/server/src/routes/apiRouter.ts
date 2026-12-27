/**
 * Express REST API router exposing all Wandelgang endpoints: health, mensa (including upcoming
 * dish lookups), roomfinder, libraries, timeline, campus life (including clubs), and an admin-only feed refresh + JSON
 * catalog hot reload whose wrong tokens are rate-limited. The large answers are prepared once per data change
 * (preparedJson.ts). With MACHINE_TRANSLATION=off every answer passes the
 * machine translation filter, so it carries no English a model wrote (S54).
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import { Router, type Request, type RequestHandler } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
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
import type { MachineTranslationFilter } from '../db/machineTranslationFilter.ts';
import { getTranslationCacheStats } from '../db/translationCacheRepo.ts';
import { getBuildingDetail, listBuildings, searchRoomfinder } from '../db/roomfinderRepo.ts';
import type { SyncService } from '../fetchers/syncService.ts';
import { readAppVersion } from '../version.ts';
import { createPreparedJson, type SendPreparedJson } from './preparedJson.ts';

export interface ApiRouterDeps {
  db: Database.Database;
  syncService: SyncService;
  catalogStore?: CatalogStore | undefined;
  startedAtMs: number;
  configuredModel?: string | null;
  /** Set when MACHINE_TRANSLATION=off: drops the model's English from the feeds' answers. */
  machineTranslationFilter?: MachineTranslationFilter | null;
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
function registerRoomRoutes(router: Router, db: Database.Database, sendPrepared: SendPreparedJson): void {
  router.get('/rooms/buildings', (_req, res) => {
    res.json(listBuildings(db));
  });

  router.get('/rooms/buildings/:buildingId', (req, res) => {
    const buildingId = String(req.params.buildingId);
    if (!sendPrepared(req, res, `building:${buildingId}`, () => getBuildingDetail(db, buildingId))) {
      res.status(404).json({ error: 'Building not found' });
    }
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
  const filter = deps.machineTranslationFilter ?? null;
  const sendPrepared = createPreparedJson(db, catalogStore);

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

  function mensaPlan(): MensaListResponse {
    const menusMap = getAllCanteenMenus(db);
    const mensaSync = getSyncStatuses(db).find((s) => s.source === 'mensa');
    return {
      canteens: catalogStore.get().canteens.map((canteen) => ({
        ...canteen,
        menus: filter ? filter.menus(menusMap.get(canteen.id) ?? []) : (menusMap.get(canteen.id) ?? []),
      })),
      updatedAt: mensaSync?.lastSuccessAt ?? null,
    };
  }

  router.get('/mensa', (req, res) => {
    sendPrepared(req, res, 'mensa', mensaPlan);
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
    const payload: DishUpcomingResponse = { query: parsed.data.q, occurrences: filter ? filter.occurrences(occurrences) : occurrences };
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
    const menus = menusMap.get(canteen.id) ?? [];
    res.json({ ...canteen, menus: filter ? filter.menus(menus) : menus });
  });

  if (deps.roomfinderEnabled !== false) {
    registerRoomRoutes(router, db, sendPrepared);
  }

  router.get('/libraries', (_req, res) => {
    const libSync = getSyncStatuses(db).find((s) => s.source === 'libraries');
    const libraries = getAllLibraries(db);
    const payload: LibrariesResponse = {
      libraries: filter ? filter.libraries(libraries) : libraries,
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

  function campusOverview(): CampusOverviewResponse {
    const catalog = catalogStore.get();
    const statuses = new Map(getSyncStatuses(db).map((s) => [s.source, s.lastSuccessAt]));
    return {
      screenings: getAllCinemaScreenings(db),
      sports: filter ? filter.courses(getAllSportCourses(db)) : getAllSportCourses(db),
      news: filter ? filter.news(getAllNewsArticles(db)) : getAllNewsArticles(db),
      clubs: [...catalog.clubs],
      links: [...catalog.links],
      benefits: [...catalog.benefits],
      updatedAt: {
        cinema: statuses.get('cinema') ?? null,
        sports: statuses.get('sports') ?? null,
        news: statuses.get('news') ?? null,
      },
    };
  }

  router.get('/campus', (req, res) => {
    sendPrepared(req, res, 'campus', campusOverview);
  });

  // Budgets of wrong tokens a minute: only answers with 401 count, so the operator's own refreshes never do. The limit
  // comes before the check, because telling the right token apart means checking it and a refusal that still lets the
  // right one through says as much as a 401. So an address that guessed four times is refused whatever it sends next,
  // and other addresses are not. Addresses follow TRUST_PROXY and can be forged where it is set too high, hence a second
  // budget for all of them together, which one stranger reaches only with fifteen addresses.
  const wrongTokenBudget = (limit: number, keyGenerator: (req: Request) => string) =>
    rateLimit({
      windowMs: 60_000,
      keyGenerator,
      limit: deps.enableRefreshRateLimit === false ? 1000 : limit,
      skipSuccessfulRequests: true,
      requestWasSuccessful: (_req, res) => res.statusCode !== 401,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: 'Refresh rate limit reached. Try again in one minute.' },
    });
  const perAddressBudget = wrongTokenBudget(4, (req) => ipKeyGenerator(req.ip ?? ''));
  const totalBudget = wrongTokenBudget(60, () => 'all');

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

  router.post('/sync/refresh', perAddressBudget, totalBudget, requireSyncAdmin, async (req, res) => {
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
