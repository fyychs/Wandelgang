# Catalog

Wandelgang keeps its curated campus data in seven editable JSON files validated by shared Zod schemas (ADR 0004). The files are the single source of catalog data (S38): there is no code-level copy, no CMS, and no database writes for catalog content. This guide is for the operator who edits them.

## The seven files

All files live in `packages/server/src/data/catalog/` and are loaded at server startup by `packages/server/src/catalog/catalogLoader.ts`.

| File                      | Contents                               | Bundled entries             |
| ------------------------- | -------------------------------------- | --------------------------- |
| `canteens.json`           | Studentenwerk canteens                 | 32 canteens                 |
| `libraries.json`          | UB LMU library metadata                | 17 libraries                |
| `links.json`              | official portals and study links       | 16 links                    |
| `benefits.json`           | Munich student benefits                | 14 benefits                 |
| `clubs.json`              | student clubs and initiatives          | 20 clubs                    |
| `timeline.json`           | semesters and academic-calendar events | 5 semesters, 15 events      |
| `roomfinder-aliases.json` | extra searchable building nicknames    | 76 aliases for 18 buildings |

Each file starts with a `version` field (currently `1`) followed by its collection. Three shapes repeat across files: localized text as `{ "en": "...", "de": "..." }`, opening hours as `{ "day": "mon", "start": "11:00", "end": "14:30" }` (`day` is `mon` through `sun`, times are `HH:MM`), and coordinates as `{ "latitude": 48.15085, "longitude": 11.58025 }`.

## Entry shapes

The Zod schemas in `packages/shared/src/schemas/catalog.ts` (built on `mensa.ts`, `libraries.ts`, `campus.ts`, `timeline.ts`) define the exact shapes; the tables below are a short map.

### canteens.json

| Field          | Shape                                                    |
| -------------- | -------------------------------------------------------- |
| `id`           | unique string, for example `mensa-leopoldstr`            |
| `name`         | string                                                   |
| `type`         | `mensa`, `stubistro`, `stucafe`, or `espressobar`        |
| `area`         | string, campus area for grouping                         |
| `address`      | string                                                   |
| `coordinates`  | `{ latitude, longitude }`                                |
| `urlId`        | Studentenwerk speiseplan ID (positive integer) or `null` |
| `openingHours` | opening-hour slots                                       |
| `servingHours` | opening-hour slots for meal service                      |

### libraries.json

| Field            | Shape                                                             |
| ---------------- | ----------------------------------------------------------------- |
| `id`             | unique string                                                     |
| `name`           | string, must match the UB opening-hours table to sync live hours  |
| `category`       | `central`, `subject`, or `study_center`                           |
| `address`        | string                                                            |
| `coordinates`    | `{ latitude, longitude }` or `null`                               |
| `rawHoursText`   | German hours sentence; live sync overwrites it                    |
| `openingHours`   | opening-hour slots; live sync overwrites them                     |
| `websiteUrl`     | URL                                                               |
| `reservationUrl` | Anny booking URL or `null`                                        |
| `note`, `noteEn` | German and English notice or `null`; live sync can replace `note` |
| `phone`          | string or `null`                                                  |
| `subjectAreas`   | list of strings                                                   |
| `facilities`     | list of strings                                                   |
| `areas`          | list of `{ "name": ..., "hours": ... }` reading areas             |

### links.json

| Field         | Shape                                                                                              |
| ------------- | -------------------------------------------------------------------------------------------------- |
| `id`          | unique string                                                                                      |
| `category`    | `study`, `campus`, or `admin`                                                                      |
| `title`       | localized text                                                                                     |
| `description` | localized text                                                                                     |
| `url`         | URL                                                                                                |
| `facultyIds`  | list of faculty ids from `packages/shared/src/data/faculties.ts`; empty shows the link to everyone |

### benefits.json

| Field         | Shape                                                    |
| ------------- | -------------------------------------------------------- |
| `id`          | unique string                                            |
| `category`    | `transport`, `culture`, `software`, `media`, or `sports` |
| `title`       | localized text                                           |
| `description` | localized text                                           |
| `url`         | URL                                                      |

### clubs.json

| Field          | Shape                                                                                              |
| -------------- | -------------------------------------------------------------------------------------------------- |
| `id`           | unique string                                                                                      |
| `name`         | string                                                                                             |
| `category`     | `tech`, `culture`, `music`, `debate`, `entrepreneurship`, `sustainability`, `sports`, or `council` |
| `description`  | localized text                                                                                     |
| `url`          | URL                                                                                                |
| `email`        | email or `null`                                                                                    |
| `instagramUrl` | URL or `null`                                                                                      |
| `foundingYear` | integer or `null`                                                                                  |
| `location`     | string or `null`                                                                                   |

