/**
 * Thin typed HTTP client for upstream campus data sources (S39) with conditional caching headers
 * (If-None-Match / If-Modified-Since) so unchanged upstream pages avoid redundant parsing.
 */
import { SOURCE_CODE_URL } from '@wandelgang/shared';
import { readAppVersion } from '../version.ts';

export type HttpResult<T> = { ok: true; data: T } | { ok: false; error: string };

export type ConditionalTextResult =
  | { ok: true; status: 'not_modified' }
  | { ok: true; status: 'ok'; data: string; etag: string | null; lastModified: string | null }
  | { ok: false; error: string };

export interface ConditionalRequestOptions {
  etag?: string | null;
  lastModified?: string | null;
  headers?: Record<string, string>;
}

export interface HttpFetcher {
  getText(url: string, headers?: Record<string, string>): Promise<HttpResult<string>>;
  getTextConditional(url: string, options?: ConditionalRequestOptions): Promise<ConditionalTextResult>;
  postJson(url: string, body: unknown, headers?: Record<string, string>): Promise<HttpResult<unknown>>;
  /** POSTs JSON and returns the raw answer text, for streamed (server-sent event) answers. */
  postText(url: string, body: unknown, headers?: Record<string, string>): Promise<HttpResult<string>>;
  getJson(url: string, headers?: Record<string, string>): Promise<HttpResult<unknown>>;
}

function buildDefaultHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    // A contact URL in the User-Agent lets upstream operators see who fetches their pages and how to reach us.
    'User-Agent': `Wandelgang/${readAppVersion()} (+${SOURCE_CODE_URL})`,
    ...extra,
  };
}

const MAX_UPSTREAM_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

function allowedRedirectHosts(url: string): Set<string> {
  const host = new URL(url).hostname;
  return new Set([host, host.startsWith('www.') ? host.slice(4) : `www.${host}`]);
}

/** Follows only HTTPS redirects that stay on the original host (or its www/non-www twin). */
async function fetchWithSafeRedirects(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const allowedHosts = allowedRedirectHosts(url);
  let currentUrl = url;
  for (let attempt = 0; attempt <= MAX_REDIRECTS; attempt += 1) {
    const response = await fetch(currentUrl, { ...init, redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) });
    if (!REDIRECT_STATUSES.has(response.status)) return response;
    const location = response.headers.get('location');
    if (!location) return response;
    const next = new URL(location, currentUrl);
    if (next.protocol !== 'https:' || !allowedHosts.has(next.hostname)) {
      throw new Error(`Unsafe redirect from ${url} to ${next.origin}`);
    }
    try {
      await response.body?.cancel();
    } catch {
      // The redirect body is irrelevant; cancellation is best-effort.
    }
    currentUrl = next.toString();
  }
  throw new Error(`Too many redirects for ${url}`);
}

/** Reads a response body with a hard byte cap so a hijacked upstream cannot exhaust the 256 MB container. */
async function readTextWithLimit(response: Response, url: string): Promise<HttpResult<string>> {
  const contentLength = Number(response.headers.get('content-length') ?? '');
  if (Number.isFinite(contentLength) && contentLength > MAX_UPSTREAM_BYTES) {
    return { ok: false, error: `Response too large from ${url}` };
  }
  if (!response.body) {
    return { ok: true, data: await response.text() };
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = '';
  try {
    for (;;) {
      const { done, value } = (await reader.read()) as { done: boolean; value?: Uint8Array };
      if (done) break;
      if (!value) continue;
      bytes += value.byteLength;
      if (bytes > MAX_UPSTREAM_BYTES) {
        await reader.cancel();
        return { ok: false, error: `Response too large from ${url}` };
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return { ok: true, data: text };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `Network error for ${url}: ${message}` };
  } finally {
    reader.releaseLock();
  }
}

/** Creates an HttpFetcher backed by Node's built-in fetch with per-request timeouts. */
export function createHttpFetcher(timeoutMs: number): HttpFetcher {
  async function requestText(url: string, init: RequestInit): Promise<HttpResult<string>> {
    try {
      const response = await fetchWithSafeRedirects(url, init, timeoutMs);
      if (!response.ok) {
        return { ok: false, error: `HTTP ${response.status} from ${url}` };
      }
      return await readTextWithLimit(response, url);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { ok: false, error: `Network error for ${url}: ${message}` };
    }
  }

  async function requestJson(url: string, init: RequestInit): Promise<HttpResult<unknown>> {
    const textResult = await requestText(url, init);
    if (!textResult.ok) return textResult;
    try {
      return { ok: true, data: JSON.parse(textResult.data) as unknown };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { ok: false, error: `Invalid JSON from ${url}: ${message}` };
    }
  }

  return {
    getText(url, headers) {
      return requestText(url, { method: 'GET', headers: buildDefaultHeaders(headers) });
    },
    async getTextConditional(url, options) {
      const conditionalHeaders: Record<string, string> = { ...options?.headers };
      if (options?.etag) conditionalHeaders['If-None-Match'] = options.etag;
      if (options?.lastModified) conditionalHeaders['If-Modified-Since'] = options.lastModified;
      try {
        const response = await fetchWithSafeRedirects(url, { method: 'GET', headers: buildDefaultHeaders(conditionalHeaders) }, timeoutMs);
        if (response.status === 304) {
          return { ok: true, status: 'not_modified' };
        }
        if (!response.ok) {
          return { ok: false, error: `HTTP ${response.status} from ${url}` };
        }
        const body = await readTextWithLimit(response, url);
        if (!body.ok) return body;
        return {
          ok: true,
          status: 'ok',
          data: body.data,
          etag: response.headers.get('etag'),
          lastModified: response.headers.get('last-modified'),
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return { ok: false, error: `Network error for ${url}: ${message}` };
      }
    },
    getJson(url, headers) {
      return requestJson(url, {
        method: 'GET',
        headers: buildDefaultHeaders({ Accept: 'application/json', ...headers }),
      });
    },
    postText(url, body, headers) {
      return requestText(url, {
        method: 'POST',
        headers: buildDefaultHeaders({ 'Content-Type': 'application/json', ...headers }),
        body: JSON.stringify(body),
      });
    },
    postJson(url, body, headers) {
      return requestJson(url, {
        method: 'POST',
        headers: buildDefaultHeaders({ 'Content-Type': 'application/json', Accept: 'application/json', ...headers }),
        body: JSON.stringify(body),
      });
    },
  };
}
