/**
 * basemap.de Web Raster tile URLs for the zero-dependency campus map.
 * BKG serves the official German basemap under CC BY 4.0, keyless, in Web Mercator;
 * the WMTS tile path orders the row (y) before the column (x).
 */
export const BASEMAP_TILE_HOST = 'https://sgx.geodatenzentrum.de';

/** Year of the data retrieval this attribution refers to (basemap.de asks for the year of last data use). */
export const BASEMAP_ATTRIBUTION_YEAR = 2026;

export function basemapTileUrl(zoom: number, x: number, y: number): string {
  return `${BASEMAP_TILE_HOST}/wmts_basemapde/tile/1.0.0/de_basemapde_web_raster_farbe/default/GLOBAL_WEBMERCATOR/${zoom}/${y}/${x}.png`;
}
