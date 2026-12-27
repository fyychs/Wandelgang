# Changelog

## 0.1.33 — 2026-12-27

- **Loading:** the placeholder shown while a screen loads stands still instead of pulsing. It keeps the look it had with reduced motion. The design audit refuses any animation without end other than a spinner, in markup and in stylesheets (AMSY, "Bewegung": nothing pulses).
- **Deploy:** after the container runs healthy, `scripts/deploy-home.mjs` keeps three versions of the image on the server and on the machine that built it, the running one included, and removes older ones (shared rule S46). An older image goes only when the commit in its tag is on the remote, so it can be built again; an image a container still uses stays, other images are not touched, and nothing is pruned.
- **Repository:** comments in the design audit and the browser checks, and two notes in `docs/DESIGN_SYSTEM.md`, refer to the AMSY check list. The privacy policy test that keeps the names of the installation's own machines, provider and place out of the page reads them from a list that stays out of the published code, and is skipped where the list is absent. Two test constants were renamed so that the secret scan no longer mistakes them for keys.

## 0.1.32 — 2026-12-26

- **Semester dates:** from 24 December to 6 January the semester card on Home and Semester dates say "Vorlesungsfreie Tage" / "Winter break" instead of "Lecture period". The German name is the one LMU uses for these days.

## 0.1.31 — 2026-12-26

- **Mensa:** a day a canteen is closed now says so with the reason its menu page gives, such as "Closed: Holiday", instead of showing the placeholder as a dish with a price. Such a day is not in the dish search.
- **Home:** when the Mensa preview shows another day than today, it names that day.

## 0.1.30 — 2026-12-23

- **Reset:** Settings → Data and about → Reset is now called "Reset app data". Its confirmation says what goes: your preferences, schedule and grades. The one-time notes show again afterwards.
- **Deleting:** a schedule entry or a grade is deleted only after you confirm it in its row.
- **Menus and opening hours:** the German text appears as soon as it is read; the English follows once it is translated.
- **Server:** feed pages are read on a thread of their own, so the app keeps answering meanwhile. A page that takes too long or needs too much memory is skipped, and its source keeps its last data.

## 0.1.29 — 2026-12-23

Fixes from a review of reliability, security and the first load, and privacy policy 1.6:

- **Offline:** the app works offline again after one visit, in English and German. Reloading without a connection keeps the offline copy, and the app also starts when the server answers with an error.
- **When the server is slow:** after 15 seconds without an answer, a screen shows its stored copy instead of waiting.
- **Study data:** importing a file that is not a Wandelgang backup shows the existing error and changes nothing. Two open copies of the app no longer overwrite each other's entries. Impossible dates and times are refused, imported entries keep their own ids, and the calendar export keeps every character whole.
- **Home:** the Mensa preview no longer shows a menu whose day has passed.
- **Feeds:** a feed page that cannot be read keeps the last data that could, and the five sources refresh independently of each other. News links lead only to LMU's own website.
- **Server:** it holds up better against broken or unusually large feed pages and against many open requests at once.
- **Privacy policy 1.6:** it names everything the offline copy keeps and says that request counts per IP address last at most two minutes. Images load only from the hosts the policy names.
- **Operation:** the Caddy site template shares the connections to the app out by client address, restoring a backup checks the copy before it replaces the database, and others can no longer block the operator's feed refresh.

## 0.1.28 — 2026-12-23

The screens checked against AMSY and corrected, and privacy policy 1.5:

