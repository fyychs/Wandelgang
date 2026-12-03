# 0006 — Server-owned feed refresh, admin-only sync

- **Status:** Accepted
- **Date:** 2026-12-01

## Context

The server fetched five upstream feeds (Mensa, UB libraries, campus cinemas, ZHS sports, LMU Newsroom) every `REFRESH_INTERVAL_MINUTES` (30 minutes by default, 60 in `compose.yml`). The Settings screen also exposed a “Refresh campus data” button that called `POST /api/sync/refresh`, a public, unauthenticated endpoint. Anyone could trigger ~40 upstream requests plus LLM translation work, limited only to four requests per minute per IP. That is unnecessary for data that changes daily or weekly and opens the deployment to upstream blocks, amplification, and unnecessary cost.

## Decision

- The **server owns the cadence**: all five feeds refresh together every **360 minutes (6 hours)** by default, and once at boot when `FETCH_ON_STARTUP=true`. `REFRESH_INTERVAL_MINUTES=0` disables the timer.
- **Users have no refresh trigger.** The Settings button and the client-side sync request are removed; the app only reads cached data; server telemetry stays in the health/admin layer.
- `POST /api/sync/refresh` remains for the operator, but requires a bearer **`SYNC_ADMIN_TOKEN`**. Without a configured token the route answers 404; with a missing or wrong token it answers 401. The existing four-per-minute limit stays. The token is read once from the environment at startup (S40), compared in constant time, and never reaches the web bundle.
- `GET /api/health` exposes `refreshIntervalMinutes` so the client can state the cadence without knowing the server configuration.

## Consequences

- Upstream load drops by 6–12× compared with the previous 60/30-minute settings (31 canteen pages: 124/day at 6 hours instead of 744–1,488).
- Data can be up to six hours old; `/api/health` exposes the cadence and the API exposes the per-feed `updatedAt` timestamps for operators and future clients. If news freshness matters later, split into per-feed intervals rather than shortening the global one.
- Catalog overrides still hot-reload, but only through the token-protected endpoint or a container restart.
- The endpoint remains a deliberate operational interface, not an application feature; scripts on the server or another trusted machine use `curl` with `Authorization: Bearer`.
