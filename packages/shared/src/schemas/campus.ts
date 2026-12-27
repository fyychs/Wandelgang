/**
 * Zod schemas for campus life feeds: student cinemas, ZHS university sports, LMU news,
 * student clubs/initiatives, official portals, and Munich student benefits.
 */
import { z } from 'zod';
import { HttpsUrlSchema, LocalizedTextSchema } from './common.ts';

export const CinemaHostSchema = z.enum(['lmu', 'tum', 'hm']);
export type CinemaHost = z.infer<typeof CinemaHostSchema>;

export const CinemaScreeningSchema = z.object({
  id: z.string().min(1),
  host: CinemaHostSchema,
  cinemaName: z.string().min(1),
  title: z.string().min(1),
  director: z.string().nullable(),
  year: z.number().int().nullable(),
  date: z.string().min(1),
  isOriginalVersion: z.boolean(),
  priceEur: z.number().nonnegative().nullable(),
  location: z.string().min(1),
  url: HttpsUrlSchema,
  description: z.string().nullable().default(null),
  posterUrl: HttpsUrlSchema.nullable().default(null),
});
export type CinemaScreening = z.infer<typeof CinemaScreeningSchema>;

export const SportCourseSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  titleEn: z.string().nullable().default(null),
  slug: z.string().min(1),
  category: z.string().nullable(),
  location: z.string().nullable().default(null),
  availableSpots: z.number().int().nonnegative().nullable().default(null),
  summary: z.string().nullable().default(null),
  summaryEn: z.string().nullable().default(null),
  isAvailable: z.boolean(),
  url: HttpsUrlSchema,
});
export type SportCourse = z.infer<typeof SportCourseSchema>;

/**
 * A calendar day (YYYY-MM-DD), a time may follow. The client formats the first ten characters and throws on a day out of
 * range, so a feed's date is checked before it is stored and again when the row is read.
 */
const DatedTextSchema = z
  .string()
  .refine((value) => z.iso.date().safeParse(value.slice(0, 10)).success && /^($|[T ])/.test(value.slice(10)), 'A date is required');

export const NewsArticleSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  titleEn: z.string().nullable().default(null),
  teaser: z.string(),
  teaserEn: z.string().nullable().default(null),
  publishedAt: DatedTextSchema,
  url: HttpsUrlSchema,
  imageUrl: HttpsUrlSchema.nullable(),
});
export type NewsArticle = z.infer<typeof NewsArticleSchema>;

export const ResourceCategorySchema = z.enum(['study', 'campus', 'admin']);
export type ResourceCategory = z.infer<typeof ResourceCategorySchema>;

export const ResourceLinkSchema = z.object({
  id: z.string().min(1),
  category: ResourceCategorySchema,
  title: LocalizedTextSchema,
  description: LocalizedTextSchema,
  url: HttpsUrlSchema,
  facultyIds: z.array(z.string()).default([]),
});
export type ResourceLink = z.infer<typeof ResourceLinkSchema>;

export const BenefitCategorySchema = z.enum(['transport', 'culture', 'software', 'media', 'sports']);
export type BenefitCategory = z.infer<typeof BenefitCategorySchema>;

export const StudentBenefitSchema = z.object({
  id: z.string().min(1),
  category: BenefitCategorySchema,
  title: LocalizedTextSchema,
  description: LocalizedTextSchema,
  url: HttpsUrlSchema,
});
export type StudentBenefit = z.infer<typeof StudentBenefitSchema>;

export const ClubCategorySchema = z.enum(['tech', 'culture', 'music', 'debate', 'entrepreneurship', 'sustainability', 'sports', 'council']);
export type ClubCategory = z.infer<typeof ClubCategorySchema>;

export const StudentClubSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  category: ClubCategorySchema,
  description: LocalizedTextSchema,
  url: HttpsUrlSchema,
  email: z.string().email().nullable().default(null),
  instagramUrl: HttpsUrlSchema.nullable().default(null),
  foundingYear: z.number().int().min(1472).max(2100).nullable().default(null),
  location: z.string().nullable().default(null),
});
export type StudentClub = z.infer<typeof StudentClubSchema>;

export const FacultySchema = z.object({
  id: z.string().min(1),
  number: z.string().min(1),
  name: LocalizedTextSchema,
});
export type Faculty = z.infer<typeof FacultySchema>;

export const CampusOverviewResponseSchema = z.object({
  screenings: z.array(CinemaScreeningSchema),
  sports: z.array(SportCourseSchema),
  news: z.array(NewsArticleSchema),
  clubs: z.array(StudentClubSchema).default([]),
  links: z.array(ResourceLinkSchema),
  benefits: z.array(StudentBenefitSchema),
  updatedAt: z.object({
    cinema: z.string().nullable(),
    sports: z.string().nullable(),
    news: z.string().nullable(),
  }),
});
export type CampusOverviewResponse = z.infer<typeof CampusOverviewResponseSchema>;
