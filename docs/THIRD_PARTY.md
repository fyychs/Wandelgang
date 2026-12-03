# Third-party material

Wandelgang's own code is licensed under the GNU Affero General Public License, version 3 or later (`LICENSE`). This file lists what in the repository, the image, or the running app comes from someone else, and under which terms.

## Roomfinder seed (`packages/server/src/data/roomfinder.json`)

- **What:** 43 streets, 104 buildings, 469 floors and 21,853 rooms of LMU Munich, with floor-plan file names and coordinates. It is bundled into the image and seeded into SQLite at startup.
- **Where it comes from:** the JSON files in `data_fetcher/src/roomfinder/constants/` of [lmu-devs/lmu_app_backend](https://github.com/lmu-devs/lmu_app_backend), last changed there in commit `888a02a` (2025-04-22). That repository is licensed under the GNU General Public License, version 3. The data itself describes LMU's buildings and rooms as LMU's own Raumfinder publishes them.
- **How it was transformed:** `scripts/import-roomfinder.mjs` keeps the IDs, names, addresses, coordinates and floor-plan file names, drops the room positions and plan sizes, removes duplicate room IDs and references that point nowhere, and writes one compact file. Run it with the source directory as its argument: `npm run import:roomfinder -- <directory>`.
- **Terms:** the file is distributed under the GPL-3.0 of its source repository; the license text is in `LICENSES/GPL-3.0.txt`. Beyond copyright, the maker of a database holds the EU database right in it (sections 87a ff. of the German UrhG); for the Raumfinder that is LMU, and a GPL notice cannot pass on rights its licensor does not hold.
- **What the app does with it:** the seed only feeds the room search. Wandelgang ships no floor plans: choosing a building or room opens the official LMU Raumfinder (`lmu.de/raumfinder`) at that place.

## Map tiles

The campus map loads raster tiles in the browser from basemap.de Web Raster of the Bundesamt für Kartographie und Geodäsie, under CC BY 4.0, with the attribution "© GeoBasis-DE / BKG" shown on the map (ADR 0005). No tiles are stored in the repository or the image.

## Live campus feeds

Mensa menus (Studierendenwerk München Oberbayern), UB opening hours, ZHS courses, U-Kino, TU Film and HM Kino programs, and LMU newsroom articles are fetched at runtime from their publishers, shown with a link back to the source, and cached in the server's database. None of this content is part of the repository or the image.

## npm packages

The runtime dependencies in `package-lock.json` are licensed under MIT, ISC, BSD-2-Clause, BSD-3-Clause and Apache-2.0, all compatible with the AGPL-3.0. The build writes the license text of every package in the web bundle to `licenses.txt` (`packages/web/build/licenseNotices.ts`), served at `/licenses.txt` and linked from Settings → Legal.
