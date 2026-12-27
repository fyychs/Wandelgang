/**
 * Zero-dependency interactive Web Mercator campus map for LMU Roomfinder buildings.
 * Renders basemap.de Web Raster tiles (BKG, CC BY 4.0) when online and degrades to a coordinate canvas offline,
 * with accessible building markers, pointer and touch panning, zoom buttons, and map areas derived from the buildings (campusAreas.ts).
 */
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { t } from '@lingui/core/macro';
import { MapPin, ZoomIn, ZoomOut } from 'lucide-react';
import type { BuildingSummary } from '@wandelgang/shared';
import { IconButton } from '../../components/ui/Controls.tsx';
import { ICON_SIZE } from '../../components/ui/iconSizes.ts';
import { Select, type SelectOption } from '../../components/ui/Select.tsx';
import { LAYER } from '../../lib/layers.ts';
import { fitView, groupByArea, latLngToWorldPx, TILE_SIZE, worldPxToLatLng, type CampusAreaId } from './campusAreas.ts';
import { BASEMAP_ATTRIBUTION_YEAR, basemapTileUrl } from './mapTiles.ts';

// 11: "All buildings" spans Martinsried to Oberschleißheim, about 15 km north to south
const MIN_ZOOM = 11;
const MAX_ZOOM = 18;

type MapAreaId = CampusAreaId | 'all';

function areaLabel(id: MapAreaId): string {
  switch (id) {
    case 'center':
      return t`City center`;
    case 'medicine':
      return t`Medicine, city center`;
    case 'grosshadern':
      return t`Großhadern / Martinsried`;
    case 'english-garden':
      return t`English Garden`;
    case 'schwabing':
      return t`Schwabing West`;
    case 'freimann':
      return t`Freimann`;
    case 'oberschleissheim':
      return t`Oberschleißheim`;
    case 'all':
      return t`All buildings`;
  }
}

