/**
 * Pure parsers for ZHS Munich university sports (Meilisearch token extraction, real availability,
 * tags/location extraction, clean Kurzinfo summary extraction, and working ZHS booking URLs).
 */
import { parse } from 'node-html-parser';
import { z } from 'zod';
import type { SportCourse } from '@wandelgang/shared';

const ZHS_OFFER_BASE_URL =
  'https://kurse.zhs-muenchen.de/de/courses/Sports%20courses%20in%20Munich%20as%20well%20as%20external%20locations%20and%20outdoor%20destinations/offers';

const ZhsTagsSchema = z.record(z.string(), z.array(z.string()));

const ZhsHitSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  type: z.string().optional(),
  title: z.string().optional(),
  name: z.string().optional(),
  slug: z.string().optional(),
  category: z.string().nullable().optional(),
  booking_status: z.string().nullable().optional(),
  bookable: z.boolean().optional(),
  total_availability: z.number().int().nonnegative().nullable().optional(),
  today_availability: z.boolean().optional(),
  tags: ZhsTagsSchema.optional(),
  description: z.string().nullable().optional(),
});

const ZhsResponseSchema = z.object({
  results: z.array(
    z.object({
      hits: z.array(z.unknown()).default([]),
    })
  ),
});

/** Extracts the public Meilisearch search key embedded in https://kurse.zhs-muenchen.de/de/muenchen. */
export function extractZhsMeilisearchToken(html: string): string | null {
  const scriptMatch = /MEILISEARCH_API_KEY\s*:\s*["']([^"']+)["']/.exec(html);
  if (scriptMatch?.[1]) return scriptMatch[1];

  const xDataMatch = /meilisearch_token["']?\s*:\s*["']([^"']+)["']/.exec(html.replace(/&#34;/g, '"'));
  return xDataMatch?.[1] ?? null;
}

function extractSummary(descriptionHtml: string | null | undefined): string | null {
  if (!descriptionHtml) return null;
  const root = parse(descriptionHtml);
  const paragraphs = root
    .querySelectorAll('p')
    .map((p) => p.text.replace(/\s+/g, ' ').trim())
    .filter((text) => text.length > 0);

  const kurzinfoIndex = paragraphs.findIndex((p) => /^kurzinfo:?$/i.test(p));
  const candidate =
    (kurzinfoIndex >= 0 ? paragraphs[kurzinfoIndex + 1] : undefined) ??
    paragraphs.find((p) => p.length >= 25 && !/^(voraussetzungen|hinweise?|ausrüstung)/i.test(p)) ??
    paragraphs[0];

  if (!candidate) return null;
  return candidate.length > 220 ? `${candidate.slice(0, 217).trimEnd()}...` : candidate;
}

function resolveAvailability(hit: z.infer<typeof ZhsHitSchema>): { availableSpots: number | null; isAvailable: boolean } {
  if (typeof hit.total_availability === 'number') {
    return { availableSpots: hit.total_availability, isAvailable: hit.total_availability > 0 };
  }
  const fallback = hit.bookable ?? (hit.booking_status ? hit.booking_status !== 'booked_out' : true);
  return { availableSpots: null, isAvailable: fallback };
}

function buildOfferUrl(slug: string): string {
  return `${ZHS_OFFER_BASE_URL}/${encodeURIComponent(slug)}`;
}

/** Parses and validates ZHS multi-search JSON payloads into normalized SportCourse records. */
export function parseZhsMultiSearchResponse(payload: unknown): SportCourse[] {
  const envelope = ZhsResponseSchema.safeParse(payload);
  if (!envelope.success) return [];

  const firstHits = envelope.data.results[0]?.hits ?? [];
  const courses: SportCourse[] = [];
  const seen = new Set<string>();

  for (const rawHit of firstHits) {
    const parsed = ZhsHitSchema.safeParse(rawHit);
    if (!parsed.success) continue;
    const hit = parsed.data;
    if (hit.type && hit.type !== 'course-offer') continue;
    const title = (hit.title ?? hit.name ?? '').trim();
    const slug = (hit.slug ?? hit.id).trim();
    if (!title || seen.has(hit.id)) continue;
    seen.add(hit.id);

    const { availableSpots, isAvailable } = resolveAvailability(hit);
    const sportart = hit.tags?.Sportart?.filter(Boolean) ?? [];
    const standort = hit.tags?.Standort?.filter(Boolean) ?? [];
    const category = hit.category ?? sportart[0] ?? null;
    const location = standort.length > 0 ? standort.join(', ') : null;

    courses.push({
      id: hit.id,
      title,
      titleEn: null,
      slug,
      category,
      location,
      availableSpots,
      summary: extractSummary(hit.description),
      summaryEn: null,
      isAvailable,
      url: buildOfferUrl(slug),
    });
  }
  return courses.sort((a, b) => a.title.localeCompare(b.title, 'de'));
}
