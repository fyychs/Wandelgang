# ADR 0003: Direct Deterministic Fetchers, SQLite Cache, and Cached OpenAI-Compatible LLM Translation

- **Status:** Accepted (2026-11-30; updated with OpenAI-compatible GWDG SAIA translation backend)

## Context

The earlier campus app's backend required Directus CMS, PostgreSQL, and repeated OpenAI API calls to scrape library HTML pages and translate recurring campus data. Running Directus + PostgreSQL exceeds a 2–5 EUR/month VPS budget, while scraping structured HTML with LLMs is slow and fragile. At the same time, English-speaking LMU students benefit from natural translations of German Studentenwerk Mensa dishes, library notices, ZHS sports courses, and LMU newsroom summaries — provided recurring texts are translated at most once and cached persistently.

## Decision

1. **Deterministic HTML/JSON scraping** built into `packages/server` (zero LLM usage for parsing):
   - **Mensa menus**: direct HTML parsing of Studentenwerk München Oberbayern (`speiseplan_{urlId}_-de.html`) with exact Studentenwerk price calculation and allergen/diet label mapping.
   - **Roomfinder**: full LMU street/building/floor/room dataset bundled as compact JSON seeds and indexed into SQLite at startup, linking rooms directly to `https://www.lmu.de/raumfinder/`.
   - **Libraries**: deterministic HTML table parsing of `https://www.ub.lmu.de/de/standorte/regulaere-oeffnungszeiten.html` merged with curated library metadata and Anny seat-booking links.
   - **Campus Cinema, ZHS Sports, LMU News**: direct parsers for `u-kino.de/programm`, `tu-film.de`, ZHS Munich Meilisearch API, and LMU's public HAL+JSON newsroom API.
   - **Timeline, Links, Benefits, Faculties**: version-controlled TypeScript catalogs in `packages/shared/src/data/`.
2. **Conditional HTTP + persistent SQLite caching**:
   - Upstream HTML pages use `If-None-Match` / `If-Modified-Since` and SHA-256 body hashes (`http_cache`) to skip redundant parses.
   - All live feeds are stored in SQLite (`wandelgang.db`) and served stale-while-revalidating if an upstream is unreachable.
3. **LLM-based DE→EN translation via OpenAI-compatible API (GWDG SAIA default) with content-addressed SQLite cache**:
   - Configured once via environment variables (`LLM_API_BASE_URL` defaulting to `https://chat-ai.academiccloud.de/v1` for GWDG SAIA, `LLM_API_KEY`, `LLM_MODEL` defaulting to `meta-llama-3.1-8b-instruct`, `LLM_TIMEOUT_MS`, `LLM_BATCH_SIZE`).
   - Answers are requested as a stream (`stream: true`, since 0.1.13): translation runs only in the background sync, so a chunk may take minutes with a large model. Streaming starts the response at once, which keeps Node's fetch from giving up after 300 s without headers; `LLM_TIMEOUT_MS` (default 10 minutes, at most 30) alone bounds a chunk. Each finished chunk is stored in the cache at once, so a cut-off run keeps what it finished.
   - Every translatable string is normalized and hashed (`SHA-256`) against SQLite `translation_cache`. Built-in Studentenwerk dish categories resolve at zero cost from a local glossary; **only genuinely unseen strings** are sent in JSON batches to `/chat/completions`, validated with Zod at the edge (S39), and stored permanently in SQLite so repeating dishes across days, weeks, and canteens never trigger another LLM call.
   - When `LLM_API_KEY` is omitted or the API is temporarily unavailable, all feeds still load seamlessly in German without failing sync.
   - Amended 2026-12-19 (S54): the operator switches the feature off with `MACHINE_TRANSLATION=off`, read once with the rest of the configuration (S40), not in the app's Settings, because the server translates public texts for every visitor and nothing a person enters reaches the model. Off, the server builds no LLM backend, so it sends nothing to a model even with a key set, and every API answer passes `db/machineTranslationFilter.ts`, which drops each English text whose German source has a model's row in `translation_cache`. Stored feeds may still hold the model's English from before, and an unchanged upstream page is not parsed again, so the filter works on the answer, not on the stored feed. The glossary's terms and the catalog's English notes stay; the cache stays too, so switching back on costs no quota.
   - Amended 2026-12-23: menus and library hours no longer wait for their translation. A chunk takes about 55 to 120 s, so a changed page reached readers minutes late, and a hanging request held it back. The run stores the German with the English the cache and the glossary already hold, records its success, and asks for the rest outside the run (`fetchers/feedTranslations.ts`). The answer is added to the rows as they are stored by then, only where English is missing and the German is the text that was sent, so an older answer never brings back older data. One pass runs per feed at a time, so no text is on its way twice. The rows that lack English are what is left to do: a failed request or a restart is made up by the next run, also when its page has not changed, and neither turns a run into a failure; the server log names them. Sports and news still translate within their runs.

## Consequences

- Single-container VPS footprint (60–120 MB RAM) with zero CMS or external database.
- Natural, domain-aware English translations for Mensa dishes, library notices, ZHS sports, and LMU newsroom articles using academic GWDG SAIA or any OpenAI-compatible provider (OpenAI, Ollama, vLLM, LiteLLM).
- Near-zero recurring token usage after initial warm-up because Studentenwerk menus rotate from a recurring pool of dishes cached permanently in SQLite.