- **Shared controls:** segmented controls look as in Scribbl (a `surface` track with a `border` line, the chosen segment raised with a ring and the accent text, 4 px from the track's edge on all four sides) and share the row's width on a phone; buttons, switches, pills and small links reach 48 px for a finger through an invisible touch area instead of growing; the switch's thumb slides again.
- **The app's own select and date and time fields** (AMSY 5a): no native picker is left. The faculty, the target ECTS, the schedule's kind and repetition, Language in Settings, and the filters with more choices than a phone row holds (cinema host, student clubs, student benefits, map area) open the app's own list, a sheet on a phone. A date is typed as TT.MM.JJJJ or MM/DD/YYYY, a time as HH:MM, with an inline hint when it is not one.
- **Screens:** one header for every screen; cards and lines in `border`, so they keep their edge in Dark and Pure black; descriptions in 12 px instead of the 11 px caption; spacing on the 4 px grid; 24 px icons in empty states; kinds of events, schedule items, cinemas and clubs as category tags rather than status colors; "Closed" on Home in the danger color with a clock, as elsewhere; one icon for links that leave the app; the chosen day in Mensa and the chosen floor in a building in the canteen chip's look.
- **Shorter placeholders** where a phone cut them off.
- **Design audit and browser checks** keep these corrections (`tests/e2e/amsyCheck.spec.ts`); `docs/DESIGN_SYSTEM.md` lists what stays open.
- **Privacy policy 1.5:** an operator can describe where the installation runs and which logs are kept in front of it (`PRIVACY_HOSTING_EN`, `PRIVACY_HOSTING_DE`, ADR 0007); the policy shows it at the end of section 4. The GWDG item applies when machine translation is on.

## 0.1.27 — 2026-12-19

Machine translation can be switched off, and a parser dependency update:

- **Machine translation switch:** `MACHINE_TRANSLATION=off` in the server's configuration sends no text to a language model, even with `LLM_API_KEY` set, and the answers drop every English text a model wrote, so English pages show the German originals. The default stays on. It is a server setting, not one in the app's Settings, because the server translates public texts for everyone and nothing a person enters reaches the model (S54, ADR 0003).
- **Dependencies:** `node-html-parser` 9.0.20 brings `css-select` 7 and `css-what` 8.1.0, which fixes three advisories in `css-what` 6 that Wandelgang could not reach (it passes only fixed selectors); their exceptions are gone from `osv-scanner.toml`.

## 0.1.26 — 2026-12-17

Contact form, privacy policy 1.4, and LMU's new Roomfinder:

- **Imprint 1.1:** where the operator runs a contact form, the imprint links it under the email address, in English and German (`IMPRINT_CONTACT_*`, ADR 0007).
- **Privacy policy 1.4:** section 1 says where that contact form runs and links the privacy section that covers it; the policy now also names the app files the browser keeps for offline start, the one-minute request count per IP address that protects the app from abuse, and the servers news and cinema images load from (lmuprod-media.e-spirit.cloud, www.unifilm.de).
- **Roomfinder links:** LMU's new Roomfinder opens Wandelgang's room links on the room's or the building's page. Leopoldstr. 30 and Lindwurmstr. 23 are no longer listed there, so their links open the Roomfinder's start page.
- **Design:** AMSY 1.6.0; contrast is measured as APCA, and the green text in Dark is a little lighter (`#58d98b`).

## 0.1.25 — 2026-12-03

Plainer descriptions:

- **Search and link preview texts:** the page descriptions say only what the app shows: "Speisepläne von 32 Mensen" instead of "aller 32", links to the official Roomfinder instead of floor plans, lecture-free periods and re-registration deadlines instead of public holidays, and "Stundenplan" instead of "Studienplaner".
- **Color:** the docs call the accent a green that matches LMU's, not LMU's own color.

## 0.1.24 — 2026-12-03

A link preview on every public page:

- **Link previews:** the imprint and the privacy policy now show a card with title, description and image when their link is shared, like the app's pages; both stay out of search engines.
- **Share card:** the image shows the app icon, "Wandelgang" and one line, "Inoffiziell, für Studierende der LMU".
- **License:** the copyright notice stands at the end of `LICENSE`, after the unchanged AGPL-3.0 text, so GitHub recognizes the license.

## 0.1.23 — 2026-12-02

The Roomfinder opens every room on a map, and the room search can be switched off:

- **Roomfinder links:** LMU's Roomfinder lists one floor per plan, so rooms on floors that share a plan with another building part (666 rooms, such as Ludwigstr. 31 RG) opened it without a map. Their links now open the floor with that plan; every other room still opens directly.
- **Switch:** `ROOMFINDER_ENABLED=false` removes the room search for operators: the room API, the `/rooms` page and its sitemap entry, the Roomfinder tab, the Home room search and the schedule's room links. It is on by default. On phones, the bottom bar spreads the remaining tabs over the full width.
- **Link check:** `npm run check:roomfinder` checks against LMU's live site that the app's Roomfinder links still resolve. It runs by hand and in the release run, never on a schedule.

## 0.1.22 — 2026-12-02

A steady Mensa count in the health report:

- **Health:** `/api/health` reports the Mensa source as the number of dishes held for all canteens on every sync. Before, a sync in which no menu had changed reported the number of canteens instead (31 instead of 1101 with the same data).

## 0.1.21 — 2026-12-02

Cleaner share and search metadata, and TU-Film screenings with their real dates:

- **One canonical address:** a request that names the default port (`Host: …:443`) no longer puts that port into the canonical link, `og:url`, `og:image`, `robots.txt` or `sitemap.xml`.
- **Page titles:** the titles shown in search results and link previews now describe each page for the LMU München (for example "Raumfinder & Campus-Karte für die LMU München") instead of reading like names of LMU services, and the Mensa title names Munich rather than the LMU.
- **TU-Film screenings:** since tu-film.de was rebuilt, every TU-Film screening carried the time of the last sync as its date, and one showed a date as its title. The sync now reads the semester program, with the right date, the venue (Munich or Garching) and original versions marked; a screening without a readable date is left out.

## 0.1.20 — 2026-12-02

Reliable messenger share cards and search-engine basics:

- **Share card (WhatsApp, Signal, Telegram, social):** `scripts/generate-icons.py` now renders a 1200 × 630 opaque PNG share card (`og-card.png`, ~45 KB) on AMSY warm paper with the green top bar, rounded portico icon, title, and feature pills. Every app route now emits complete Open Graph (`og:title`, `og:description`, `og:url`, `og:image`, `og:image:secure_url`, `og:image:width`, `og:image:height`, `og:image:type`) and `twitter:card` (`summary_large_image`) tags with absolute URLs derived from optional `PUBLIC_URL` or the sanitized request host/protocol (S22). Public share images and icons now set `Cross-Origin-Resource-Policy: cross-origin` and `Cache-Control: public, max-age=3600, stale-while-revalidate=86400` so link-preview clients and web messengers fetch them reliably.
- **Search engines:** added real `/robots.txt` (disallowing `/api/` only, never disallowing `/imprint.html` or `/privacy.html` so crawlers see their `noindex` per S47) and `/sitemap.xml` (listing only the six public campus routes, never legal pages or settings), route-specific `<title>`, `<meta name="description">`, `<link rel="canonical">`, Schema.org `WebApplication` JSON-LD, client-side localized `document.title` updates, a `<noscript>` overview for non-JS crawlers, and HTTP `404` (`X-Robots-Tag: noindex`) for unknown paths instead of Soft-404 `200` responses.

## 0.1.19 — 2026-12-02

Native form controls in the main color, and screenshots for the project page:

- **Native controls in the accent green:** AMSY 1.5.0's `amsy.css` sets `accent-color` on `:root`, so native checkboxes, radios and sliders (the "Ungraded pass" checkbox under Grades) take the accent in every theme: `#00883a` in Light, `#52d687` in Dark and Pure black. The app's own rule for them is gone; the design audit pins the new copy.
- **Screenshots:** `docs/screenshots/` holds two phone screens (Today at LMU, Mensa) in Light and Dark, 390 × 844 CSS px at scale 2, taken from the live app with a fresh profile. The public snapshot treats the folder as public.

## 0.1.18 — 2026-12-02

The legal pages stay out of search engines:

- **Imprint and privacy policy not indexed:** the server sends `X-Robots-Tag: noindex` for `/imprint.html` and `/privacy.html`, and both pages carry `<meta name="robots" content="noindex">` (the imprint had it before). They are not disallowed in `robots.txt`, since a crawler that may not fetch them never sees the noindex. A test pins the header, the tag and that no other page gets them.

## 0.1.17 — 2026-12-02

Shared update notice, S49 app icons in the app's green, and updated shared rules:

- **Update available notice (S48):** when `/api/health` reports a strictly newer version than the loaded app, a bottom toast (`Update available (vX.Y.Z)` / `Update verfügbar (vX.Y.Z)`) appears in the toast stack above the mobile navigation bar, outside the routes and error boundaries. It checks at start, when the connection returns, when a long-open tab becomes visible or ticks its interval, and when a lazily loaded chunk is missing (`vite:preloadError` or dynamic import failure); it never reloads on its own. **Reload** keeps its width while disabled with a spinning icon, unregisters the service worker, clears the caches, and loads the page fresh; **Dismiss** suppresses that version until the next start or a newer release.
- **App icons in the app's green (S49):** `packages/web/public/icon.svg` is now a full-bleed 512 × 512 square master in a green that matches LMU's (`#00883a`) carrying the white portico glyph at 72 % of the edge, optically centered. `scripts/generate-icons.py` renders the 25 %-rounded favicons (`favicon.svg`, `favicon.ico`) and `"purpose": "any"` PNGs (`192`, `512`), the opaque 180 × 180 `apple-touch-icon.png`, and separate opaque `"purpose": "maskable"` PNGs (`192`, `512`) scaled into the 80 % central safe circle. `tests/quality/appIcons.test.ts` checks all committed icons and `manifest.json`.
- **Legal links on desktop (S47):** "Imprint · Privacy" ("Impressum · Datenschutz") now sits left-aligned directly below **Settings** in the desktop sidebar (`SidebarLegalLinks`), while staying at the foot of every tab on phones (`LegalFooter`, `md:hidden`).

## 0.1.16 — 2026-12-02

The legal pages in AMSY's shared form, the legal links on every tab, a nightly backup, and deploys from a commit:

- **Imprint · Privacy on every tab:** a line "Imprint · Privacy" ("Impressum · Datenschutz") stands at the foot of every tab, below the content on a phone and as a quiet strip at the bottom on desktop, so both pages are one step away (shared rule S47). A device learns it once: a new one in the welcome card, one that dismissed the welcome before in a short note on Home. The privacy policy (version 1.3) lists that note's dismissal among the small UI state kept on the device.
- **Legal pages in AMSY's form:** the privacy policy and the imprint use AMSY's legal page form (shared rule S47; introduced in 1.1.2, the copy is 1.3.1's, which changed only a comment), which was modeled on these pages: `/amsy.css` with the app's green roles, then AMSY's `legal.css`, both built from the one copy in `src/styles`. The headings now stay within the five interface sizes (the 24 px title and its documented deviation are gone), each language sits in a `surface-raised` frame like the settings cards (gray in Dark), and the imprint numbers its sections and shows its version and effective date. The design audit pins both AMSY copies.
- **Name test:** the former project name and the name of the app Wandelgang replaces may only stand where `scripts/old-names.mjs` allows them, each place with its reason: this changelog, the GPL attribution of the Roomfinder seed, and the not-affiliated disclaimer in the welcome card and in Settings. A quality test checks every file of the repository, paths included, and fails on an allowance that is no longer needed; the public snapshot refuses an export with an old name outside the list. `node scripts/old-names.mjs` prints the counts.
- **Backup:** `deploy/home/wandelgang-backup-export.sh` is the forced command of a backup key on the server at home. It writes one tar with a consistent, checked copy of the database (the translation cache is the part that costs quota to rebuild) and nothing else; the `.env` stays out. docs/HOSTING.md, "Backup", also tells how to put a copy back.
- **Fix:** normalizing a Mensa text twice no longer changes it again: separators left at either end ("!;;") are now removed all at once, not one per pass (found by the property test).
- **Security policy:** `SECURITY.md` says which version gets security fixes and how to report a vulnerability privately: through GitHub's private vulnerability reporting or by email, never in a public issue.
- **Public mirror:** each release replaces the public repository with one commit of its own, with no history (shared rule S44). The snapshot script also refuses a document under `docs/` that is not named public, so a new review or hand-off cannot slip into the mirror.
- **Development:** the Vite dev server forwards `/imprint.html` to the API server, so the links at the foot of each tab reach the imprint there too.
- **Deploy from a commit:** `scripts/deploy-home.mjs` builds the image from a `git archive` of the commit it names, never from the working tree, so no ignored local file can reach it (shared rule S46, which the project's layout already follows: source in `~/Code/Wandelgang`, the service with only its compose file and `.env` on the server).

## 0.1.15 — 2026-12-01

- **Tab rows on desktop:** a mouse wheel now scrolls an overflowing tab row sideways (map areas, campus sections, library groups and every other segmented row) until its end, then the page scrolls on; trackpad swipes, Shift + wheel and Ctrl + wheel keep the browser's own behavior.

## 0.1.14 — 2026-12-01

Map areas, libraries and learning centers, cleaner Mensa cards, and a harder container:

- **Map areas:** a tester found the campus map's four presets confusing ("Campus", a street called "Oettingen", no medicine area). The map now offers every place LMU has buildings, taken from the buildings themselves: City center (65), Medicine, city center (15), Großhadern / Martinsried (14), English Garden (4), Schwabing West, Freimann and Oberschleißheim (2 each), and All buildings, which now reaches out to zoom 11 so Oberschleißheim and Martinsried fit together. Each area zooms to fit its buildings; the row scrolls sideways on a phone like the other tab rows.
- **Libraries and learning centers:** the Libraries screen has two tabs, Libraries (central and subject libraries) and Learning centers (Lernzentren and PC rooms, the UB's own grouping), and Home counts both. The UB page's main-building services (UB.info, loan desk, the historical collections reading room) are areas of the central library, and the four law departments are areas of the law library instead of overwriting its hours (it showed the criminal-law hours). Four locations are new in the catalog (art history, Leo 13, the Martinsried learning center, the Großhadern clinic library), all addresses follow the UB's location pages (biology moved to Großhaderner Str. 4, veterinary medicine to Königinstr. 10b, the medical library is the Medizinische Lesehalle at Beethovenplatz 1), and all coordinates come from the LMU Roomfinder's building data or OpenStreetMap (some were up to 150 m off). The UB website links of every library point to its live location pages; the old ones answered 404.
- **Wider dish titles:** the price moved into the category line of a dish card, so the title uses the card's full width: on a 420 px card "Schweinesteak (1 Stück) mit Pflaumen und karamellisierten Lauchzwiebeln" takes two lines instead of four.
- **Clean dish names:** Mensa titles and categories are normalized at the edge: one line, single spaces, no space before a comma and one after it (13 dishes had "Gemüse , dazu" or "Basilikum ,Paprikasauce" on 2026-12-01); the parser version bump re-reads unchanged pages once.
- **Container:** the runtime image carries no package managers any more (npm, npx, corepack, yarn and apk are removed); only `node` runs.
- **Design system:** AMSY 1.0.0, which adds the category roles; the design audit pins the copy so it cannot drift.
- **Dependencies:** vitest 5.0.5 and tsx 4.23.15 take the fixes of three development-only advisories; the remaining development-only minimatch advisory is listed with its reason in `osv-scanner.toml`.
- **Docs and comments** describe the design itself instead of naming another app's internal files.

## 0.1.13 — 2026-12-01

License and provenance before the first public release:

- **License:** Wandelgang is now licensed under the GNU AGPL, version 3 or later (`LICENSE`). Settings → Data and about links the source code next to the privacy policy, from the single `SOURCE_CODE_URL` constant that a fork changes.
- **Third-party material:** `docs/THIRD_PARTY.md` records where the Roomfinder seed comes from (GPL-3.0, text in `LICENSES/GPL-3.0.txt`), the basemap.de tiles, the live campus feeds, and the npm license set. The importer takes its source directory as an argument instead of a fixed sibling checkout and reproduces the bundled seed byte for byte.
- **Upstream politeness:** Mensa and U-Kino are fetched from their canonical URLs (one request per page instead of a redirect and a second request), and the User-Agent names the source code URL as a contact.
- **CI:** the tag-only release check runs on Node 26, the version the image ships.
- **Independent project:** Settings → Legal states that Wandelgang is not affiliated with LMU Munich or LMU Students.
- **Imprint:** the server renders an English/German imprint at `/imprint.html` from the operator's `IMPRINT_*` settings (ADR 0007), and production refuses to start without one. Settings → Legal links it, and the privacy policy (now version 1.2) names the controller through it and mentions the security cookie that the basemap.de tile server sets when the map opens. Both legal pages share `legal.css`.
- **Welcome:** the first visit on a device shows a welcome card on Home: Wandelgang is an alternative to an app many students liked that its developers have since switched off, built in two days and not affiliated with LMU Munich or LMU Students, with a link to the source code, and in a browser tab how to install it on iPhone (Safari, Add to Home Screen) and Android (Chromium browsers, Install app) so schedule and grades are kept. Dismissing it folds it away and keeps it gone on that device.
- **Translation in the background:** answers from the language model stream, so a chunk may take minutes with a large model (Node's fetch otherwise gives up after 300 s without response headers); `LLM_TIMEOUT_MS` now defaults to 10 minutes and goes up to 30. Every finished chunk is stored at once, a rate limit ends the run, and the server log sums up each run without texts or keys.
- **Software licenses:** the build writes `licenses.txt` with the license text of every npm package in the web bundle (the minified bundle drops their comments), linked from Settings → Legal.
- **Old name:** the migration from the pre-rename storage keys, database file and cache prefix is removed; no public installation ever ran under the old name.
- **Clubs:** the clubs list has 19 entries.
- **Offline start:** opening the privacy policy in the installed app no longer replaces the cached app shell; the service worker leaves the legal pages to the network.

## 0.1.12 — 2026-12-01

Upcoming-only cinema and a full AMSY pass:

- **Campus cinema:** the cinema tab now defaults to **Upcoming** and offers an **All** view for past screenings. The filter compares published wall-clock times with Munich time, and the Home campus highlight picks the next upcoming screening instead of the earliest cached one.
- **AMSY corrections:** the switch thumb is 16 px, removed focus outlines are restored, the loading skeleton respects reduced motion, the type utilities are real Tailwind utilities so `sm:type-body`/`md:type-body` compile, native checkboxes use the app accent, and the mobile header/main account for the top and bottom safe areas.
- **Touch and motion:** map pins and attribution meet the 24 px minimum, progress fills glide on the shared 450 ms token, and the Mensa upcoming-dates fold animates with the 180 ms row token instead of cutting.
- **Consistency:** library facility tags and the Settings scope badge use the shared `TagBadge`, library warnings pair their warning colour with an icon, and user-facing copy no longer says “cached”. The standalone privacy page now honours the stored Light/Dark/Pure black theme before paint.
- **Audit:** the design audit also rejects removed outlines, raw motion durations/easings, non-token radii, and keyframe animations without `motion-reduce:animate-none`. A new browser-level E2E test asserts the stored theme on the privacy page, compiled responsive type, the accent, pill badges, native checkbox accent, and the focus ring.

## 0.1.11 — 2026-12-01

Uniform Mensa rows and consistent library badges:

- **Mensa grid:** collapsed dish cards in one row now stretch to the tallest card, so every row is uniform. Opening a card expands its content and the row height together; the other cards in that row share the same height instead of leaving a ragged grid.
- **Library badges:** facility tags (Eduroam, Bookscanner, Testothek, Gruppenräume, …) now use the shared `TagBadge` pill from Mensa and the Semester dates screen instead of the old custom `rounded-md` spans.

## 0.1.10 — 2026-12-01

Library opening-hours edge case:

- **Service windows are separate:** UB rows such as “Ausleihe von Tests: Montag – Freitag 10 – 12 Uhr” no longer overwrite the library's main schedule. The parser splits service labels (Ausleihe, Testothek, Beratung, Sprechstunde, Servicezeiten, Gruppenräume) into the existing `areas` list, so the card shows the main Mon–Fri 8–22 hours (and Saturday 10–20) and an “Ausleihe von Tests” row with its own 10–12 hours.
- **Status:** The Psychologie/Pädagogik/Soziologie library is therefore reported open during its normal hours instead of closed because the test-lending window had already ended.
- **Coverage:** Added parser tests with the real UB row and an opening-status test at 13:30 Munich time.
- **Mensa upcoming:** “Upcoming dates” now returns only dates after today; the current day's other-canteen appearances are no longer mixed into the list. The 0.1.11 polish changes this to uniform row heights.

## 0.1.9 — 2026-12-01

Rename to **Wandelgang**, a quieter Settings screen, and two Mensa polish fixes:

- **Rename:** The app, PWA metadata, workspace packages (`@wandelgang/*`), imports, docs, server log, User-Agent, ICS export, and download names now use Wandelgang instead of LMU Studentes. LMU remains only as a factual reference to the campus/data sources; the README and privacy policy state that Wandelgang is an independent project, not an official LMU service. Existing device data is migrated from the old `studentes_*` storage keys; a pre-rename `studentes.db` is copied to `wandelgang.db` once when found. The service worker removes both old and new cache prefixes.
- **Settings:** Removed the entire server-telemetry block from Settings → Data and about (feed status, per-source timestamps, refresh cadence, translation-cache stats, JSON-catalog counts, status badges). The tab now contains only device storage, the privacy-policy link, reset, and the version. `/api/health` remains available to operators.
- **Mensa:** The Alcohol marker is now an amber warning badge with a Wine icon; “Upcoming dates” sits in a right-aligned footer so it has the same position on every dish card.
- **Upgrade note:** Docker deployments use the new `wandelgang_data` volume and `wandelgang.db`; if you need the old server cache/translation cache, copy it from the previous volume before starting. Personal data is device-local and is migrated automatically. The repository folder/remote name is unchanged.

## 0.1.8 — 2026-12-01

Mensa markers corrected against the official Studentenwerk legend, with real allergen and additive badges:

- **No invented meat:** `data-essen-fleischlos="0"` means only “not meatless”; it is also set for gelatine desserts and cheese with animal rennet. The parser no longer adds a `Meat` label for it. Meat now comes only from the explicit `S`/`R`/`K` type codes, shown as Pork/Beef/Veal.
- **Complete mappings:** Added the missing generic `Sc` (tree nuts), all cereal subtypes (rye, barley, oats, spelt) and nut subtypes (almonds, hazelnuts, walnuts, cashews, pistachios), plus the official additives 1–15, including **Gelatine (14)** and **animal rennet (15)**. `docs/MENSA_MARKERS.md` records the full table; Settings can exclude generic groups or individual allergens.
- **Real badges:** Dish cards now show diet labels, allergens, and additives as AMSY `TagBadge`s — accent for vegan/vegetarian, neutral for other diet/allergen labels, muted for additives — instead of status colors and a comma-separated text line.
- **Regression coverage:** The parser test now uses the official Mousse Walnussgeschmack example (gelatine, `Sc`/`ScW`, no meat) and the E2E fixture asserts the Gelatine badge appears and `Meat` does not.
- **Roomfinder favorite:** The focused building in campus-map mode (the pinned card above the list) now has the same favorite star as the detail header and the other building rows.

## 0.1.7 — 2026-12-01

Security hardening and a published privacy policy:

- **External URLs:** every link/image schema now requires HTTPS (`HttpsUrlSchema`), so a hostile feed or catalog override cannot inject `javascript:`, `data:`, or `http:` URLs into an `href`/`src`.
- **Admin and API limits:** the admin refresh limiter keys on the socket address instead of spoofable `X-Forwarded-For`; token comparison hashes both values with SHA-256 before the constant-time compare; `/api` gets a 600-requests/minute client limit; Roomfinder `LIKE` patterns escape `%`/`_`/`\`.
- **Upstream fetches:** a hard 5 MB response cap and same-host HTTPS-only redirects (three hops) prevent OOM restart loops and redirect pivots from a compromised upstream.
- **Headers and errors:** added `Permissions-Policy` (camera/microphone/geolocation off), CSP `base-uri`/`form-action`, `Cache-Control: no-store` on `/api`, generic body-parser errors, and sanitized health errors.
- **Local data:** JSON backup imports reject files over 5 MB and arrays over 5,000 entries.
- **Privacy policy:** new bilingual page at `/privacy.html`, linked from Settings → Legal; `docs/PRIVACY.md` records the data-flow summary.

## 0.1.6 — 2026-12-01

Server-owned feed refresh and an admin-only sync endpoint:

- **Automatic refresh (ADR 0006):** The server now refreshes all five upstream feeds (Mensa, UB libraries, campus cinemas, ZHS sports, LMU Newsroom) every **6 hours** by default instead of every 30–60 minutes, and once at boot when `FETCH_ON_STARTUP=true`. `REFRESH_INTERVAL_MINUTES` stays configurable; `0` disables the timer.
- **No user trigger:** Removed the Settings “Refresh campus data” button and the client-side sync request. `POST /api/sync/refresh` now requires the `SYNC_ADMIN_TOKEN` bearer token for scripts on the server or another trusted machine; without a configured token it returns 404, with a missing/wrong token 401, and the four-per-minute limit stays. The web app never calls it.
- **Visible cadence:** `GET /api/health` reports `refreshIntervalMinutes`; the Settings cadence view introduced here was removed again in 0.1.9 in favour of a device-only Data tab. Catalog overrides still hot-reload through the admin endpoint or a container restart.
- The refresh path, config, compose defaults, hosting and catalog docs, and tests were updated; the old public refresh behavior and its UI strings are gone.

## 0.1.5 — 2026-12-01

Design consistency pass across the shell and tab screens:

- **Brand icon:** The sidebar and mobile header now show the green campus-building app icon instead of the old "L" monogram.
- **Screen toolbars (AMSY):** Libraries, Semester dates, Campus, and Roomfinder now put search, filters, and tab selectors in a white `surface-raised` bar directly below the title bar (raised gray in Dark, black in Pure black). Segmented tracks use the same raised surface and control border, so selectors read white instead of sitting on the page gray.
- **Tab transitions:** Tab content now fades and lifts in over 180 ms and the list resets to the top; AMSY's reduced-motion rule collapses it to 0 ms. Libraries filter changes animate the result grid.
- **Audit:** Extended `scripts/design-audit.cjs` with checks for bare shadows, non-token radii, arbitrary pixel type sizes, and `transition-all`; the full audit (47 files, 48 icons) and axe WCAG 2.1 AA pass in Light, Dark, and Pure black.

## 0.1.4 — 2026-12-01

Roomfinder campus map rebuilt and map data moved off the volunteer OSM tile servers:

- **Map data (ADR 0005):** The campus map now uses basemap.de Web Raster from BKG (CC BY 4.0, no API key), with the required "© GeoBasis-DE / BKG (2026) CC BY 4.0" note. tile.openstreetmap.org answered 403 because the server sends `Referrer-Policy: no-referrer`, and volunteer-run OSM tiles are not a CDN for distributed apps, so the app no longer requests them. Tiles are Web Mercator at z12–18, and the map stays usable offline with pins on the coordinate background.
- **Campus-map layout:** The List/Campus map switcher moved from the title bar into its own bar below it. The map-area presets use the same Segmented control as the Mensa filters. Campus-map mode keeps the building list under the map; the selected building is pinned at the top with its full name and address and the "Show floors"/"Official Roomfinder" actions below, and selection stays in sync between pins and list. On phones the map pans by touch instead of behaving like a static image.

## 0.1.3 — 2026-12-01

Storage persistence for the device-local study tools and a proper iOS home-screen icon:

- **Storage safety (S16):** The app now requests persistent storage via the StorageManager API at startup, which protects the device-local schedule, grades, and preferences from storage-pressure eviction in Safari 17+, Chrome, and Firefox. Because iOS Safari additionally deletes the data of websites unused for seven days of browser use — a cap that `persist()` does not exempt browser tabs from — the schedule and grade tools show a calm inline notice pointing to Add to Home Screen (Home Screen web apps are exempt), and Settings → Data and about shows the current persistence state with a manual request action. The JSON backup export remains the offline escape hatch.
- **App icon:** Replaced the monogram with a white neoclassical campus building (triangular pediment, beam, three columns, rectangular base) on the app's green, and added a full-bleed 180×180 `apple-touch-icon.png` so iOS installs get the app icon instead of a screenshot tile; the manifest favicon uses the same design with rounded corners.
- **Polish from the S1 screenshot review:** Shortened the Roomfinder and Libraries search placeholders so they no longer clip at the input edge on phones, and gave the scrolling Segmented control wider horizontal padding so the active segment no longer sits flush against the container border (verified by image review across themes and languages).
- **Screen header cleanup:** Removed the gray explainer sentence from the top bar of every screen and kept only the title plus the live information that belongs there (Mensa prices and the updated timestamps on Mensa and Libraries). The Home quick search now spans the full content grid instead of a narrower column, and the Home, Roomfinder, Libraries, and Mensa search placeholders were tightened so they no longer clip at narrow widths in either language.

## 0.1.2 — 2026-12-01

Updatable JSON catalog, Roomfinder search overhaul, content parity with the old app, and device-local personal study tools:

- **Editable JSON catalog (ADR 0004):** Replaced the version-controlled TypeScript catalogs with seven Zod-validated JSON files in `packages/server/src/data/catalog/` (32 canteens, 17 libraries, 16 links, 14 benefits, 20 clubs, 5 semesters with 15 events, 76 roomfinder aliases) loaded by a catalog store that hot-reloads on `POST /api/sync/refresh` (keeping the previous data on error), fails server startup on an invalid file, and supports per-file deployment overrides via `CATALOG_DIR`; `npm run validate:catalog` validates offline. The TypeScript duplicates in `packages/shared/src/data/` were deleted; live-synced library opening hours and notes still win over the JSON values.
- **Roomfinder search and links:** Official links now use the `bw...` building code (the `bt...` id 404s on the official site) via `buildOfficialRoomfinderUrl`, and a rewritten compact search normalizer (v2, versioned through `PRAGMA user_version` so existing databases recompute their compact columns) with tiered ranking (exact name, spacing-insensitive name, compact code, prefixes, then token fallback). Measured on the full 21,853-room index, rooms typed exactly as listed are found 100% (was 87.7%) and typed without spaces 100% (was 21.2%); "M 118" now ranks the Hauptgebäude room first and no longer collides with "M 01.018", and matching buildings list above matching rooms. A new Playwright suite `tests/e2e/roomfinder.spec.ts` covers search variants, ranking, official link format, building and floor navigation, and the map toggle.
- **Content parity with the old app:** All 32 Studentenwerk canteens, fixed ZHS sports availability, booking URLs, and tags, an HM Kino parser, LMU news thumbnails, `GET /api/mensa/dishes/upcoming` (upcoming dish dates across cached menus), a clubs tab, an interactive OpenStreetMap campus map with graceful offline fallback, and a canteen search on the Mensa screen.
- **Device-local personal study tools:** Personal course and exam schedule with weekly recurrence and RFC 5545 .ics export, plus an ECTS/GPA grade tracker with JSON backup import and export. Everything stays on the device and is never sent to a server. Known .ics limitations: `TZID=Europe/Berlin` is written without a `VTIMEZONE` block, and weekly recurring events export the stored first date as `DTSTART` alongside `BYDAY` from the chosen weekday, so the stored first date should match the chosen weekday. Form validation requires a date and an end time after the start time; the store returns typed `{ ok: false }` results instead of throwing.

## 0.1.1 — 2026-11-30

Desktop-native redesign, a green theme that matches LMU's, and OpenAI-compatible LLM translation cache:

- **Desktop & mobile layout rebuild:** Edge-to-edge full-viewport `AppShell` (`17rem` left sidebar, flush `44px` headers, `ScrollFadeList` edge fades), split-pane master-detail workspaces for Mensa and Roomfinder, multi-column responsive grids for Home, Libraries, Semester dates, and Campus, and a 2-column Settings rail with `SettingsSection`/`SettingRow` cards and scope badges.
- **A green that matches LMU's (ADR 0002):** Added isolated `lmu-theme.css` (`data-app="lmu"`, `#00883a` light / `#52d687` dark, `#006b2d` light text contrast) on top of verbatim `amsy.css` with WCAG 2.1 AA verified across Light, Dark, and Pure black.
- **OpenAI-compatible LLM translation layer (ADR 0003):** Replaced LibreTranslate/DeepL scaffolding with a batched JSON-object OpenAI Chat Completions translator defaulting to GWDG SAIA (`https://chat-ai.academiccloud.de/v1`), backed by the persistent SHA-256 SQLite `translation_cache` across Mensa dishes, UB library notices, ZHS sports courses, and LMU Newsroom articles.
- **Stricter design audit:** Upgraded `scripts/design-audit.cjs` to enforce `ICON_SIZE.*` constants, `LAYER` z-indexes, retired shadow bans, `disabled:opacity-40`, no press scale, and `data-app="lmu"`.

## 0.1.0 — 2026-11-30

Initial release of Wandelgang as a single-container TypeScript monorepo PWA:

- Shared domain schemas, pure opening-hours/diet/semester/search logic, and static LMU catalogs.
- Express 5 + SQLite server with bundled LMU Roomfinder index and live deterministic fetchers for Studentenwerk Mensa, UB LMU Libraries, U-Kino, TU-Film, ZHS Sports, and LMU News.
- React 19 + Vite 8 + Tailwind CSS v4 + AMSY PWA with Light, Dark, and Pure black themes, full English and German translations (Lingui), offline service worker, and single tabbed Settings screen.
- Strict typed ESLint, Prettier, Vitest unit/property/integration/quality suites, Playwright E2E + axe WCAG 2.1 AA checks, and hardened single-container Docker deployment.
