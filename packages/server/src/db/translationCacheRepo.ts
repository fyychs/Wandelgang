/**
 * Persistent content-addressed SQLite cache for translated upstream text (for example Mensa dish titles
 * and categories) and conditional HTTP response metadata (ETag, Last-Modified, body SHA-256).
 *
 * Hashing normalized text ensures recurring dishes appearing across days, weeks, or multiple canteens
 * hit SQLite instead of invoking a translation provider again.
 */
import crypto from 'node:crypto';
import type Database from 'better-sqlite3';
import type { TranslationCacheStats } from '@wandelgang/shared';

export interface HttpCacheEntry {
  url: string;
  etag: string | null;
  lastModified: string | null;
  bodyHash: string;
  checkedAt: string;
  parserVersion: number;
}

/** Normalizes source text before hashing so trivial whitespace differences share one cache entry. */
export function normalizeTranslatableText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** Computes a deterministic SHA-256 hex digest of normalized translatable text. */
export function hashTranslatableText(text: string): string {
  return crypto.createHash('sha256').update(normalizeTranslatableText(text), 'utf8').digest('hex');
}

/** Computes a SHA-256 hex digest of a raw HTTP response body for change detection. */
export function hashResponseBody(body: string): string {
  return crypto.createHash('sha256').update(body, 'utf8').digest('hex');
}

/** Looks up multiple texts in one transaction, incrementing hit_count on every cache hit. */
export function getCachedTranslations(
  db: Database.Database,
  texts: readonly string[],
  sourceLang: string,
  targetLang: string,
  nowIso: string
): Map<string, string> {
  const result = new Map<string, string>();
  const unique = [...new Set(texts.map(normalizeTranslatableText).filter((t) => t.length > 0))];
  if (unique.length === 0) return result;

  const select = db.prepare('SELECT translated_text FROM translation_cache WHERE text_hash = ? AND source_lang = ? AND target_lang = ?');
  const touch = db.prepare(
    'UPDATE translation_cache SET hit_count = hit_count + 1, last_used_at = ? WHERE text_hash = ? AND source_lang = ? AND target_lang = ?'
  );

  const tx = db.transaction(() => {
    for (const normalized of unique) {
      const hash = hashTranslatableText(normalized);
      const row = select.get(hash, sourceLang, targetLang) as { translated_text: string } | undefined;
      if (row) {
        result.set(normalized, row.translated_text);
        touch.run(nowIso, hash, sourceLang, targetLang);
      }
    }
  });
  tx();
  return result;
}

/** Stores newly translated texts persistently in SQLite inside one atomic transaction. */
export function storeCachedTranslations(
  db: Database.Database,
  entries: ReadonlyMap<string, string>,
  sourceLang: string,
  targetLang: string,
  provider: string,
  nowIso: string
): void {
  if (entries.size === 0) return;
  const upsert = db.prepare(
    `INSERT INTO translation_cache (text_hash, source_lang, target_lang, source_text, translated_text, provider, hit_count, created_at, last_used_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)
     ON CONFLICT(text_hash, source_lang, target_lang) DO UPDATE SET
       translated_text = excluded.translated_text,
       provider = excluded.provider,
       last_used_at = excluded.last_used_at`
  );

  const tx = db.transaction(() => {
    for (const [sourceText, translatedText] of entries) {
      const normalized = normalizeTranslatableText(sourceText);
      const cleanedTarget = normalizeTranslatableText(translatedText);
      if (!normalized || !cleanedTarget) continue;
      upsert.run(hashTranslatableText(normalized), sourceLang, targetLang, normalized, cleanedTarget, provider, nowIso, nowIso);
    }
  });
  tx();
}

/** Returns total cached entries, cumulative cache hits, and configured LLM model for telemetry. */
export function getTranslationCacheStats(db: Database.Database, configuredModel: string | null = null): TranslationCacheStats {
  const row = db.prepare('SELECT COUNT(*) AS entries, COALESCE(SUM(hit_count), 0) AS total_hits FROM translation_cache').get() as {
    entries: number;
    total_hits: number;
  };
  return { entries: row.entries, totalHits: row.total_hits, configuredModel };
}

/** Reads conditional HTTP cache metadata for one upstream URL. */
export function getHttpCacheEntry(db: Database.Database, url: string): HttpCacheEntry | null {
  const row = db
    .prepare('SELECT url, etag, last_modified, body_hash, checked_at, parser_version FROM http_cache WHERE url = ?')
    .get(url) as
    | {
        url: string;
        etag: string | null;
        last_modified: string | null;
        body_hash: string;
        checked_at: string;
        parser_version: number;
      }
    | undefined;
  if (!row) return null;
  return {
    url: row.url,
    etag: row.etag,
    lastModified: row.last_modified,
    bodyHash: row.body_hash,
    checkedAt: row.checked_at,
    parserVersion: row.parser_version,
  };
}

/** Upserts conditional HTTP cache metadata after a successful fetch. */
export function saveHttpCacheEntry(db: Database.Database, entry: HttpCacheEntry): void {
  db.prepare(
    `INSERT INTO http_cache (url, etag, last_modified, body_hash, checked_at, parser_version)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(url) DO UPDATE SET
       etag = excluded.etag,
       last_modified = excluded.last_modified,
       body_hash = excluded.body_hash,
       checked_at = excluded.checked_at,
       parser_version = excluded.parser_version`
  ).run(entry.url, entry.etag, entry.lastModified, entry.bodyHash, entry.checkedAt, entry.parserVersion);
}
