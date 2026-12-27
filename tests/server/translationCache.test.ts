import { describe, expect, it, vi } from 'vitest';
import { openDatabase } from '../../packages/server/src/db/database.ts';
import {
  getCachedTranslations,
  getHttpCacheEntry,
  getTranslationCacheStats,
  hashTranslatableText,
  saveHttpCacheEntry,
} from '../../packages/server/src/db/translationCacheRepo.ts';
import {
  createCachedTranslator,
  createOpenAiTranslationBackend,
  extractJsonObjectString,
  type TranslationBackend,
} from '../../packages/server/src/fetchers/translator.ts';
import type { HttpFetcher } from '../../packages/server/src/fetchers/httpClient.ts';
import { loadServerConfig } from '../../packages/server/src/config.ts';

describe('persistent SQLite translation cache with OpenAI-compatible LLM (GWDG SAIA)', () => {
  it('deduplicates recurring dish titles across days and never calls the LLM twice for the same text', async () => {
    const db = openDatabase(':memory:', { seedRoomfinderData: false });
    const translateBatch = vi.fn<TranslationBackend['translateBatch']>(async (texts) => {
      const map = new Map<string, string>();
      for (const text of texts) map.set(text, `EN:${text}`);
      return map;
    });
    const translator = createCachedTranslator(db, { name: 'llm:meta-llama-3.1-8b-instruct', translateBatch }, 'meta-llama-3.1-8b-instruct');
    expect(translator.configuredModel).toBe('meta-llama-3.1-8b-instruct');

    // First sync: duplicate dish across two canteens + one built-in glossary category
    const first = await translator.translateDeToEn(
      ['Käsespätzle mit Röstzwiebeln', '  Käsespätzle   mit Röstzwiebeln ', 'Tagesgericht 1'],
      '2026-11-30T10:00:00Z'
    );
    expect(first.get('Käsespätzle mit Röstzwiebeln')).toBe('EN:Käsespätzle mit Röstzwiebeln');
    expect(first.get('Tagesgericht 1')).toBe('Daily dish 1');
    expect(translateBatch).toHaveBeenCalledTimes(1);
    expect(translateBatch).toHaveBeenCalledWith(['Käsespätzle mit Röstzwiebeln'], 'de', 'en', expect.any(Function));

    // Second sync a week later: same dish + one brand-new dish
    const second = await translator.translateDeToEn(['Käsespätzle mit Röstzwiebeln', 'Kichererbsen-Curry'], '2026-12-07T10:00:00Z');
    expect(second.get('Käsespätzle mit Röstzwiebeln')).toBe('EN:Käsespätzle mit Röstzwiebeln');
    expect(second.get('Kichererbsen-Curry')).toBe('EN:Kichererbsen-Curry');
    expect(translateBatch).toHaveBeenCalledTimes(2);
    expect(translateBatch).toHaveBeenLastCalledWith(['Kichererbsen-Curry'], 'de', 'en', expect.any(Function));

    const stats = getTranslationCacheStats(db);
    expect(stats.entries).toBe(3);
    expect(stats.totalHits).toBeGreaterThanOrEqual(1);
    db.close();
  });

  it('streams GWDG SAIA /chat/completions in chunks, joins the deltas and handles fenced JSON', async () => {
    const sse = (...parts: string[]) =>
      [...parts.map((part) => `data: ${JSON.stringify({ choices: [{ delta: { content: part } }] })}`), 'data: [DONE]', ''].join('\n\n');
    const postText = vi
      .fn<HttpFetcher['postText']>()
      .mockResolvedValueOnce({ ok: true, data: sse('```json\n{"0": "Cheese spaetzle with crispy onions",', ' "1": "Lentil stew"}\n```') })
      // A server that ignores `stream` answers with one JSON object; that is read as well
      .mockResolvedValueOnce({ ok: true, data: JSON.stringify({ choices: [{ message: { content: '{"0": "Bouldering"}' } }] }) });

    const mockFetcher: HttpFetcher = { getText: vi.fn(), getTextConditional: vi.fn(), getJson: vi.fn(), postJson: vi.fn(), postText };

    const backend = createOpenAiTranslationBackend(mockFetcher, {
      baseUrl: 'https://chat-ai.academiccloud.de/v1/',
      apiKey: 'saia-secret-key',
      model: 'meta-llama-3.1-8b-instruct',
      batchSize: 2,
    });

    const chunks: number[] = [];
    const translated = await backend.translateBatch(['Käsespätzle mit Röstzwiebeln', 'Linseneintopf', 'Bouldern'], 'de', 'en', (chunk) =>
      chunks.push(chunk.size)
    );
    expect(translated.get('Käsespätzle mit Röstzwiebeln')).toBe('Cheese spaetzle with crispy onions');
    expect(translated.get('Linseneintopf')).toBe('Lentil stew');
    expect(translated.get('Bouldern')).toBe('Bouldering');
    expect(chunks).toEqual([2, 1]);
    expect(postText).toHaveBeenCalledTimes(2);
    expect(postText).toHaveBeenNthCalledWith(
      1,
      'https://chat-ai.academiccloud.de/v1/chat/completions',
      expect.objectContaining({
        model: 'meta-llama-3.1-8b-instruct',
        stream: true,
        response_format: { type: 'json_object' },
      }),
      { Authorization: 'Bearer saia-secret-key', Accept: 'text/event-stream' }
    );
  });

  it('keeps every finished chunk in the cache even when the run is cut off afterwards', async () => {
    const db = openDatabase(':memory:', { seedRoomfinderData: false });
    const translateBatch = vi.fn<TranslationBackend['translateBatch']>(async (_texts, _source, _target, onChunk) => {
      onChunk?.(new Map([['Linseneintopf', 'Lentil stew']]));
      throw new Error('container restarted');
    });
    const translator = createCachedTranslator(db, { name: 'llm:mistral-large', translateBatch }, 'mistral-large');

    await expect(translator.translateDeToEn(['Linseneintopf', 'Bouldern'], '2026-12-01T15:00:00Z')).rejects.toThrow('container restarted');

    expect(getTranslationCacheStats(db).entries).toBe(1);
    db.close();
  });

  it('degrades gracefully when the LLM returns malformed JSON or HTTP errors', async () => {
    const mockFetcher: HttpFetcher = {
      getText: vi.fn(),
      getTextConditional: vi.fn(),
      getJson: vi.fn(),
      postJson: vi.fn(),
      postText: vi
        .fn()
        .mockResolvedValueOnce({ ok: false, error: 'HTTP 503' })
        .mockResolvedValueOnce({
          ok: true,
          data: `data: ${JSON.stringify({ choices: [{ delta: { content: 'not valid json at all' } }] })}\n\n`,
        }),
    };

    const backend = createOpenAiTranslationBackend(mockFetcher, {
      baseUrl: 'https://chat-ai.academiccloud.de/v1',
      apiKey: 'saia-key',
      model: 'meta-llama-3.1-8b-instruct',
      batchSize: 1,
    });

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const translated = await backend.translateBatch(['Gericht A', 'Gericht B'], 'de', 'en');
    expect(translated.size).toBe(0);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toBe(
      'LLM translation (meta-llama-3.1-8b-instruct): 2 of 2 chunks failed, first: HTTP 503. Their texts retry on the next sync.'
    );
    expect(String(warn.mock.calls[0]?.[0])).not.toContain('Gericht');
    expect(String(warn.mock.calls[0]?.[0])).not.toContain('saia-key');
    warn.mockRestore();
    expect(extractJsonObjectString('Here is the JSON: {"0":"Soup"} done')).toBe('{"0":"Soup"}');
  });

  it('reads a model answer with an unclosed fence in linear time', () => {
    const started = performance.now();
    extractJsonObjectString(`\`\`\`${' '.repeat(4000)}x`);
    // The old pattern took about 11 s on this answer (1.4 s at half the length); a linear cut takes well under 1 ms. An
    // absolute bound this wide holds on a loaded machine, where a ratio of two short timings did not
    expect(performance.now() - started).toBeLessThan(200);
    expect(extractJsonObjectString('```JSON\n{"0":"Soup"}\n```')).toBe('{"0":"Soup"}');
    expect(extractJsonObjectString('```\n```')).toBe('```\n```');
  }, 30_000);

  it('stops a run at the first rate limit instead of sending chunks the endpoint will refuse', async () => {
    const postText = vi.fn().mockResolvedValue({ ok: false, error: 'HTTP 429 from https://chat-ai.academiccloud.de/v1/chat/completions' });
    const backend = createOpenAiTranslationBackend(
      { getText: vi.fn(), getTextConditional: vi.fn(), getJson: vi.fn(), postJson: vi.fn(), postText },
      { baseUrl: 'https://chat-ai.academiccloud.de/v1', apiKey: 'saia-key', model: 'mistral-large', batchSize: 2 }
    );
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const translated = await backend.translateBatch(['A', 'B', 'C', 'D', 'E'], 'de', 'en');

    expect(translated.size).toBe(0);
    expect(postText).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain('3 of 3 chunks failed, first: HTTP 429');
    warn.mockRestore();
  });

  it('produces identical hashes regardless of surrounding or repeated whitespace', () => {
    expect(hashTranslatableText('  Tofu  Curry ')).toBe(hashTranslatableText('Tofu Curry'));
  });

  it('stores and retrieves conditional HTTP cache entries', () => {
    const db = openDatabase(':memory:', { seedRoomfinderData: false });
    expect(getHttpCacheEntry(db, 'https://example.org/menu')).toBeNull();
    saveHttpCacheEntry(db, {
      url: 'https://example.org/menu',
      etag: '"abc"',
      lastModified: 'Mon, 30 Nov 2026 08:00:00 GMT',
      bodyHash: 'deadbeef',
      checkedAt: '2026-11-30T09:00:00Z',
      parserVersion: 2,
    });
    expect(getHttpCacheEntry(db, 'https://example.org/menu')).toMatchObject({ etag: '"abc"', bodyHash: 'deadbeef' });
    expect(getCachedTranslations(db, [], 'de', 'en', '2026-11-30T09:00:00Z').size).toBe(0);
    db.close();
  });
});

