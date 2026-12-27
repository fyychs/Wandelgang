/**
 * Validated runtime configuration read once from the environment at startup (S40).
 * Supports OpenAI-compatible LLM translation endpoints (defaulting to GWDG SAIA) via LLM_* variables, switched off as a
 * whole with MACHINE_TRANSLATION=off (S54), the operator's imprint via IMPRINT_* variables (required in production),
 * and the operator's note on hosting for the privacy policy via PRIVACY_HOSTING_*.
 */
import path from 'node:path';
import { z } from 'zod';
import type { ContactForm } from './legal/contactForm.ts';
import { HOSTING_NOTE_MAX_LENGTH, type HostingNote } from './legal/hostingNote.ts';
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

/** An optional absolute https address without credentials, for links the server puts on its pages. */
const OptionalHttpsUrl = OptionalTrimmedString.pipe(
  z
    .string()
    .url()
    .refine((raw) => {
      const parsed = new URL(raw);
      return parsed.protocol === 'https:' && !parsed.username && !parsed.password;
    }, 'must be an https URL without credentials')
    .optional()
);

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
  // The AI switch (S54): off sends no text to a model and drops the model's English from every answer
  // (db/machineTranslationFilter.ts), whether or not LLM_API_KEY is set. Default on, as before.
  MACHINE_TRANSLATION: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.enum(['on', 'off']))
    .default('on'),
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
  // The operator's contact form beside the email and the privacy section that covers it, per page language (S52)
  IMPRINT_CONTACT_URL_EN: OptionalHttpsUrl,
  IMPRINT_CONTACT_URL_DE: OptionalHttpsUrl,
  IMPRINT_CONTACT_PRIVACY_URL_EN: OptionalHttpsUrl,
  IMPRINT_CONTACT_PRIVACY_URL_DE: OptionalHttpsUrl,
  // Where this installation runs and which logs are kept in front of it, in the operator's words (legal/hostingNote.ts)
  PRIVACY_HOSTING_EN: OptionalTrimmedString.pipe(z.string().max(HOSTING_NOTE_MAX_LENGTH).optional()),
  PRIVACY_HOSTING_DE: OptionalTrimmedString.pipe(z.string().max(HOSTING_NOTE_MAX_LENGTH).optional()),
});

type RawEnv = z.infer<typeof RawEnvSchema>;

const REQUIRED_IMPRINT_KEYS = ['IMPRINT_NAME', 'IMPRINT_STREET', 'IMPRINT_CITY', 'IMPRINT_EMAIL'] as const;

/**
 * Reads the optional contact form (ADR 0007). A form needs the privacy section that covers it (S52), so one without the
 * other refuses to start; a page language without its own address uses the other language's.
 */
function parseContactForm(parsed: RawEnv): ContactForm | null {
  const formEn = parsed.IMPRINT_CONTACT_URL_EN ?? parsed.IMPRINT_CONTACT_URL_DE;
  const formDe = parsed.IMPRINT_CONTACT_URL_DE ?? parsed.IMPRINT_CONTACT_URL_EN;
  const privacyEn = parsed.IMPRINT_CONTACT_PRIVACY_URL_EN ?? parsed.IMPRINT_CONTACT_PRIVACY_URL_DE;
  const privacyDe = parsed.IMPRINT_CONTACT_PRIVACY_URL_DE ?? parsed.IMPRINT_CONTACT_PRIVACY_URL_EN;
  if (!formEn && !privacyEn) return null;
  if (!formEn || !formDe || !privacyEn || !privacyDe) {
    throw new Error(
      'A contact form needs its address (IMPRINT_CONTACT_URL_EN or _DE) and the privacy section that covers it ' +
        '(IMPRINT_CONTACT_PRIVACY_URL_EN or _DE).'
    );
  }
  return { url: { en: formEn, de: formDe }, privacyUrl: { en: privacyEn, de: privacyDe } };
}

/**
 * Reads the operator's note on hosting. The policy has two languages and a reader of either must learn the same, so a
 * note in only one of them refuses to start.
 */
function parsePrivacyHosting(parsed: RawEnv): HostingNote | null {
  const en = parsed.PRIVACY_HOSTING_EN;
  const de = parsed.PRIVACY_HOSTING_DE;
  if (!en && !de) return null;
  if (!en || !de) throw new Error('The hosting note needs both languages: PRIVACY_HOSTING_EN and PRIVACY_HOSTING_DE.');
  return { en, de };
}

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
  const contactForm = parseContactForm(parsed);
  if (!parsed.IMPRINT_NAME || !parsed.IMPRINT_STREET || !parsed.IMPRINT_CITY || !parsed.IMPRINT_EMAIL) {
    if (contactForm)
      throw new Error('IMPRINT_CONTACT_* needs the imprint it belongs to: IMPRINT_NAME, IMPRINT_STREET, IMPRINT_CITY, IMPRINT_EMAIL.');
    return null;
  }
  return {
    name: parsed.IMPRINT_NAME,
    careOf: parsed.IMPRINT_CARE_OF ?? null,
    street: parsed.IMPRINT_STREET,
    city: parsed.IMPRINT_CITY,
    email: parsed.IMPRINT_EMAIL,
    contactForm,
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
  machineTranslation: boolean;
  llmApiBaseUrl: string;
  llmApiKey: string | null;
  llmModel: string;
  llmTimeoutMs: number;
  llmBatchSize: number;
  publicUrl: string | null;
  roomfinderEnabled: boolean;
  imprint: ImprintDetails | null;
  privacyHosting: HostingNote | null;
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
    machineTranslation: parsed.MACHINE_TRANSLATION === 'on',
    llmApiBaseUrl: parsed.LLM_API_BASE_URL.replace(/\/+$/, ''),
    llmApiKey: parsed.LLM_API_KEY ?? null,
    llmModel: parsed.LLM_MODEL,
    llmTimeoutMs: parsed.LLM_TIMEOUT_MS,
    llmBatchSize: parsed.LLM_BATCH_SIZE,
    publicUrl: parsed.PUBLIC_URL ?? null,
    roomfinderEnabled: parsed.ROOMFINDER_ENABLED ?? true,
    imprint: parseImprint(parsed),
    privacyHosting: parsePrivacyHosting(parsed),
  };
}
