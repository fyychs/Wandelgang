# ADR 0001: Single-Container TypeScript Monorepo

- **Status:** Accepted (2026-11-30)

## Context

The earlier campus app that Wandelgang replaces spans four repositories (Flutter client, FastAPI backend, Directus CMS, Python collector), requires PostgreSQL, Directus, and OpenAI API calls, and targets native app stores. Wandelgang must run as a web-only Progressive Web App with running costs of 2–5 EUR/month on a single small VPS and follow the same shared engineering rules as the other apps built on them.

## Decision

We will build Wandelgang as an npm-workspaces TypeScript monorepo with three packages:

1. `packages/shared` — pure domain types, Zod schemas, static LMU catalogs, and pure domain logic (zero framework or I/O dependencies).
2. `packages/server` — Express 5 server backed by SQLite (`better-sqlite3`, WAL mode) with built-in live fetchers for Studentenwerk Mensa, UB LMU Libraries, U-Kino/TU-Film, ZHS Sports, and LMU News.
3. `packages/web` — React 19 + Vite 8 + Tailwind CSS v4 + Lingui 6 + Zustand Progressive Web App with a minified offline service worker.

In production, esbuild bundles the server into `dist-server/server.cjs` and Vite emits static assets to `packages/web/dist`. Both run in one Node.js process inside a single Alpine Docker container with a SQLite data volume.

## Consequences

- One language, one strict TypeScript toolchain, one formatter, one test runner, and zero cross-service deployment drift.
- Memory footprint stays well under 256 MB RAM on a 2–5 EUR/month VPS with zero managed database fees.
- Static assets and the JSON API share one origin, eliminating CORS complexity and enabling clean Service Worker caching.
