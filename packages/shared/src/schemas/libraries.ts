/**
 * Zod schemas for LMU University Library (UB) locations, study centers, regular opening hours,
 * and curated JSON-catalog metadata (phone numbers, subject areas, facilities, and study zones).
 */
import { z } from 'zod';
import { CoordinatesSchema, HttpsUrlSchema, OpeningHourSlotSchema } from './common.ts';

export const LibraryCategorySchema = z.enum(['central', 'subject', 'study_center']);
export type LibraryCategory = z.infer<typeof LibraryCategorySchema>;

export const LibraryAreaSchema = z.object({
  name: z.string().min(1),
  hours: z.string().min(1),
});
export type LibraryArea = z.infer<typeof LibraryAreaSchema>;

export const LibrarySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  category: LibraryCategorySchema,
  address: z.string().min(1),
  coordinates: CoordinatesSchema.nullable(),
  rawHoursText: z.string(),
  openingHours: z.array(OpeningHourSlotSchema),
  websiteUrl: HttpsUrlSchema,
  reservationUrl: HttpsUrlSchema.nullable(),
  note: z.string().nullable(),
  noteEn: z.string().nullable().default(null),
  phone: z.string().nullable().default(null),
  subjectAreas: z.array(z.string()).default([]),
  facilities: z.array(z.string()).default([]),
  areas: z.array(LibraryAreaSchema).default([]),
});
export type Library = z.infer<typeof LibrarySchema>;

export const LibrariesResponseSchema = z.object({
  libraries: z.array(LibrarySchema),
  updatedAt: z.string().nullable(),
});
export type LibrariesResponse = z.infer<typeof LibrariesResponseSchema>;
