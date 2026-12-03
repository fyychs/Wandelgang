/**
 * Pure server-side metadata, Open Graph share card, JSON-LD, robots.txt, and sitemap.xml builders.
 * Produces absolute canonical and og:image URLs from optional PUBLIC_URL configuration or the sanitized
 * request Host/protocol (S22: no deployment hostnames hardcoded in source), while keeping legal pages
 * out of the sitemap and never disallowed in robots.txt so crawlers read their noindex directives (S47).
 * Every public page, the app's routes and both legal pages, carries the same link preview tags (S50).
 */
import { escapeHtml } from '../legal/imprintPage.ts';

export const META_START_MARKER = '<!-- wandelgang:meta:start -->';
export const META_END_MARKER = '<!-- wandelgang:meta:end -->';

const OG_IMAGE_PATH = '/og-card.png';
const OG_IMAGE_WIDTH = 1200;
const OG_IMAGE_HEIGHT = 630;
// The card's own words (scripts/generate-icons.py): the name and one line
const OG_IMAGE_ALT = 'Wandelgang — Inoffiziell, für Studierende der LMU';

const SAFE_HOST_RE = /^(?:[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*|\[[0-9a-fA-F:]+\])(?::\d{1,5})?$/;

export interface RouteMeta {
  canonicalPath: string;
  title: string;
  description: string;
}

const ROUTE_META: Readonly<Record<string, RouteMeta>> = {
  '/': {
    canonicalPath: '/',
    title: 'Wandelgang — Campus-App für die LMU München',
    description:
      'Unabhängige Campus-App für Studierende der LMU München: Mensa-Speisepläne, Raumfinder, Bibliotheken, Semestertermine, Unikino, ZHS-Sport und Stundenplan.',
  },
  '/mensa': {
    canonicalPath: '/mensa',
    title: 'Mensa-Speisepläne in München · Wandelgang',
    description:
      'Speisepläne von 32 Mensen, StuBistros und StuCafés des Studierendenwerks München mit Preisen, Allergenen und Ernährungsfiltern.',
  },
  '/rooms': {
    canonicalPath: '/rooms',
    title: 'Raumfinder & Campus-Karte für die LMU München · Wandelgang',
    description: 'Suche nach Räumen, Gebäuden und Adressen der LMU München, mit Campus-Karte und Links zum offiziellen Raumfinder.',
  },
  '/libraries': {
    canonicalPath: '/libraries',
    title: 'Bibliotheken & Lernzentren der LMU München · Wandelgang',
    description:
      'Öffnungszeiten, Adressen und Ausstattung der Universitätsbibliothek der LMU München, ihrer Fachbibliotheken und Lernzentren.',
  },
  '/timeline': {
    canonicalPath: '/timeline',
    title: 'Semestertermine der LMU München & Stundenplan · Wandelgang',
    description:
      'Vorlesungszeiten, vorlesungsfreie Zeiten und Rückmeldefristen der LMU München sowie Stundenplan (.ics-Export) und Noten-/ECTS-Rechner auf diesem Gerät.',
  },
  '/campus': {
    canonicalPath: '/campus',
    title: 'Campusleben an der LMU München · Wandelgang',
    description: 'Unikino-Programm (LMU, TUM, HM), ZHS-Hochschulsport, LMU-News, studentische Initiativen, Links und Studierendenrabatte.',
  },
  '/settings': {
    canonicalPath: '/settings',
    title: 'Einstellungen · Wandelgang',
    description: 'Erscheinungsbild, Sprache, Mensa-Filter und Gerätespeicher von Wandelgang lokal auf diesem Gerät verwalten.',
  },
};

/** The legal pages, English first and German below (S47); they carry a link preview but stay noindex. */
export type LegalPagePath = '/imprint.html' | '/privacy.html';

const LEGAL_META: Readonly<Record<LegalPagePath, RouteMeta>> = {
  '/imprint.html': {
    canonicalPath: '/imprint.html',
    title: 'Imprint · Wandelgang',
    description: 'Imprint of the Wandelgang app with the contact details and address that German law requires.',
  },
  '/privacy.html': {
    canonicalPath: '/privacy.html',
    title: 'Privacy policy · Wandelgang',
    description:
      'Privacy policy for the Wandelgang app: what stays on your device, what the server stores, and which third parties are contacted.',
  },
};

/** Public routes listed in sitemap.xml (legal pages and /settings stay out per S47). */
export const INDEXABLE_ROUTES: readonly string[] = ['/', '/mensa', '/rooms', '/libraries', '/timeline', '/campus'];

const ROOMFINDER_ROUTE = '/rooms';
/** The tag the web app reads to hide the room search (packages/web/src/lib/features.ts); absent means on. */
export const ROOMFINDER_OFF_META = '<meta name="wandelgang-roomfinder" content="off" />';

const HOME_META: RouteMeta = ROUTE_META['/']!;

/** Normalizes a request path by removing trailing slashes (except root). */
export function normalizeAppPath(rawPath: string): string {
  const withoutQuery = rawPath.split('?')[0] ?? '/';
  if (withoutQuery.length > 1 && withoutQuery.endsWith('/')) {
    return withoutQuery.slice(0, -1);
  }
  return withoutQuery.length > 0 ? withoutQuery : '/';
}

/** Returns true when the normalized path matches one of the seven SPA routes, /rooms only while the room search is on. */
export function isKnownAppRoute(rawPath: string, roomfinderEnabled = true): boolean {
  const normalized = normalizeAppPath(rawPath);
  if (normalized === ROOMFINDER_ROUTE && !roomfinderEnabled) return false;
  return Object.hasOwn(ROUTE_META, normalized);
}

/** Resolves the public origin from PUBLIC_URL when configured, or from sanitized request protocol + Host. */
export function resolvePublicOrigin(configuredPublicUrl: string | null, protocol: string, hostHeader: string | undefined): string | null {
  if (configuredPublicUrl) return configuredPublicUrl;
  const host = hostHeader?.trim();
  if (!host || !SAFE_HOST_RE.test(host)) return null;
  const proto = protocol === 'https' ? 'https' : 'http';
  // URL drops the scheme's default port and lowercases the host: a client that sends "Host: example.org:443" (the live
  // server answered with a canonical ending in :443 in 0.1.20) gets the same canonical and og:image URLs as everyone else.
  try {
    return new URL(`${proto}://${host}`).origin;
  } catch {
    // The pattern lets ports up to 99999 through; URL refuses those above 65535, and such a Host has no public origin
    return null;
  }
}

function serializeJsonLd(payload: Record<string, unknown>): string {
  return JSON.stringify(payload).replace(/</g, '\\u003c');
}

interface ShareTagsInput {
  meta: RouteMeta;
  canonicalUrl: string | null;
  imageUrl: string;
  /** The page's own language first, the other one as og:locale:alternate (S17). */
  locales: readonly [string, string];
}

/** Title, description, canonical, Open Graph and Twitter card tags of one page (S50). */
function renderShareTags({ meta, canonicalUrl, imageUrl, locales }: ShareTagsInput): string[] {
  const lines: string[] = [
    `<title>${escapeHtml(meta.title)}</title>`,
    `<meta name="description" content="${escapeHtml(meta.description)}" />`,
  ];
  if (canonicalUrl) lines.push(`<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`);

  lines.push(
    '<meta property="og:type" content="website" />',
    '<meta property="og:site_name" content="Wandelgang" />',
    `<meta property="og:locale" content="${locales[0]}" />`,
    `<meta property="og:locale:alternate" content="${locales[1]}" />`,
    `<meta property="og:title" content="${escapeHtml(meta.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(meta.description)}" />`
  );
  if (canonicalUrl) lines.push(`<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`);

  lines.push(`<meta property="og:image" content="${escapeHtml(imageUrl)}" />`);
  if (imageUrl.startsWith('https://')) {
    lines.push(`<meta property="og:image:secure_url" content="${escapeHtml(imageUrl)}" />`);
  }
  lines.push(
    '<meta property="og:image:type" content="image/png" />',
    `<meta property="og:image:width" content="${OG_IMAGE_WIDTH}" />`,
    `<meta property="og:image:height" content="${OG_IMAGE_HEIGHT}" />`,
    `<meta property="og:image:alt" content="${escapeHtml(OG_IMAGE_ALT)}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:title" content="${escapeHtml(meta.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(meta.description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(imageUrl)}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtml(OG_IMAGE_ALT)}" />`
  );
  return lines;
}

function shareImageUrl(origin: string | null): string {
  return origin ? `${origin}${OG_IMAGE_PATH}` : OG_IMAGE_PATH;
}

/** Renders the complete head metadata block of an app route (title, description, canonical, Open Graph, Twitter Card, JSON-LD). */
export function renderHeadMeta(pathname: string, origin: string | null, roomfinderEnabled = true): string {
  const normalized = normalizeAppPath(pathname);
  const known = isKnownAppRoute(normalized, roomfinderEnabled);
  const meta = (known ? ROUTE_META[normalized] : undefined) ?? HOME_META;
  const canonicalUrl = origin && known ? `${origin}${meta.canonicalPath}` : null;
  const imageUrl = shareImageUrl(origin);

  // The app's texts are German first, with English as the other language
  const lines = renderShareTags({ meta, canonicalUrl, imageUrl, locales: ['de_DE', 'en_US'] });
  if (!roomfinderEnabled) lines.push(ROOMFINDER_OFF_META);

  if (known) {
    const jsonLd: Record<string, unknown> = {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: 'Wandelgang',
      applicationCategory: 'EducationalApplication',
      operatingSystem: 'Any',
      inLanguage: ['de', 'en'],
      isAccessibleForFree: true,
      description: HOME_META.description,
      image: imageUrl,
      ...(origin ? { url: `${origin}/` } : {}),
    };
    lines.push(`<script type="application/ld+json">${serializeJsonLd(jsonLd)}</script>`);
  }

  return lines.join('\n    ');
}

/** Renders the head metadata block of a legal page: its link preview, English first; its noindex stays in the page (S47). */
export function renderLegalHeadMeta(page: LegalPagePath, origin: string | null): string {
  const meta = LEGAL_META[page];
  const canonicalUrl = origin ? `${origin}${meta.canonicalPath}` : null;
  return renderShareTags({ meta, canonicalUrl, imageUrl: shareImageUrl(origin), locales: ['en_US', 'de_DE'] }).join('\n    ');
}

/** Replaces the marker block in index.html with server-rendered head metadata; leaves synthetic HTML untouched. */
export function injectAppHead(indexHtml: string, metaBlock: string): string {
  const start = indexHtml.indexOf(META_START_MARKER);
  const end = indexHtml.indexOf(META_END_MARKER);
  if (start === -1 || end === -1 || end < start) return indexHtml;
  const before = indexHtml.slice(0, start + META_START_MARKER.length);
  const after = indexHtml.slice(end);
  return `${before}\n    ${metaBlock}\n    ${after}`;
}

/**
 * Renders robots.txt: disallows /api/ only, and never disallows /imprint.html or /privacy.html so crawlers can fetch
 * them and honor their X-Robots-Tag and meta noindex directives (S47).
 */
export function renderRobotsTxt(origin: string | null): string {
  const lines = ['User-agent: *', 'Allow: /', 'Disallow: /api/'];
  if (origin) {
    lines.push('', `Sitemap: ${origin}/sitemap.xml`);
  }
  return `${lines.join('\n')}\n`;
}

/** Renders sitemap.xml containing only public indexable campus routes (never legal pages or settings, S47). */
export function renderSitemapXml(origin: string, roomfinderEnabled = true): string {
  const routes = INDEXABLE_ROUTES.filter((route) => roomfinderEnabled || route !== ROOMFINDER_ROUTE);
  const entries = routes.map((route) => `  <url><loc>${escapeHtml(`${origin}${route}`)}</loc></url>`).join('\n');
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    entries,
    '</urlset>',
    '',
  ].join('\n');
}
