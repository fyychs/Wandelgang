/**
 * Registers the minified offline service worker (`/sw.js`) in production builds only.
 */

export function registerServiceWorker(): void {
  if (!import.meta.env.PROD) return;
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => {
      // Service worker registration is progressive; the web app remains fully functional online.
    });
  });
}
