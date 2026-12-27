/**
 * Pure Zod-validated parser for LMU Munich's public HAL+JSON Newsroom API.
 */
import { z } from 'zod';
import { NewsArticleSchema, type NewsArticle } from '@wandelgang/shared';

const LMU_BASE_URL = 'https://www.lmu.de';
/** The newsroom's host and its twin without www, the pair httpClient accepts for a redirect too. */
const LMU_HOSTS: ReadonlySet<string> = new Set(['www.lmu.de', 'lmu.de']);

/** The article's address, or null when the feed's route does not lead to an https page on the newsroom's host. */
function articleUrl(route: string): string | null {
  if (!URL.canParse(route, LMU_BASE_URL)) return null;
  const url = new URL(route, LMU_BASE_URL);
  return url.protocol === 'https:' && LMU_HOSTS.has(url.hostname) ? url.href : null;
}

const LmuFieldValueSchema = z.object({ value: z.string().optional() }).optional();

const LmuDocSchema = z.object({
  _id: z.string().optional(),
  identifier: z.string().optional(),
  fsType: z.string().optional(),
  schema: z.string().optional(),
  route: z.string().optional(),
  formData: z
    .object({
      tt_title: LmuFieldValueSchema,
      tt_date: LmuFieldValueSchema,
      tt_teaser_text: LmuFieldValueSchema,
      tt_teaser_image: z.object({ value: z.object({ identifier: z.string().optional() }).nullable().optional() }).optional(),
    })
    .optional(),
});

const LmuHalResponseSchema = z.object({
  _embedded: z
    .object({
      'rh:doc': z.array(z.unknown()).default([]),
    })
    .optional(),
});

const LmuMediaDocSchema = z.object({
  fsType: z.string().optional(),
  identifier: z.string().optional(),
  resolutionsMetaData: z
    .object({
      '1_1_format_m': z.object({ url: z.string().url().optional() }).optional(),
    })
    .optional(),
});

export interface ParsedNewsBatch {
  articles: NewsArticle[];
  imageIds: string[];
  articleIndexByImageId: Map<string, number>;
}

/** Parses LMU Newsroom HAL+JSON into articles and collects image identifiers for optional resolution. */
export function parseLmuNewsResponse(payload: unknown): ParsedNewsBatch {
  const envelope = LmuHalResponseSchema.safeParse(payload);
  const articles: NewsArticle[] = [];
  const imageIds: string[] = [];
  const articleIndexByImageId = new Map<string, number>();
  const seen = new Set<string>();

  if (!envelope.success) {
    return { articles, imageIds, articleIndexByImageId };
  }

  for (const rawDoc of envelope.data._embedded?.['rh:doc'] ?? []) {
    const parsed = LmuDocSchema.safeParse(rawDoc);
    if (!parsed.success) continue;
    const doc = parsed.data;
    if (doc.fsType !== 'Dataset' || doc.schema !== 'Newsroom') continue;

    const title = doc.formData?.tt_title?.value?.trim();
    const publishedAt = doc.formData?.tt_date?.value?.trim();
    const route = doc.route?.trim();
    if (!title || !publishedAt || !route) continue;
    const url = articleUrl(route);
    if (!url || !NewsArticleSchema.shape.publishedAt.safeParse(publishedAt).success) continue;

    const id = doc.identifier ?? doc._id ?? route;
    // The id is the table's primary key: a repeated entry would fail the whole write, so the first one counts
    if (seen.has(id)) continue;
    seen.add(id);
    const teaser = (doc.formData?.tt_teaser_text?.value ?? '').replace(/\s+/g, ' ').trim();

    const idx = articles.length;
    articles.push({ id, title, titleEn: null, teaser, teaserEn: null, publishedAt, url, imageUrl: null });

    const mediaId = doc.formData?.tt_teaser_image?.value?.identifier;
    if (mediaId) {
      imageIds.push(`${mediaId}.de_DE`);
      articleIndexByImageId.set(mediaId, idx);
    }
  }

  return { articles, imageIds, articleIndexByImageId };
}

/** Extracts media identifier to thumbnail URL mappings from LMU's media HAL+JSON response. */
export function parseLmuMediaResponse(payload: unknown): Map<string, string> {
  const envelope = LmuHalResponseSchema.safeParse(payload);
  const urls = new Map<string, string>();
  if (!envelope.success) return urls;

  for (const rawDoc of envelope.data._embedded?.['rh:doc'] ?? []) {
    const parsed = LmuMediaDocSchema.safeParse(rawDoc);
    if (!parsed.success) continue;
    const doc = parsed.data;
    const url = doc.resolutionsMetaData?.['1_1_format_m']?.url;
    if (doc.fsType === 'Media' && doc.identifier && url) {
      urls.set(doc.identifier, url);
    }
  }
  return urls;
}
