/**
 * Production and development entry point for the Wandelgang server.
 * Validates environment configuration once (S40), loads editable JSON catalogs (ADR 0004),
 * opens SQLite, wires the optional OpenAI-compatible LLM translator, starts periodic sync,
 * and handles graceful shutdown.
 */
import { createApp } from './app.ts';
import { createCatalogStore, type CatalogStore } from './catalog/catalogLoader.ts';
import { loadServerConfig, type ServerConfig } from './config.ts';
import { openDatabase } from './db/database.ts';
import { createHttpFetcher } from './fetchers/httpClient.ts';
import { createSyncService } from './fetchers/syncService.ts';
import { createCachedTranslator, createConfiguredTranslationBackend } from './fetchers/translator.ts';
import { boundConnections } from './slowClients.ts';
import { readAppVersion } from './version.ts';

function loadConfigOrExit(): ServerConfig {
  try {
    return loadServerConfig();
  } catch (err) {
    console.error(`Configuration error, refusing to start: ${err instanceof Error ? err.message : String(err)}`);
    console.error('Fix the environment (see .env.example and docs/HOSTING.md), then start again.');
    process.exit(1);
  }
}

const config = loadConfigOrExit();

function loadCatalogOrExit(): CatalogStore {
  try {
    return createCatalogStore({ overrideDir: config.catalogDir });
  } catch (err) {
    console.error(`Catalog error, refusing to start: ${err instanceof Error ? err.message : String(err)}`);
    console.error('Fix the file or run "npm run validate:catalog" against CATALOG_DIR, then start again.');
    process.exit(1);
  }
}

const catalogStore = loadCatalogOrExit();
const initialCatalog = catalogStore.get();

const db = openDatabase(config.databasePath, {
  baselineLibraries: initialCatalog.libraries,
  roomfinderAliases: initialCatalog.roomfinderAliases,
});
const fetcher = createHttpFetcher(config.upstreamTimeoutMs);

const llmBackend = createConfiguredTranslationBackend(config, createHttpFetcher(config.llmTimeoutMs));

const translator = createCachedTranslator(db, llmBackend, llmBackend ? config.llmModel : null);
const syncService = createSyncService({
  db,
  fetcher,
  translator,
  catalogStore,
  refreshIntervalMinutes: config.refreshIntervalMinutes,
  fetchOnStartup: config.fetchOnStartup,
});

const app = createApp({ db, config, syncService, catalogStore });
const server = app.listen(config.port, config.host, () => {
  const translationInfo = !config.machineTranslation
    ? 'machine translation off (MACHINE_TRANSLATION=off)'
    : config.llmApiKey
      ? `LLM translation active (${config.llmModel})`
      : 'LLM translation off (LLM_API_KEY not set)';
  const catalogStatus = catalogStore.getStatus();
  const catalogInfo = catalogStatus.overrideActive
    ? `catalog overrides: ${catalogStatus.overriddenFiles.join(', ')}`
    : `${catalogStatus.counts.canteens} canteens, ${catalogStatus.counts.clubs} clubs`;
  console.log(`Wandelgang v${readAppVersion()} listening on http://${config.host}:${config.port} — ${translationInfo} — ${catalogInfo}`);
  syncService.start();
});
boundConnections(server);

function shutdown(signal: string): void {
  console.log(`Received ${signal}, closing server.`);
  syncService.stop();
  server.close(() => {
    db.close();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
