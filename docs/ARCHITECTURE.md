# Architecture

References such as S22 or S40 in the code and these documents point to shared engineering rules that several projects follow and that are not part of this repository. The text around each reference says what the rule asks.

Wandelgang is a single-container TypeScript monorepo structured around inward-pointing dependencies (S36), feature-first folders (S37), one source of truth per datum (S38), and edge schema validation (S39).

## Package dependency graph

```
packages/web  ──▶  packages/shared
packages/server ──▶ packages/shared
```

- **`packages/shared`**: Zero framework, DOM, HTTP, or storage imports. Contains Zod schemas (`src/schemas/`, including the catalog file schemas), pure domain logic (`src/domain/`), and the static faculty list (`src/data/faculties.ts`; all other catalogs moved to the server's JSON catalog, ADR 0004).
- **`packages/server`**: Express 5 HTTP server, `better-sqlite3` database (`src/db/`), pure upstream parsers and HTTP fetchers (`src/fetchers/`), editable JSON catalog loader (`src/catalog/`, ADR 0004), REST routes (`src/routes/`), validated startup configuration (`src/config.ts`, S40), and background refresh scheduler.
- **`packages/web`**: React 19 + Vite 8 + Tailwind CSS v4 + Lingui 6 + Zustand PWA. Features live under `src/features/<feature>/`; shared UI primitives live under `src/components/`; cross-feature utilities live under `src/lib/`.

## Data flow and offline behavior (S38)

- **JSON catalog (ADR 0004)**: Seven Zod-validated JSON files in `packages/server/src/data/catalog/` are the single source of catalog data (canteens, library metadata, links, benefits, clubs, semesters, roomfinder aliases); there is no code-level copy. At startup `packages/server/src/catalog/catalogLoader.ts` (`createCatalogStore`) loads them into an in-memory store, with per-file overrides from the `CATALOG_DIR` environment variable (read once in `src/config.ts`, S40; only files present there override the bundled ones). API routes (`/api/mensa`, `/api/timeline`, `/api/campus`, and the canteen lookup in `/api/mensa/:canteenId`) serve that store directly, and `GET /api/health` reports its status and counts. Catalog content is never written to the database; the library list is the one exception, reconciled into SQLite so it is cached offline like the other feeds, with live-synced opening hours and notes winning over the JSON values (`reconcileLibrariesWithCatalog` in `src/db/database.ts`). `POST /api/sync/refresh` hot-reloads the catalog atomically and keeps the previous data on any error; an invalid file stops the server at startup.
- **Server cache**: Upstream scrapers write normalized rows into SQLite (`mensa_menus`, `libraries`, `cinema_screenings`, `sport_courses`, `news_articles`, `sync_status`) while keeping the last known good snapshot on upstream errors.
- **Imprint (ADR 0007)**: the operator's `IMPRINT_*` settings are read once in `src/config.ts`; production refuses to start without a complete imprint. `src/legal/imprintPage.ts` renders `/imprint.html` once at startup with every value escaped; it shares `public/legal.css` and the theme bootstrap with `privacy.html`, and the service worker leaves both legal pages to the network.
- **Feed refresh (ADR 0006)**: `createSyncService` refreshes all five upstream feeds concurrently every `REFRESH_INTERVAL_MINUTES` (360 minutes = 6 hours by default; 0 disables) and once at boot when `FETCH_ON_STARTUP=true`. Clients never trigger upstream fetches; `POST /api/sync/refresh` is admin-only (bearer `SYNC_ADMIN_TOKEN`; 404 when unset) and rate-limited, used for catalog hot reload and manual refreshes from a server-side script.
- **Roomfinder index**: Bundled LMU street, building, floor, and room datasets load once into SQLite tables (`rf_streets`, `rf_buildings`, `rf_floors`, `rf_rooms`) when empty. Every table also carries compact search columns (`name_compact`, `title_compact`, `aliases_compact`) produced by `normalizeCompactSearchText` (`packages/shared/src/domain/searchRank.ts`); the normalizer is versioned (`COMPACT_NORMALIZER_VERSION` = 2) through SQLite `PRAGMA user_version`, so a database opened after a normalizer change recomputes all compact columns once. Curated nicknames from `roomfinder-aliases.json` are applied to `rf_buildings` idempotently. Official Roomfinder links are built from the `bw...` building code (`buildOfficialRoomfinderUrl`, `buildOfficialBuildingRoomfinderUrl` in `src/db/roomfinderRepo.ts`); the `bt...` building part id is internal and 404s on the official site.
- **Client state**:
  - Personal preferences (theme, pure black, favorite canteens/buildings/libraries, price group, dietary filters, faculty) live in one Zustand store (`packages/web/src/store/preferencesStore.ts`) persisted on the device.
  - Personal study data (course and exam schedule with weekly recurrence, ECTS/GPA grade tracker) lives in a second device-local Zustand store (`packages/web/src/store/studyStore.ts`) with JSON backup import and export. It is never sent to any server; each device is the only source of its own study data, so there are no sync or conflict rules to apply (S16).
  - Device-local storage is protected against browser eviction in two ways (`packages/web/src/lib/storagePersistence.ts`): at startup the app asks the StorageManager API for persistent storage (protects against storage-pressure eviction; granted by Safari 17+, Chrome, and Firefox), and the study tools show an inline install notice because iOS Safari additionally deletes the script-writable storage of websites unused for seven days of browser use, a cap that `persist()` does not exempt browser tabs from — only Home Screen web apps are exempt, which the manifest's `display: standalone` makes this app.
  - Server data flows through `packages/web/src/lib/apiClient.ts`, which parses every payload with Zod schemas from `@wandelgang/shared` and keeps the most recent successful response per endpoint on the device for offline reading.
  - Because preferences and study data are device-local and server data is read-only campus information, there are no multi-device write conflicts.
- **Service worker**: `packages/web/src/sw/sw.template.js` (compiled and minified into `dist/sw.js`) caches the app shell and hashed assets; navigations use network-first with cached shell fallback, and API endpoints stay managed by `apiClient.ts`.

## File size and complexity (S29)

Every product source file under `packages/*/src/` stays at or below **400 lines of code** (excluding blank and comment-only lines) and every function stays at or below **cognitive complexity 15** (`sonarjs/cognitive-complexity`). Both are enforced automatically by `npm run lint` and `tests/quality/fileSize.test.ts`.