describe('loadServerConfig (S40)', () => {
  it('defaults LLM_API_BASE_URL to GWDG SAIA and rejects invalid configuration at startup', () => {
    const cfg = loadServerConfig({ NODE_ENV: 'test', PORT: '4000', FETCH_ON_STARTUP: 'false' });
    expect(cfg.port).toBe(4000);
    expect(cfg.fetchOnStartup).toBe(false);
    expect(cfg.llmApiBaseUrl).toBe('https://chat-ai.academiccloud.de/v1');
    expect(cfg.llmApiKey).toBeNull();
    expect(cfg.llmModel).toBe('meta-llama-3.1-8b-instruct');
    expect(cfg.refreshIntervalMinutes).toBe(360);
    expect(cfg.syncAdminToken).toBeNull();

    const withKey = loadServerConfig({
      NODE_ENV: 'test',
      LLM_API_BASE_URL: 'https://chat-ai.academiccloud.de/v1/',
      LLM_API_KEY: 'test-token',
      LLM_MODEL: 'qwen3-32b',
      SYNC_ADMIN_TOKEN: '  test-admin-token  ',
    });
    expect(withKey.llmApiBaseUrl).toBe('https://chat-ai.academiccloud.de/v1');
    expect(withKey.llmApiKey).toBe('test-token');
    expect(withKey.llmModel).toBe('qwen3-32b');
    expect(withKey.syncAdminToken).toBe('test-admin-token');

    expect(() => loadServerConfig({ PORT: 'not-a-number' })).toThrow();
    expect(() => loadServerConfig({ LLM_API_BASE_URL: 'not-a-url' })).toThrow();
  });
});
