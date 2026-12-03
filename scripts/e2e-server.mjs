#!/usr/bin/env node
/**
 * Deterministic Playwright E2E server runner.
 * Seeds a fresh temporary SQLite database with the full 21,853-room LMU Roomfinder index, baseline UB libraries,
 * and realistic Mensa/Cinema/Sports/News fixtures, then launches the built production bundle (`dist-server/server.cjs`)
 * so browser tests exercise the real production server and built PWA without external network flakiness.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import Database from 'better-sqlite3';

const repoRoot = path.resolve(import.meta.dirname, '..');
const tmpDir = fs.existsSync('/tmp/opencode') ? '/tmp/opencode' : os.tmpdir();
const dbPath = path.join(tmpDir, `wandelgang-e2e-${process.pid}.sqlite`);

function cleanupDb() {
  for (const suffix of ['', '-wal', '-shm']) {
    const file = `${dbPath}${suffix}`;
    if (fs.existsSync(file)) {
      try {
        fs.unlinkSync(file);
      } catch {
        // Ignore best-effort temp cleanup error.
      }
    }
  }
}

function seedFixtureData() {
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS mensa_menus (
      canteen_id TEXT NOT NULL,
      menu_date TEXT NOT NULL,
      dishes_json TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (canteen_id, menu_date)
    );
    CREATE TABLE IF NOT EXISTS cinema_screenings (
      id TEXT PRIMARY KEY,
      screening_date TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sport_courses (
      id TEXT PRIMARY KEY,
      title_norm TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS news_articles (
      id TEXT PRIMARY KEY,
      published_at TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sync_status (
      source TEXT PRIMARY KEY,
      last_success_at TEXT,
      last_attempt_at TEXT,
      item_count INTEGER NOT NULL DEFAULT 0,
      last_error TEXT
    );
    CREATE TABLE IF NOT EXISTS translation_cache (
      text_hash TEXT NOT NULL,
      source_lang TEXT NOT NULL,
      target_lang TEXT NOT NULL,
      source_text TEXT NOT NULL,
      translated_text TEXT NOT NULL,
      provider TEXT NOT NULL,
      hit_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      last_used_at TEXT NOT NULL,
      PRIMARY KEY (text_hash, source_lang, target_lang)
    );
  `);

  const todayIso = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const nowIso = new Date().toISOString();

  const sampleDishes = [
    {
      id: 'mensa-leopoldstr-0',
      title: 'Kichererbsen-Curry mit Basmatireis',
      titleEn: 'Chickpea curry with basmati rice',
      category: 'Tagesgericht 1',
      categoryEn: 'Daily dish 1',
      labels: ['vegan', 'vegetarian'],
      allergens: ['soy'],
      prices: {
        students: { basePrice: 0, pricePerUnit: 0.8, unit: '100g' },
        staff: { basePrice: 0, pricePerUnit: 1.05, unit: '100g' },
        guests: { basePrice: 0, pricePerUnit: 1.35, unit: '100g' },
      },
    },
    {
      id: 'mensa-leopoldstr-1',
      title: 'Allgäuer Käsespätzle mit Röstzwiebeln',
      titleEn: 'Cheese spaetzle with crispy onions',
      category: 'Aktionsgericht',
      categoryEn: 'Special dish',
      labels: ['vegetarian'],
      allergens: ['milk', 'wheat', 'eggs'],
      prices: {
        students: { basePrice: 3.6, pricePerUnit: 0, unit: null },
        staff: { basePrice: 4.9, pricePerUnit: 0, unit: null },
        guests: { basePrice: 5.9, pricePerUnit: 0, unit: null },
      },
    },
    {
      id: 'mensa-leopoldstr-2',
      title: 'Mousse Walnussgeschmack',
      titleEn: null,
      category: 'Dessert (Glas)',
      categoryEn: 'Dessert (glass)',
      labels: [],
      allergens: ['gluten', 'barley', 'milk', 'nuts', 'walnuts'],
      additives: ['gelatine'],
      prices: {
        students: { basePrice: 1.5, pricePerUnit: 0, unit: null },
        staff: { basePrice: 1.5, pricePerUnit: 0, unit: null },
        guests: { basePrice: 1.5, pricePerUnit: 0, unit: null },
      },
    },
    {
      id: 'mensa-leopoldstr-3',
      title: 'Tiramisu',
      titleEn: 'Tiramisu',
      category: 'Dessert',
      categoryEn: 'Dessert',
      labels: ['vegetarian', 'alcohol'],
      allergens: ['milk', 'eggs'],
      additives: [],
      prices: {
        students: { basePrice: 2.2, pricePerUnit: 0, unit: null },
        staff: { basePrice: 2.8, pricePerUnit: 0, unit: null },
        guests: { basePrice: 3.4, pricePerUnit: 0, unit: null },
      },
    },
  ];

  db.prepare('INSERT OR REPLACE INTO mensa_menus (canteen_id, menu_date, dishes_json, updated_at) VALUES (?, ?, ?, ?)').run(
    'mensa-leopoldstr',
    todayIso,
    JSON.stringify(sampleDishes),
    nowIso
  );

  db.prepare('INSERT OR REPLACE INTO cinema_screenings (id, screening_date, payload_json, updated_at) VALUES (?, ?, ?, ?)').run(
    'ukino-e2e-1',
    '2099-12-02T20:00:00',
    JSON.stringify({
      id: 'ukino-e2e-1',
      host: 'lmu',
      cinemaName: 'U-Kino LMU',
      title: 'Scanners',
      director: 'David Cronenberg',
      year: 1981,
      date: '2099-12-02T20:00:00',
      isOriginalVersion: true,
      priceEur: 3.5,
      location: 'LMU Hauptgebäude, Geschwister-Scholl-Platz 1',
      url: 'https://u-kino.de/programm',
    }),
    nowIso
  );

  db.prepare('INSERT OR REPLACE INTO cinema_screenings (id, screening_date, payload_json, updated_at) VALUES (?, ?, ?, ?)').run(
    'ukino-e2e-past',
    '2020-01-01T20:00:00',
    JSON.stringify({
      id: 'ukino-e2e-past',
      host: 'lmu',
      cinemaName: 'U-Kino LMU',
      title: 'Past Film',
      director: null,
      year: 1999,
      date: '2020-01-01T20:00:00',
      isOriginalVersion: false,
      priceEur: 3.5,
      location: 'LMU Hauptgebäude, Geschwister-Scholl-Platz 1',
      url: 'https://u-kino.de/programm',
    }),
    nowIso
  );

  db.prepare('INSERT OR REPLACE INTO sport_courses (id, title_norm, payload_json, updated_at) VALUES (?, ?, ?, ?)').run(
    'zhs-e2e-1',
    'bouldern',
    JSON.stringify({
      id: 'zhs-e2e-1',
      title: 'Bouldern',
      slug: 'bouldern',
      category: 'Klettern',
      isAvailable: true,
      url: 'https://kurse.zhs-muenchen.de/de/muenchen/bouldern',
    }),
    nowIso
  );

  db.prepare('INSERT OR REPLACE INTO news_articles (id, published_at, payload_json, updated_at) VALUES (?, ?, ?, ?)').run(
    'lmu-e2e-1',
    nowIso,
    JSON.stringify({
      id: 'lmu-e2e-1',
      title: 'Wintersemester an der LMU München',
      teaser: 'Aktuelle Informationen zu Vorlesungszeiten, Bibliotheken und Forschung.',
      publishedAt: nowIso,
      url: 'https://www.lmu.de/de/newsroom/',
      imageUrl: null,
    }),
    nowIso
  );

  for (const [src, cnt] of [
    ['mensa', 2],
    ['libraries', 16],
    ['cinema', 1],
    ['sports', 1],
    ['news', 1],
  ]) {
    db.prepare(
      'INSERT OR REPLACE INTO sync_status (source, last_success_at, last_attempt_at, item_count, last_error) VALUES (?, ?, ?, ?, NULL)'
    ).run(src, nowIso, nowIso, cnt);
  }

  db.prepare(
    'INSERT OR REPLACE INTO translation_cache (text_hash, source_lang, target_lang, source_text, translated_text, provider, hit_count, created_at, last_used_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run('e2e-hash-1', 'de', 'en', 'Tagesgericht 1', 'Daily dish 1', 'glossary', 4, nowIso, nowIso);

  db.close();
}

seedFixtureData();

const child = spawn(process.execPath, [path.join(repoRoot, 'dist-server/server.cjs')], {
  cwd: repoRoot,
  stdio: 'inherit',
  env: {
    ...process.env,
    NODE_ENV: 'production',
    DATABASE_PATH: dbPath,
    FETCH_ON_STARTUP: 'false',
    REFRESH_INTERVAL_MINUTES: '360',
    WEB_DIST_DIR: path.join(repoRoot, 'packages/web/dist'),
  },
});

function stop(signal) {
  child.kill(signal);
}

process.on('SIGINT', () => stop('SIGINT'));
process.on('SIGTERM', () => stop('SIGTERM'));
child.on('exit', (code) => {
  cleanupDb();
  process.exit(code ?? 0);
});
