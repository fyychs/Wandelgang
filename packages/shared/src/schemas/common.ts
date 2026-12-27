/**
 * Shared foundational Zod schemas used across all Wandelgang domains (S39).
 */
import { z } from 'zod';

export const WeekdaySchema = z.enum(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
export type Weekday = z.infer<typeof WeekdaySchema>;

/** A time of day HH:MM, with 24:00 for the end of a day; 24:59 and 25:00 are refused. */
export const TimeStringSchema = z.string().regex(/^(?:([01]\d|2[0-3]):[0-5]\d|24:00)$/);

/** A calendar date YYYY-MM-DD that exists: 2026-02-30 and 2026-99-99 match the pattern but are refused. */
export const IsoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
  }, 'Date does not exist');

export const OpeningHourSlotSchema = z.object({
  day: WeekdaySchema,
  start: TimeStringSchema,
  end: TimeStringSchema,
});
export type OpeningHourSlot = z.infer<typeof OpeningHourSlotSchema>;

/**
 * External links and images must be HTTPS so a hostile feed cannot inject a javascript: or data: URL, and carry no name
 * or password before the host: https://www.lmu.de@other.example/ opens other.example while it reads as lmu.de.
 */
export const HttpsUrlSchema = z
  .string()
  .url()
  .refine((value) => /^https:\/\//i.test(value), { message: 'HTTPS URL required' })
  .refine((value) => !/^https:\/\/[^/?#]*@/i.test(value), { message: 'No user information before the host' });

export const CoordinatesSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});
export type Coordinates = z.infer<typeof CoordinatesSchema>;

export const LocalizedTextSchema = z.object({
  en: z.string().min(1),
  de: z.string().min(1),
});
export type LocalizedText = z.infer<typeof LocalizedTextSchema>;

export const SyncSourceNameSchema = z.enum(['mensa', 'libraries', 'cinema', 'sports', 'news']);
export type SyncSourceName = z.infer<typeof SyncSourceNameSchema>;

export const SyncSourceStatusSchema = z.object({
  source: SyncSourceNameSchema,
  lastSuccessAt: z.string().nullable(),
  lastAttemptAt: z.string().nullable(),
  itemCount: z.number().int().nonnegative(),
  lastError: z.string().nullable(),
});
export type SyncSourceStatus = z.infer<typeof SyncSourceStatusSchema>;

export const TranslationCacheStatsSchema = z.object({
  entries: z.number().int().nonnegative(),
  totalHits: z.number().int().nonnegative(),
  configuredModel: z.string().nullable().default(null),
});
export type TranslationCacheStats = z.infer<typeof TranslationCacheStatsSchema>;

export const CatalogStatusSchema = z.object({
  overrideActive: z.boolean(),
  overriddenFiles: z.array(z.string()),
  counts: z.object({
    canteens: z.number().int().nonnegative(),
    libraries: z.number().int().nonnegative(),
    links: z.number().int().nonnegative(),
    benefits: z.number().int().nonnegative(),
    clubs: z.number().int().nonnegative(),
    semesters: z.number().int().nonnegative(),
    roomfinderAliases: z.number().int().nonnegative(),
  }),
});
export type CatalogStatus = z.infer<typeof CatalogStatusSchema>;

export const HealthResponseSchema = z.object({
  status: z.literal('ok'),
  version: z.string().min(1),
  uptimeSeconds: z.number().nonnegative(),
  refreshIntervalMinutes: z.number().int().nonnegative(),
  sources: z.array(SyncSourceStatusSchema),
  translationCache: TranslationCacheStatsSchema,
  catalog: CatalogStatusSchema.optional(),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
