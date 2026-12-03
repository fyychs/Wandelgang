/**
 * Validated runtime configuration read once from the environment at startup (S40).
 * Supports OpenAI-compatible LLM translation endpoints (defaulting to GWDG SAIA) via LLM_* variables and the operator's
 * imprint via IMPRINT_* variables (required in production).
 */
import path from 'node:path';
import { z } from 'zod';
import type { ImprintDetails } from './legal/imprintPage.ts';

const BooleanFlagSchema = z
  .string()
  .optional()
  .transform((value) => {
    if (value === undefined || value === '') return undefined;
    const lowered = value.toLowerCase();
    if (lowered === 'true' || lowered === '1') return true;
    if (lowered === 'false' || lowered === '0') return false;
    return value;
  })
  .pipe(z.boolean().optional());

const OptionalTrimmedString = z
  .string()
  .optional()
  .transform((val) => {
    const trimmed = val?.trim();
    return trimmed && trimmed.length > 0 ? trimmed : undefined;
  });

const RawEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(0).max(65535).default(3000),
  DATABASE_PATH: z.string().min(1).default('./data/wandelgang.db'),
  TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(0),
  REFRESH_INTERVAL_MINUTES: z.coerce.number().int().min(0).max(1440).default(360),
  FETCH_ON_STARTUP: BooleanFlagSchema,
  UPSTREAM_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(10000),
  WEB_DIST_DIR: OptionalTrimmedString,
  CATALOG_DIR: OptionalTrimmedString,
  SYNC_ADMIN_TOKEN: OptionalTrimmedString,
  LLM_API_BASE_URL: z.string().trim().url().default('https://chat-ai.academiccloud.de/v1'),
  LLM_API_KEY: OptionalTrimmedString,
  LLM_MODEL: z.string().trim().min(1).default('meta-llama-3.1-8b-instruct'),
  // Translation runs only in the background sync and streams its answer, so a chunk may take minutes (ADR 0003)
  LLM_TIMEOUT_MS: z.coerce.number().int().min(2000).max(1_800_000).default(600_000),
  LLM_BATCH_SIZE: z.coerce.number().int().min(1).max(100).default(35),
  // A kill switch for the room search (S40): LMU's Roomfinder data needs its owner's consent, and a new official
  // Roomfinder may break the deep links. false removes the API routes, the /rooms page and every entry point.
  ROOMFINDER_ENABLED: BooleanFlagSchema,
  PUBLIC_URL: OptionalTrimmedString.pipe(
    z
      .string()
      .url()
      .refine((raw) => {
        const parsed = new URL(raw);
        return (parsed.protocol === 'https:' || parsed.protocol === 'http:') && !parsed.username && !parsed.password;
      }, 'PUBLIC_URL must be an http(s) URL without credentials')
      .transform((raw) => new URL(raw).origin)
      .optional()
  ),
  IMPRINT_NAME: OptionalTrimmedString,
  IMPRINT_CARE_OF: OptionalTrimmedString,
  IMPRINT_STREET: OptionalTrimmedString,
  IMPRINT_CITY: OptionalTrimmedString,
  IMPRINT_EMAIL: OptionalTrimmedString.pipe(z.string().email().optional()),
});

type RawEnv = z.infer<typeof RawEnvSchema>;

const REQUIRED_IMPRINT_KEYS = ['IMPRINT_NAME', 'IMPRINT_STREET', 'IMPRINT_CITY', 'IMPRINT_EMAIL'] as const;

/**
 * Reads the operator's imprint (ADR 0007). A public installation in Germany must name its provider, so production refuses
 * to start without one; a partial imprint is a mistake in every environment.
 */
function parseImprint(parsed: RawEnv): ImprintDetails | null {
  const missing = REQUIRED_IMPRINT_KEYS.filter((key) => !parsed[key]);
  const anySet = missing.length < REQUIRED_IMPRINT_KEYS.length || Boolean(parsed.IMPRINT_CARE_OF);
  if (missing.length > 0 && (anySet || parsed.NODE_ENV === 'production')) {
    throw new Error(
      `Imprint incomplete, missing ${missing.join(', ')}. Production needs IMPRINT_NAME, IMPRINT_STREET, IMPRINT_CITY, IMPRINT_EMAIL.`
    );
  }
  if (!parsed.IMPRINT_NAME || !parsed.IMPRINT_STREET || !parsed.IMPRINT_CITY || !parsed.IMPRINT_EMAIL) return null;
  return {
    name: parsed.IMPRINT_NAME,
    careOf: parsed.IMPRINT_CARE_OF ?? null,
    street: parsed.IMPRINT_STREET,
    city: parsed.IMPRINT_CITY,
    email: parsed.IMPRINT_EMAIL,
  };
}

export interface ServerConfig {
  nodeEnv: 'development' | 'test' | 'production';
  host: string;
  port: number;
  databasePath: string;
  trustProxy: number;
  refreshIntervalMinutes: number;
  fetchOnStartup: boolean;
  upstreamTimeoutMs: number;
  webDistDir: string;
  catalogDir: string | null;
  syncAdminToken: string | null;
  llmApiBaseUrl: string;
  llmApiKey: string | null;
  llmModel: string;
  llmTimeoutMs: number;
  llmBatchSize: number;
  publicUrl: string | null;
  roomfinderEnabled: boolean;
  imprint: ImprintDetails | null;
}

/** Parses and validates environment variables into an immutable ServerConfig or throws on invalid input. */
export function loadServerConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const parsed = RawEnvSchema.parse(env);
  const defaultDistDir = path.resolve(process.cwd(), 'packages/web/dist');
  return {
    nodeEnv: parsed.NODE_ENV,
    host: parsed.HOST,
    port: parsed.PORT,
    databasePath: parsed.DATABASE_PATH,
    trustProxy: parsed.TRUST_PROXY,
    refreshIntervalMinutes: parsed.REFRESH_INTERVAL_MINUTES,
    fetchOnStartup: parsed.FETCH_ON_STARTUP ?? parsed.NODE_ENV !== 'test',
    upstreamTimeoutMs: parsed.UPSTREAM_TIMEOUT_MS,
    webDistDir: parsed.WEB_DIST_DIR ?? defaultDistDir,
    catalogDir: parsed.CATALOG_DIR ? path.resolve(parsed.CATALOG_DIR) : null,
    syncAdminToken: parsed.SYNC_ADMIN_TOKEN ?? null,
    llmApiBaseUrl: parsed.LLM_API_BASE_URL.replace(/\/+$/, ''),
    llmApiKey: parsed.LLM_API_KEY ?? null,
    llmModel: parsed.LLM_MODEL,
    llmTimeoutMs: parsed.LLM_TIMEOUT_MS,
    llmBatchSize: parsed.LLM_BATCH_SIZE,
    publicUrl: parsed.PUBLIC_URL ?? null,
    roomfinderEnabled: parsed.ROOMFINDER_ENABLED ?? true,
    imprint: parseImprint(parsed),
  };
}
