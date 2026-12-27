/**
 * Deduplicating, SQLite-cached LLM translation service for German campus content (Mensa dishes,
 * categories, library notices, ZHS sports courses, and LMU newsroom summaries; ADR 0003).
 *
 * Resolution order:
 * 1. Persistent SQLite `translation_cache` by SHA-256 of normalized text (zero LLM calls on repeat items).
 * 2. Built-in zero-cost Studentenwerk dish-category glossary (cached into SQLite).
 * 3. Chunked batch calls to any configured OpenAI-compatible Chat Completions API (default: GWDG SAIA),
 *    validated with Zod at the edge (S39) and persisted permanently in SQLite.
 */
import type Database from 'better-sqlite3';
import { z } from 'zod';
import type { ServerConfig } from '../config.ts';
import { getCachedTranslations, normalizeTranslatableText, storeCachedTranslations } from '../db/translationCacheRepo.ts';
import { readChatCompletionContent } from './chatCompletion.ts';
import type { HttpFetcher } from './httpClient.ts';

export interface TranslationBackend {
  readonly name: string;
  /**
   * Translates texts in chunks; onChunk receives each chunk's translations as soon as they arrive, so a long run
   * keeps what it finished even if it is cut off later (a restart, a rate limit).
   */
  translateBatch(
    texts: readonly string[],
    sourceLang: string,
    targetLang: string,
    onChunk?: (translated: ReadonlyMap<string, string>) => void
  ): Promise<Map<string, string>>;
}

export interface OpenAiTranslatorOptions {
  baseUrl: string;
  apiKey: string;
  model: string;
  batchSize?: number;
}

/** Curated zero-cost translations for recurring Studentenwerk dish categories and standard labels. */
const BUILTIN_DE_EN_GLOSSARY: Readonly<Record<string, string>> = {
  'Tagesgericht 1': 'Daily dish 1',
  'Tagesgericht 2': 'Daily dish 2',
  'Tagesgericht 3': 'Daily dish 3',
  'Tagesgericht 4': 'Daily dish 4',
  Aktionsgericht: 'Special dish',
  'Aktionsgericht 1': 'Special dish 1',
  'Aktionsgericht 2': 'Special dish 2',
  'Aktionsgericht 3': 'Special dish 3',
  'Bio-/Aktionsgericht': 'Organic / special dish',
  'Bio-/Aktionsgericht 1': 'Organic / special dish 1',
  'Bio-/Aktionsgericht 2': 'Organic / special dish 2',
  'Bio-/Aktionsgericht 3': 'Organic / special dish 3',
  Beilagen: 'Side dishes',
  Beilage: 'Side dish',
  Stärkebeilagen: 'Starch sides',
  Gemüsebeilage: 'Vegetable side',
  Studitopf: 'Student stew',
  Suppe: 'Soup',
  Tagessuppe: 'Soup of the day',
  Salatbuffet: 'Salad bar',
  'Dessert (Glas)': 'Dessert (cup)',
  Dessert: 'Dessert',
  Obst: 'Fruit',
  Pizza: 'Pizza',
  Pasta: 'Pasta',
  'Wok / Pfanne': 'Wok / pan',
  'Grill / Pfanne': 'Grill / pan',
  Grill: 'Grill',
};

/** Looked up through a Map: the text comes from a feed, and "constructor" or "__proto__" must not read a prototype. */
const GLOSSARY: ReadonlyMap<string, string> = new Map(Object.entries(BUILTIN_DE_EN_GLOSSARY));

const TranslationJsonMapSchema = z.record(z.string(), z.string());

/** English instruction prompt (S19) requesting strict JSON-map translation for German campus texts. */
const SYSTEM_PROMPT = [
  'You translate short German campus texts from LMU Munich (Studentenwerk canteen dishes, library notices, university sports, and campus news) into concise, natural American English.',
  'Always answer in American English.',
  'Input is a JSON object mapping string index keys ("0", "1", ...) to German texts.',
  'Return ONLY a valid JSON object with the exact same keys mapped to their English translations.',
  'Keep recognizable German dishes or proper names accurate (for example Spaetzle, Kaiserschmarrn, LMU, ZHS, UB) and do not add explanations, markdown, or extra keys.',
].join(' ');

