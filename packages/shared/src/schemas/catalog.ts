/**
 * Zod schemas for the editable KISS JSON catalog files (ADR 0004):
 * canteens.json, libraries.json, links.json, benefits.json, clubs.json, timeline.json, roomfinder-aliases.json.
 */
import { z } from 'zod';
import { ResourceLinkSchema, StudentBenefitSchema, StudentClubSchema } from './campus.ts';
import { LibrarySchema } from './libraries.ts';
import { CanteenSchema } from './mensa.ts';
import { SemesterSchema, TimelineEventSchema } from './timeline.ts';

export const CanteensCatalogFileSchema = z.object({
  version: z.number().int().positive().default(1),
  canteens: z.array(CanteenSchema).min(1),
});

export const LibrariesCatalogFileSchema = z.object({
  version: z.number().int().positive().default(1),
  libraries: z.array(LibrarySchema).min(1),
});

export const LinksCatalogFileSchema = z.object({
  version: z.number().int().positive().default(1),
  links: z.array(ResourceLinkSchema).min(1),
});

export const BenefitsCatalogFileSchema = z.object({
  version: z.number().int().positive().default(1),
  benefits: z.array(StudentBenefitSchema).min(1),
});

export const ClubsCatalogFileSchema = z.object({
  version: z.number().int().positive().default(1),
  clubs: z.array(StudentClubSchema),
});

export const TimelineCatalogFileSchema = z.object({
  version: z.number().int().positive().default(1),
  semesters: z.array(SemesterSchema).min(1),
  events: z.array(TimelineEventSchema),
});

export const RoomfinderAliasesCatalogFileSchema = z.object({
  version: z.number().int().positive().default(1),
  /** Map of LMU buildingPartId (for example "bt0030") to extra searchable nicknames and aliases. */
  aliasesByBuildingId: z.record(z.string().min(1), z.array(z.string().min(1))),
});

export interface EditableCatalogData {
  canteens: z.infer<typeof CanteenSchema>[];
  libraries: z.infer<typeof LibrarySchema>[];
  links: z.infer<typeof ResourceLinkSchema>[];
  benefits: z.infer<typeof StudentBenefitSchema>[];
  clubs: z.infer<typeof StudentClubSchema>[];
  semesters: z.infer<typeof SemesterSchema>[];
  timelineEvents: z.infer<typeof TimelineEventSchema>[];
  roomfinderAliases: Record<string, string[]>;
}