export function CampusMap({
  buildings,
  selectedBuildingId,
  onSelectBuilding,
}: {
  buildings: readonly BuildingSummary[];
  selectedBuildingId: string | null;
  onSelectBuilding: (buildingId: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ startX: number; startY: number; worldX: number; worldY: number } | null>(null);

  const [center, setCenter] = useState<{ lat: number; lng: number }>({ lat: 48.1508, lng: 11.5802 });
  const [zoom, setZoom] = useState<number>(15);
  const [activeArea, setActiveArea] = useState<MapAreaId>('center');
  const [size, setSize] = useState<{ width: number; height: number }>({ width: 640, height: 420 });
  const [failedTiles, setFailedTiles] = useState<Record<string, true>>({});

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ width: rect.width, height: rect.height });
      }
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(update);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (!selectedBuildingId) return;
    const match = buildings.find((b) => b.id === selectedBuildingId);
    if (match) {
      setCenter({ lat: match.coordinates.latitude, lng: match.coordinates.longitude });
    }
  }, [selectedBuildingId, buildings]);

  const buildingPoints = useMemo(
    () => buildings.map((building) => ({ lat: building.coordinates.latitude, lng: building.coordinates.longitude })),
    [buildings]
  );
  const areas = useMemo(() => groupByArea(buildingPoints), [buildingPoints]);
  const areaOptions: SelectOption<MapAreaId>[] = [...areas.keys(), 'all' as const].map((id) => ({ value: id, label: areaLabel(id) }));

  function showArea(id: MapAreaId): void {
    const view = fitView(id === 'all' ? buildingPoints : (areas.get(id) ?? []), size, { minZoom: MIN_ZOOM, maxZoom: 17, paddingPx: 32 });
    if (!view) return;
    setActiveArea(id);
    setCenter(view.center);
    setZoom(view.zoom);
  }

  const centerWorld = useMemo(() => latLngToWorldPx(center.lat, center.lng, zoom), [center.lat, center.lng, zoom]);

  const tiles = useMemo(() => {
    const minTileX = Math.floor((centerWorld.x - size.width / 2) / TILE_SIZE);
    const maxTileX = Math.floor((centerWorld.x + size.width / 2) / TILE_SIZE);
    const minTileY = Math.floor((centerWorld.y - size.height / 2) / TILE_SIZE);
    const maxTileY = Math.floor((centerWorld.y + size.height / 2) / TILE_SIZE);
    const maxIndex = 2 ** zoom - 1;
    const list: { key: string; url: string; left: number; top: number }[] = [];

    for (let tx = minTileX; tx <= maxTileX; tx += 1) {
      for (let ty = minTileY; ty <= maxTileY; ty += 1) {
        if (ty < 0 || ty > maxIndex) continue;
        const wrappedX = ((tx % (maxIndex + 1)) + (maxIndex + 1)) % (maxIndex + 1);
        const key = `${zoom}/${wrappedX}/${ty}`;
        list.push({
          key: `${key}:${tx}`,
          url: basemapTileUrl(zoom, wrappedX, ty),
          left: tx * TILE_SIZE - centerWorld.x + size.width / 2,
          top: ty * TILE_SIZE - centerWorld.y + size.height / 2,
        });
      }
    }
    return list;
  }, [centerWorld.x, centerWorld.y, size.height, size.width, zoom]);

  const visibleMarkers = useMemo(() => {
    const pad = 28;
    return buildings
      .map((building) => {
        const pt = latLngToWorldPx(building.coordinates.latitude, building.coordinates.longitude, zoom);
        const left = pt.x - centerWorld.x + size.width / 2;
        const top = pt.y - centerWorld.y + size.height / 2;
        return { building, left, top };
      })
      .filter((item) => item.left >= -pad && item.left <= size.width + pad && item.top >= -pad && item.top <= size.height + pad);
  }, [buildings, centerWorld.x, centerWorld.y, size.height, size.width, zoom]);

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest('button, a')) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      worldX: centerWorld.x,
      worldY: centerWorld.y,
    };
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!dragRef.current) return;
    const dx = event.clientX - dragRef.current.startX;
    const dy = event.clientY - dragRef.current.startY;
    const next = worldPxToLatLng(dragRef.current.worldX - dx, dragRef.current.worldY - dy, zoom);
    setCenter(next);
  }

  function handlePointerUp() {
    dragRef.current = null;
  }

  return (
    <div className="flex flex-col gap-3">
      <Select label={t`Map area`} value={activeArea} options={areaOptions} onChange={showArea} className="w-full sm:w-72" />

      <div
        ref={containerRef}
        role="region"
        aria-label={t`Interactive LMU campus map`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="relative h-80 w-full cursor-grab touch-none select-none overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] active:cursor-grabbing sm:h-96 lg:h-104"
      >
        {/* Raster basemap.de tiles (BKG, CC BY 4.0) */}
        <div className="pointer-events-none absolute inset-0" style={{ zIndex: LAYER.base }}>
          {tiles.map((tile) =>
            failedTiles[tile.url] ? null : (
              <img
                key={tile.key}
                src={tile.url}
                alt=""
                draggable={false}
                loading="lazy"
                onError={() => setFailedTiles((prev) => ({ ...prev, [tile.url]: true }))}
                style={{
                  position: 'absolute',
                  left: Math.round(tile.left),
                  top: Math.round(tile.top),
                  width: TILE_SIZE,
                  height: TILE_SIZE,
                }}
              />
            )
          )}
        </div>

        {/* Building pins */}
        <div className="absolute inset-0" style={{ zIndex: LAYER.overlay }}>
          {visibleMarkers.map(({ building, left, top }) => {
            const isSelected = building.id === selectedBuildingId;
            return (
              <button
                key={building.id}
                type="button"
                aria-label={building.title}
                aria-pressed={isSelected}
                title={`${building.title} (${building.roomCount})`}
                onClick={() => onSelectBuilding(building.id)}
                style={{
                  position: 'absolute',
                  left: Math.round(left),
                  top: Math.round(top),
                  transform: 'translate(-50%, -100%)',
                  zIndex: isSelected ? LAYER.chrome : LAYER.overlay,
                }}
                className={`motion-press inline-flex items-center gap-1 rounded-full border px-2 py-1 shadow-sm ${
                  isSelected
                    ? 'border-transparent bg-[var(--accent)] text-[var(--on-accent)]'
                    : 'border-[var(--border-control)] bg-[var(--surface-raised)] text-[var(--text-strong)] hover:border-[var(--accent-border)]'
                }`}
              >
                <MapPin size={ICON_SIZE.xs} aria-hidden="true" className="shrink-0" />
                {isSelected && <span className="max-w-36 truncate type-caption">{building.title}</span>}
              </button>
            );
          })}
        </div>

        {/* Zoom controls stay over the map so the area selector keeps its full width */}
        <div
          style={{ zIndex: LAYER.chrome }}
          onPointerDown={(event) => event.stopPropagation()}
          className="absolute top-2 right-2 flex flex-col items-center gap-1 rounded-lg border border-[var(--border-control)] bg-[var(--surface-raised)] p-1 shadow-sm"
        >
          <IconButton label={t`Zoom in`} size="sm" disabled={zoom >= MAX_ZOOM} onClick={() => setZoom((z) => Math.min(MAX_ZOOM, z + 1))}>
            <ZoomIn size={ICON_SIZE.sm} aria-hidden="true" />
          </IconButton>
          <span className="px-1 type-caption tabular-nums text-[var(--text-muted)]">{zoom}x</span>
          <IconButton label={t`Zoom out`} size="sm" disabled={zoom <= MIN_ZOOM} onClick={() => setZoom((z) => Math.max(MIN_ZOOM, z - 1))}>
            <ZoomOut size={ICON_SIZE.sm} aria-hidden="true" />
          </IconButton>
        </div>

        {/* basemap.de attribution (CC BY 4.0 requires a visible source note with links) */}
        <div
          style={{ zIndex: LAYER.chrome }}
          className="pointer-events-auto absolute right-2 bottom-2 rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-2 py-1 type-caption text-[var(--text-muted)]"
        >
          <a href="https://www.bkg.bund.de" target="_blank" rel="noopener noreferrer" className="hover:underline">
            © GeoBasis-DE / BKG
          </a>{' '}
          <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer" className="hover:underline">
            ({BASEMAP_ATTRIBUTION_YEAR}) CC BY 4.0
          </a>
        </div>
      </div>
    </div>
  );
}
