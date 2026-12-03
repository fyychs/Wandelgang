# ADR 0004: Editable JSON Catalog Instead of a CMS

- **Status:** Accepted (2026-12-01; replaces the version-controlled TypeScript catalogs listed under ADR 0003, which otherwise stands)

## Context

ADR 0003 rejected a CMS for cost and kept curated campus data (canteens, library metadata, links, benefits, timeline) as version-controlled TypeScript catalogs in `packages/shared/src/data/`. That had two problems. Editing any entry required a code change, a rebuild, and a server restart, so a deployment could not correct a canteen's opening hours or add a new student club on its own. And with the Roomfinder aliases and the old app's remaining content parity gaps now also covered by curated lists, TypeScript modules were the wrong home for data that changes without the code (S38).

The replacement had to stay inside the single-container, 2–5 EUR/month budget: no Directus, no PostgreSQL, no admin frontend to maintain, and no database writes for content that one person edits a few times a semester.

## Decision

1. **Seven editable JSON files are the single source of catalog data (S38):** `canteens.json` (32 canteens), `libraries.json` (17), `links.json` (16), `benefits.json` (14), `clubs.json` (20), `timeline.json` (5 semesters + 15 events), and `roomfinder-aliases.json` (76 aliases for 18 buildings) in `packages/server/src/data/catalog/`. Each file is parsed with a Zod schema from `packages/shared/src/schemas/catalog.ts` (S39), so server, web client, and the validation script share one schema. The TypeScript duplicates in `packages/shared/src/data/` were deleted; only `faculties.ts` remains as static UI data that is never edited in a deployment.
2. **No CMS and no database writes for catalog content.** `packages/server/src/catalog/catalogLoader.ts` (`createCatalogStore`, `loadCatalogFromDisk`) reads the files into an in-memory store that the API routes serve directly. Only the library list is additionally reconciled into SQLite (`reconcileLibrariesWithCatalog`) so it can be cached offline like the other feeds.
3. **Deployment overrides without a rebuild.** The `CATALOG_DIR` environment variable (read once in `packages/server/src/config.ts`, S40) points at a host directory; only files present there override the bundled ones, so an operator can ship a single corrected file. The Docker image bundles the catalog at `data-seed/catalog` (see `Dockerfile`, `compose.yml`, `.env.example`).
4. **Hot reload through the existing sync endpoint.** `POST /api/sync/refresh` reloads the catalog from disk before refreshing the upstream feeds: on success the new data is swapped in atomically, roomfinder aliases are re-applied, and libraries are reconciled; on any error the previous data stays and the response carries the reason. Error messages name the file and the JSON path but never a server directory, because the endpoint returns them to clients.
5. **Startup fails on an invalid catalog (S40).** A missing or schema-invalid file stops the server with a message naming only the file, and `npm run validate:catalog` (optionally `npm run validate:catalog -- /path/to/dir`) checks the same schemas offline before a restart.
6. **Live-synced library data wins where both exist.** Library opening hours and notes scraped from `https://www.ub.lmu.de/de/standorte/regulaere-oeffnungszeiten.html` override the JSON values; everything else in `libraries.json` (addresses, coordinates, phone, subject areas, facilities, areas, links) is curated metadata that only the JSON provides.

## Consequences

- Curated content is editable as plain JSON with schema validation, hot reload, and per-file deployment overrides, without a CMS, a second service, or a rebuild.
- One source of truth per datum (S38): the JSON files are the only copy; there is no code-level fallback to drift out of sync.
- An invalid edit cannot take the running app down (hot reload keeps the previous data) but does stop the next startup until fixed, which is the intended trade-off for a single-operator deployment.
- Semesters and their events are now data that must be extended each year by editing `timeline.json` (see `docs/CATALOG.md`).
- Operators need `docs/CATALOG.md` as the editing guide; the file shapes are enforced by Zod, not by documentation alone.
