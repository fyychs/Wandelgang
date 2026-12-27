/**
 * Registers the minified offline service worker (`/sw.js`) in production builds only.
 */

/**
 * Registers at once when the page has already loaded, else on `load`. The entry point awaits the language file before
 * it gets here, and by then `load` has usually fired: a listener added afterwards never ran, so from 0.1.13 to 0.1.28
 * the worker was never registered and the app did not start offline.
 */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD) return;
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const register = (): void => {
    void navigator.serviceWorker.register('/sw.js').catch(() => {
      // Service worker registration is progressive; the web app remains fully functional online.
    });
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}
