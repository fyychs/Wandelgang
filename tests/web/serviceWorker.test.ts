/**
 * The offline service worker: registration whatever the page's load state, and the worker's own navigation rules
 * (packages/web/src/sw/sw.template.js), run here with stand-ins for its globals.
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerServiceWorker } from '../../packages/web/src/lib/serviceWorker.ts';

describe('registerServiceWorker', () => {
  const originalDescriptor = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');

  function stubWorkerApi(): ReturnType<typeof vi.fn> {
    const register = vi.fn().mockResolvedValue({});
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { register } });
    return register;
  }

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    if (originalDescriptor) Object.defineProperty(navigator, 'serviceWorker', originalDescriptor);
    else Reflect.deleteProperty(navigator, 'serviceWorker');
  });

  it('registers at once when the page has already loaded, as it has after the language file was awaited', () => {
    vi.stubEnv('PROD', true);
    const register = stubWorkerApi();
    expect(document.readyState).toBe('complete');

    registerServiceWorker();

    expect(register).toHaveBeenCalledTimes(1);
    expect(register).toHaveBeenCalledWith('/sw.js');
  });

  it('waits for load while the page is still loading, and registers once', () => {
    vi.stubEnv('PROD', true);
    const register = stubWorkerApi();
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');

    registerServiceWorker();
    expect(register).not.toHaveBeenCalled();
    window.dispatchEvent(new Event('load'));
    window.dispatchEvent(new Event('load'));

    expect(register).toHaveBeenCalledTimes(1);
  });
});

describe('the worker', () => {
  const template = fs.readFileSync(path.resolve(import.meta.dirname, '../../packages/web/src/sw/sw.template.js'), 'utf8');
  const shell = 'kept app';

  /** Runs one navigation through the worker against the given server answer. */
  async function navigate(url: string, network: Response | Error): Promise<{ text: string | null; stored: boolean }> {
    const put = vi.fn();
    const listeners: Record<string, (event: unknown) => void> = {};
    const self = {
      location: { origin: 'https://app.test' },
      addEventListener: (type: string, listener: (event: unknown) => void) => (listeners[type] = listener),
    };
    const caches = { match: () => Promise.resolve(new Response(shell)), open: () => Promise.resolve({ put }) };
    const fetchStub = () => (network instanceof Error ? Promise.reject(network) : Promise.resolve(network));
    const code = template.replace('__WANDELGANG_VERSION__', 'test').replace('__WANDELGANG_PRECACHE__', '["/"]');
    new Function('self', 'caches', 'fetch', code)(self, caches, fetchStub);
    let answer: Promise<Response> | undefined;
    listeners['fetch']?.({
      request: { method: 'GET', mode: 'navigate', url },
      respondWith: (response: Promise<Response>) => (answer = response),
    });
    const response = answer ? await answer : null;
    await new Promise((resolve) => setTimeout(resolve, 0));
    return { text: response ? await response.text() : null, stored: put.mock.calls.length > 0 };
  }

  const html = (body: string, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/html' } });

  it('starts the kept app without a network and when the proxy answers with a server error', async () => {
    expect((await navigate('https://app.test/timeline', new TypeError('Failed to fetch'))).text).toBe(shell);
    expect((await navigate('https://app.test/timeline', html('Bad Gateway', 502))).text).toBe(shell);
    expect((await navigate('https://app.test/timeline', html('Service Unavailable', 503))).text).toBe(shell);
  });

  it('keeps the newest app page, and passes a page that is not found on', async () => {
    const fresh = await navigate('https://app.test/mensa', html('new app'));
    expect(fresh).toEqual({ text: 'new app', stored: true });
    expect((await navigate('https://app.test/missing', html('Not found', 404))).text).toBe('Not found');
  });

  it('never keeps a legal page as the app, whatever the case or a closing slash', async () => {
    for (const url of ['https://app.test/privacy.html', 'https://app.test/Privacy.html', 'https://app.test/imprint.html/']) {
      expect(await navigate(url, html('legal page')), url).toEqual({ text: null, stored: false });
    }
  });
});
