/**
 * Single motion preference query: true unless the person asked for reduced motion (S26).
 * Returns false under `prefers-reduced-motion: reduce` and in non-browser / jsdom environments.
 */
export function motionOn(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
