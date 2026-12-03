/**
 * Shared foundational Zod schemas used across all Wandelgang domains (S39).
 */
import { z } from 'zod';

export const WeekdaySchema = z.enum(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
export type Weekday = z.infer<typeof WeekdaySchema>;

export const TimeStringSchema = z.string().regex(/^([01]\d|2[0-4]):[0-5]\d$/);

export const OpeningHourSlotSchema = z.object({
  day: WeekdaySchema,
  start: TimeStringSchema,
  end: TimeStringSchema,
});
export type OpeningHourSlot = z.infer<typeof OpeningHourSlotSchema>;

/** External links and images must be HTTPS so a hostile feed cannot inject a javascript: or data: URL. */
export const HttpsUrlSchema = z
  .string()
  .url()
  .refine((value) => /^https:\/\//i.test(value), { message: 'HTTPS URL required' });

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
