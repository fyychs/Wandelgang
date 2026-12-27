/**
 * Features the server can switch off (S40). With ROOMFINDER_ENABLED=false the server writes
 * <meta name="wandelgang-roomfinder" content="off"> into every page (packages/server/src/seo/meta.ts); without that tag,
 * as on the Vite dev server and in tests, the room search is on. The page is read on each call, not cached, so a test
 * can add or remove the tag.
 */
export function isRoomfinderEnabled(doc: Document = document): boolean {
  return doc.querySelector('meta[name="wandelgang-roomfinder"]')?.getAttribute('content') !== 'off';
}
