# 0005 — basemap.de Web Raster for the campus map

- **Status:** Accepted
- **Date:** 2026-12-01

## Context

The Roomfinder campus map is a zero-dependency Web Mercator map in `packages/web/src/features/rooms/CampusMap.tsx`. It fetched raster tiles directly from `tile.openstreetmap.org`. The OpenStreetMap Foundation's tile usage policy requires a valid Referer, and this app sends `Referrer-Policy: no-referrer` from helmet, so the tiles answered 403. The OSMF tile servers are donation-funded and not a tile CDN for distributed apps; changing the header to get around the block would not change that.

## Decision

Use **basemap.de Web Raster**, the official German basemap of the Bundesamt für Kartographie und Geodäsie (BKG), through its public WMTS `GLOBAL_WEBMERCATOR` matrix (`https://sgx.geodatenzentrum.de/wmts_basemapde/...`). It needs no API key or account, covers the LMU map area, is licensed CC BY 4.0, and requires the source note "© GeoBasis-DE / BKG (year) CC BY 4.0" with links to BKG and the license. The web app's CSP allows only this tile origin.

## Consequences

- The map works without a key or account and without asking a volunteer service to carry app traffic.
- Coverage is Germany; outside it the map falls back to the coordinate background. That is acceptable for an LMU Munich app.
- The attribution pill credits GeoBasis-DE / BKG and CC BY 4.0 instead of OpenStreetMap. OpenStreetMap links in the building detail remain ordinary website links.
- Offline behaviour is unchanged: failed tiles are hidden and pins remain usable on the coordinate background.