/** Extracts a JSON object string even if a model wraps output in markdown code fences. */
export function extractJsonObjectString(rawContent: string): string {
  const trimmed = rawContent.trim();
  // Cut with string operations: one pattern for both fences took cubic time on an unclosed fence followed by spaces
  if (trimmed.length >= 6 && trimmed.startsWith('```') && trimmed.endsWith('```')) {
    const fenced = trimmed.slice(3, -3).replace(/^json/i, '').trim();
    if (fenced) return fenced;
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

/** Adds the chunk's translations to results and returns how many it added; malformed JSON adds none. */
function parseOpenAiBatchContent(rawContent: string, chunk: readonly string[], results: Map<string, string>): number {
  let added = 0;
  try {
    const jsonText = extractJsonObjectString(rawContent);
    const parsedMap = TranslationJsonMapSchema.safeParse(JSON.parse(jsonText));
    if (!parsedMap.success) return 0;
    for (let i = 0; i < chunk.length; i += 1) {
      const src = chunk[i];
      const translated = parsedMap.data[String(i)]?.trim();
      if (src && translated && translated.length > 0) {
        results.set(src, translated);
        added += 1;
      }
    }
  } catch {
    // Malformed JSON counts as a failed chunk in translateBatch's summary; its texts retry on the next sync.
  }
  return added;
}

/**
 * The LLM backend the configuration asks for, or null: none when MACHINE_TRANSLATION=off, whether or not a key is set
 * (S54), and none without LLM_API_KEY. Null means the server sends no text to a model.
 */
export function createConfiguredTranslationBackend(
  config: Pick<ServerConfig, 'machineTranslation' | 'llmApiKey' | 'llmApiBaseUrl' | 'llmModel' | 'llmBatchSize'>,
  fetcher: HttpFetcher
): TranslationBackend | null {
  if (!config.machineTranslation || !config.llmApiKey) return null;
  return createOpenAiTranslationBackend(fetcher, {
    baseUrl: config.llmApiBaseUrl,
    apiKey: config.llmApiKey,
    model: config.llmModel,
    batchSize: config.llmBatchSize,
  });
}

/**
 * Creates a batched OpenAI-compatible Chat Completions translation backend (works with GWDG SAIA
 * `https://chat-ai.academiccloud.de/v1`, OpenAI, Ollama, vLLM, and LiteLLM).
 */
export function createOpenAiTranslationBackend(fetcher: HttpFetcher, options: OpenAiTranslatorOptions): TranslationBackend {
  const endpoint = `${options.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const batchSize = Math.max(1, options.batchSize ?? 35);

  return {
    name: `llm:${options.model}`,
    async translateBatch(texts, _sourceLang, _targetLang, onChunk) {
      const results = new Map<string, string>();
      if (texts.length === 0) return results;
      const totalChunks = Math.ceil(texts.length / batchSize);
      let failedChunks = 0;
      let firstFailure: string | null = null;

      for (let offset = 0; offset < texts.length; offset += batchSize) {
        const chunk = texts.slice(offset, offset + batchSize);
        const inputMap: Record<string, string> = {};
        chunk.forEach((item, index) => {
          inputMap[String(index)] = item;
        });

        // Streamed (ADR 0003): the answer starts at once, so only LLM_TIMEOUT_MS limits how long a chunk may take
        const response = await fetcher.postText(
          endpoint,
          {
            model: options.model,
            temperature: 0.1,
            stream: true,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: SYSTEM_PROMPT },
              { role: 'user', content: JSON.stringify(inputMap) },
            ],
          },
          { Authorization: `Bearer ${options.apiKey}`, Accept: 'text/event-stream' }
        );
        if (!response.ok) {
          // A rate limit (HTTP 429) answers every further chunk the same way: stop this run and leave the rest to
          // the next sync instead of sending requests the endpoint will refuse (a used-up daily quota, 2026-12-01).
          if (response.error.startsWith('HTTP 429')) {
            failedChunks += totalChunks - offset / batchSize;
            firstFailure ??= response.error;
            break;
          }
          failedChunks += 1;
          firstFailure ??= response.error;
          continue;
        }

        const content = readChatCompletionContent(response.data);
        const chunkResults = new Map<string, string>();
        if (!content || parseOpenAiBatchContent(content, chunk, chunkResults) === 0) {
          failedChunks += 1;
          firstFailure ??= 'the answer held no readable translations';
          continue;
        }
        for (const [src, dst] of chunkResults) results.set(src, dst);
        onChunk?.(chunkResults);
      }
      // A failed chunk is expected (timeouts, rate limits) and retries on the next sync; the summary makes it visible
      // in the server log without the texts or the key.
      if (failedChunks > 0) {
        console.warn(
          `LLM translation (${options.model}): ${failedChunks} of ${totalChunks} chunks failed, first: ${firstFailure ?? 'unknown'}. ` +
            'Their texts retry on the next sync.'
        );
      }
      return results;
    },
  };
}

export interface TextTranslator {
  readonly configuredModel: string | null;
  /** The English already at hand (cache and glossary), without a request, so that storing a page need not wait. */
  lookupCached(texts: readonly string[], nowIso?: string): Map<string, string>;
  translateDeToEn(texts: readonly string[], nowIso?: string): Promise<Map<string, string>>;
}

/**
 * Creates a deduplicating, SQLite-cached German-to-English translator.
 * Resolves in order: (1) SQLite translation_cache, (2) built-in Studentenwerk glossary (cached into SQLite),
 * (3) OpenAI-compatible LLM backend (only for remaining unique misses, then persisted in SQLite).
 */
export function createCachedTranslator(
  db: Database.Database,
  backend: TranslationBackend | null = null,
  configuredModel: string | null = null
): TextTranslator {
  /** Steps 1 and 2 of the resolution order: what SQLite and the glossary know, and the texts neither of them has. */
  function resolveLocally(rawTexts: readonly string[], nowIso: string) {
    const unique = [...new Set(rawTexts.map(normalizeTranslatableText).filter((item) => item.length > 0))];
    const resolved = getCachedTranslations(db, unique, 'de', 'en', nowIso);
    const glossaryHits = new Map<string, string>();
    const misses: string[] = [];

    for (const text of unique) {
      if (resolved.has(text)) continue;
      const glossaryEntry = GLOSSARY.get(text);
      if (glossaryEntry) {
        glossaryHits.set(text, glossaryEntry);
        resolved.set(text, glossaryEntry);
      } else {
        misses.push(text);
      }
    }

    if (glossaryHits.size > 0) {
      storeCachedTranslations(db, glossaryHits, 'de', 'en', 'glossary', nowIso);
    }
    return { resolved, misses };
  }

  return {
    configuredModel,
    lookupCached(rawTexts, nowIso = new Date().toISOString()) {
      return resolveLocally(rawTexts, nowIso).resolved;
    },
    async translateDeToEn(rawTexts, nowIso = new Date().toISOString()) {
      const { resolved, misses } = resolveLocally(rawTexts, nowIso);

      if (backend && misses.length > 0) {
        // Each finished chunk is stored at once; the store below (an upsert) covers backends that report no chunks
        const translated = await backend.translateBatch(misses, 'de', 'en', (chunk) => {
          storeCachedTranslations(db, chunk, 'de', 'en', backend.name, nowIso);
        });
        console.log(`Translated ${translated.size} of ${misses.length} new texts with ${backend.name}.`);
        if (translated.size > 0) {
          storeCachedTranslations(db, translated, 'de', 'en', backend.name, nowIso);
          for (const [src, dst] of translated) {
            resolved.set(normalizeTranslatableText(src), dst);
          }
        }
      }

      return resolved;
    },
  };
}
