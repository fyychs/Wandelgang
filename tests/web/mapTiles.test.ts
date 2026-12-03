/**
 * basemap.de tile URLs (S2): the WMTS path must put the row before the column and never
 * point at the volunteer-run OpenStreetMap tile servers.
 */
import { describe, expect, it } from 'vitest';
import { BASEMAP_TILE_HOST, basemapTileUrl } from '../../packages/web/src/features/rooms/mapTiles.ts';

describe('basemapTileUrl', () => {
  it('builds a Web Mercator WMTS URL with row before column', () => {
    expect(basemapTileUrl(15, 17438, 11370)).toBe(
      `${BASEMAP_TILE_HOST}/wmts_basemapde/tile/1.0.0/de_basemapde_web_raster_farbe/default/GLOBAL_WEBMERCATOR/15/11370/17438.png`
    );
  });

  it('does not use the volunteer-run OpenStreetMap tile servers', () => {
    expect(basemapTileUrl(18, 139504, 90960)).not.toContain('openstreetmap.org');
  });
});