### timeline.json

`semesters` entries:

| Field              | Shape                                  |
| ------------------ | -------------------------------------- |
| `id`               | unique string, for example `ws2026`    |
| `kind`             | `winter` or `summer`                   |
| `label`            | localized text                         |
| `startDate`        | ISO date `YYYY-MM-DD` (semester start) |
| `endDate`          | ISO date (semester end)                |
| `lectureStartDate` | ISO date (first lecture day)           |
| `lectureEndDate`   | ISO date (last lecture day)            |

`events` entries reference a semester by `semesterId` (which must exist), pick a `kind` from `lecture_start`, `lecture_period`, `winter_break`, `semester_break`, or `fee_deadline`, carry a localized `title`, and span `startDate` to `endDate` (inclusive ISO dates).

### roomfinder-aliases.json

A single map `aliasesByBuildingId` from Roomfinder building part ids to extra searchable nicknames:

```json
{
  "version": 1,
  "aliasesByBuildingId": {
    "bt0030": ["GSP", "Hauptgebäude", "HGB", "Audimax", "Große Aula", "Zentralbibliothek", "LMU"]
  }
}
```

The keys are the internal `bt...` building part ids (find them in `packages/server/src/data/roomfinder.json` or a building-detail URL). Aliases only make the building findable by nickname in search; official Roomfinder links always use the building's `bw...` code and are unaffected. Duplicates of existing names are dropped when applied.

## Editing and validating

After editing, run:

```bash
npm run validate:catalog
```

The script (`scripts/validate-catalog.mjs`) loads every file through the same loader as the server and fails on the first problem. It checks that all seven files exist, that every entry parses against its Zod schema, that ids are unique within each collection, that every timeline event references an existing `semesterId`, and that every alias building id exists in `roomfinder.json`. To validate an override directory instead of the bundled one, pass it as an argument:

```bash
npm run validate:catalog -- /path/to/override/dir
```

Without an argument the script also falls back to the `CATALOG_DIR` environment variable. A file that is missing or fails validation stops the server at startup with a message naming only the file, never a server path.

## Overrides via CATALOG_DIR

Set `CATALOG_DIR` to a directory with corrected files to override the bundled catalog without a rebuild. Only files that exist in `CATALOG_DIR` are overridden; every other file keeps coming from the bundled catalog (`packages/server/src/data/catalog/` in a checkout, `data-seed/catalog` inside the Docker image). A file in `CATALOG_DIR` replaces its bundled counterpart completely — it must be valid on its own, not a patch. `GET /api/health` reports the current state under `catalog` (`overrideActive`, the overridden file names, and entry counts), and the health endpoint reports the same status and refresh cadence for operators.

## Hot reload

`POST /api/sync/refresh` reloads the catalog from disk before refreshing the upstream feeds. It is admin-only: set `SYNC_ADMIN_TOKEN` and send `Authorization: Bearer $SYNC_ADMIN_TOKEN` (without a token the route is disabled and returns 404). On success the new data is swapped in atomically, roomfinder aliases are re-applied, and libraries are reconciled. On any error — missing file, invalid JSON, schema violation — the previous data stays in place and the response carries a `catalogReload` result with `{ ok: false, error }`, where the error names the file and the JSON path of the problem but never a server directory. The endpoint is rate-limited to four requests per minute. Users cannot trigger it from the app; the server refreshes feeds automatically every `REFRESH_INTERVAL_MINUTES` (6 hours by default).

## Library opening hours precedence

`libraries.json` is curated metadata, but opening hours come from the university when possible. The live UB opening-hours sync overwrites `rawHoursText`, `openingHours`, and (when the live table has one) `note` with the scraped values; every other field is only ever taken from the JSON file. Libraries that appear in the live UB table but not in `libraries.json` are added automatically with an `ub-` id prefix and placeholder metadata. Editing hours in `libraries.json` therefore only changes what is shown until the next successful library sync.

## Extending the semesters

`timeline.json` is data with an end date: the bundled file covers semesters through Winter Semester 2027/28. Each year, add the new semesters and their events (lecture start, breaks, fee deadlines) before the last one ends, run `npm run validate:catalog`, and hot-reload or restart. The semester progress on the Home screen and the timeline view read exclusively from this file.
