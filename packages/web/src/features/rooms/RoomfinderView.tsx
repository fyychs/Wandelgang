/**
 * LMU Roomfinder screen with List / Interactive Campus Map views, compact umlaut/space-tolerant
 * room and building search (M118, Schellingstraße 3, GSP, Audimax), desktop split-pane detail view,
 * and verified official LMU Roomfinder floor-plan deep links.
 */
import { useEffect, useMemo, useState } from 'react';
import { t } from '@lingui/core/macro';
import { Building2, ExternalLink, List, Map as MapIcon } from 'lucide-react';
import type { RoomSearchResponse } from '@wandelgang/shared';
import { Segmented, type SegmentedOption } from '../../components/ui/Controls.tsx';
import { ICON_SIZE } from '../../components/ui/iconSizes.ts';
import { EmptyState, InlineError, LoadingSkeleton, ScreenToolbar, SearchField, SectionHeading } from '../../components/ui/Primitives.tsx';
import { ScrollFadeList } from '../../components/ui/ScrollFadeList.tsx';
import { fetchBuildings, searchRooms } from '../../lib/apiClient.ts';
import { useApiQuery } from '../../lib/useApiQuery.ts';
import { usePreferencesStore } from '../../store/preferencesStore.ts';
import { BuildingDetailView } from './BuildingDetailView.tsx';
import { BuildingRow, PinnedBuildingCard } from './BuildingList.tsx';
import { CampusMap } from './CampusMap.tsx';

type RoomfinderMode = 'list' | 'map';

export function RoomfinderView({ initialQuery }: { initialQuery: string }) {
  const buildingsQuery = useApiQuery(fetchBuildings, 'rooms-buildings');
  const favoriteBuildingIds = usePreferencesStore((s) => s.favoriteBuildingIds);
  const toggleFavoriteBuilding = usePreferencesStore((s) => s.toggleFavoriteBuilding);

  const [mode, setMode] = useState<RoomfinderMode>('list');
  const [searchText, setSearchText] = useState<string>(initialQuery);
  const [selectedBuildingId, setSelectedBuildingId] = useState<string | null>(null);
  const [selectedFloorId, setSelectedFloorId] = useState<string | null>(null);
  const [highlightRoomId, setHighlightRoomId] = useState<string | null>(null);
  const [searchResult, setSearchResult] = useState<RoomSearchResponse | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);

  useEffect(() => {
    if (initialQuery.trim().length > 0) {
      setSearchText(initialQuery);
      setSelectedBuildingId(null);
      setSelectedFloorId(null);
      setHighlightRoomId(null);
    }
  }, [initialQuery]);

  useEffect(() => {
    const trimmed = searchText.trim();
    if (trimmed.length === 0) {
      setSearchResult(null);
      setSearchError(null);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void searchRooms(trimmed, controller.signal).then((res) => {
        if (controller.signal.aborted) return;
        if (res.ok) {
          setSearchResult(res.data);
          setSearchError(null);
        } else if (res.error !== 'aborted') {
          setSearchError(res.error);
        }
      });
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchText]);

  const sortedBuildings = useMemo(() => {
    const list = buildingsQuery.data?.buildings ?? [];
    const favSet = new Set(favoriteBuildingIds);
    return [...list].sort((a, b) => {
      const fa = favSet.has(a.id) ? 0 : 1;
      const fb = favSet.has(b.id) ? 0 : 1;
      return fa !== fb ? fa - fb : a.title.localeCompare(b.title);
    });
  }, [buildingsQuery.data?.buildings, favoriteBuildingIds]);

  const isSearching = searchText.trim().length > 0;

  const mapBuildings = useMemo(() => {
    if (isSearching && searchResult && searchResult.buildings.length > 0) {
      return searchResult.buildings;
    }
    return sortedBuildings;
  }, [isSearching, searchResult, sortedBuildings]);

  // In campus-map mode the selected building moves out of the alphabetical list into a pinned card at the top.
  const pinnedMapBuilding = useMemo(
    () => (selectedBuildingId ? (mapBuildings.find((building) => building.id === selectedBuildingId) ?? null) : null),
    [mapBuildings, selectedBuildingId]
  );
  const remainingMapBuildings = useMemo(
    () => mapBuildings.filter((building) => building.id !== pinnedMapBuilding?.id),
    [mapBuildings, pinnedMapBuilding]
  );

  // Mobile shows one pane at a time: list rows open the detail, while map-mode selection stays on the map.
  const detailOpenOnMobile = mode === 'list' && selectedBuildingId !== null;

  // Desktop split-pane always shows a live building on the right (selected, or first search/list hit).
  const desktopPreviewBuildingId =
    selectedBuildingId ?? searchResult?.buildings[0]?.id ?? searchResult?.rooms[0]?.buildingPartId ?? sortedBuildings[0]?.id ?? null;

  const modeOptions: SegmentedOption<RoomfinderMode>[] = [
    { value: 'list', label: t`List`, icon: <List size={ICON_SIZE.xs} aria-hidden="true" /> },
    { value: 'map', label: t`Campus map`, icon: <MapIcon size={ICON_SIZE.xs} aria-hidden="true" /> },
  ];

  function selectBuilding(id: string) {
    setSelectedBuildingId(id);
    setSelectedFloorId(null);
    setHighlightRoomId(null);
  }

  function selectRoomHit(buildingPartId: string, floorId: string, roomId: string) {
    setSelectedBuildingId(buildingPartId);
    setSelectedFloorId(floorId);
    setHighlightRoomId(roomId);
  }

  return (
    <div className="motion-panel flex min-h-0 flex-1 flex-col">
      {/* Flush 44px screen header */}
      <header className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--surface-raised)] px-4 md:px-6">
        <h1 className="min-w-0 type-heading truncate text-[var(--text-strong)]">{t`Roomfinder`}</h1>
      </header>

      {/* View switcher in its own white bar below the title, as on the other tabbed screens */}
      <ScreenToolbar>
        <Segmented options={modeOptions} value={mode} onChange={setMode} size="sm" ariaLabel={t`Roomfinder view mode`} />
      </ScreenToolbar>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row lg:overflow-hidden">
        {/* Left master pane: search + results / buildings OR interactive campus map */}
        <aside
          className={`flex min-h-0 w-full flex-col border-r border-[var(--border-subtle)] bg-[var(--surface)] lg:w-96 lg:shrink-0 xl:w-104 ${
            detailOpenOnMobile ? 'hidden lg:flex' : 'flex flex-1 lg:flex-none'
          }`}
        >
          <div className="shrink-0 border-b border-[var(--border-subtle)] bg-[var(--surface-raised)] px-3 py-2">
            <SearchField
              value={searchText}
              onChange={setSearchText}
              placeholder={t`Search rooms, buildings, or streets`}
              ariaLabel={t`Search LMU rooms and buildings`}
            />
          </div>

          <ScrollFadeList key={mode} className="flex-1 overflow-y-auto p-3">
            <div className="motion-tab flex flex-col gap-4">
              {searchError && <InlineError message={t`Room search could not be completed.`} />}
              {buildingsQuery.error && <InlineError message={t`Building index could not be loaded.`} onRetry={buildingsQuery.reload} />}
              {buildingsQuery.showSpinner && !buildingsQuery.data && <LoadingSkeleton rows={4} />}

              {mode === 'map' && mapBuildings.length > 0 && (
                <>
                  <CampusMap buildings={mapBuildings} selectedBuildingId={selectedBuildingId} onSelectBuilding={selectBuilding} />

                  <section className="flex flex-col gap-2">
                    <SectionHeading>{isSearching && searchResult ? t`Matching buildings` : t`Buildings`}</SectionHeading>
                    {pinnedMapBuilding && (
                      <PinnedBuildingCard
                        building={pinnedMapBuilding}
                        isFav={favoriteBuildingIds.includes(pinnedMapBuilding.id)}
                        onToggleFav={() => toggleFavoriteBuilding(pinnedMapBuilding.id)}
                        onShowFloors={() => {
                          selectBuilding(pinnedMapBuilding.id);
                          setMode('list');
                        }}
                      />
                    )}
                    {remainingMapBuildings.map((building) => (
                      <BuildingRow
                        key={building.id}
                        building={building}
                        selected={building.id === selectedBuildingId}
                        isFav={favoriteBuildingIds.includes(building.id)}
                        onSelect={() => selectBuilding(building.id)}
                        onToggleFav={() => toggleFavoriteBuilding(building.id)}
                      />
                    ))}
                  </section>
                </>
              )}

              {mode === 'list' && isSearching && searchResult && (
                <>
                  {searchResult.buildings.length > 0 && (
                    <section className="flex flex-col gap-2">
                      <SectionHeading>{t`Matching buildings`}</SectionHeading>
                      {searchResult.buildings.map((building) => (
                        <BuildingRow
                          key={building.id}
                          building={building}
                          selected={building.id === desktopPreviewBuildingId}
                          isFav={favoriteBuildingIds.includes(building.id)}
                          onSelect={() => selectBuilding(building.id)}
                          onToggleFav={() => toggleFavoriteBuilding(building.id)}
                        />
                      ))}
                    </section>
                  )}

                  {searchResult.rooms.length > 0 && (
                    <section className="flex flex-col gap-2">
                      <SectionHeading>{t`Matching rooms`}</SectionHeading>
                      {searchResult.rooms.map((room) => (
                        <div
                          key={room.id}
                          className="motion-row flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-3"
                        >
                          <button
                            type="button"
                            onClick={() => selectRoomHit(room.buildingPartId, room.floorId, room.id)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <span className="type-code text-[var(--text-strong)]">{room.name}</span>
                            <p className="mt-0.5 truncate type-caption text-[var(--text-muted)]">
                              {room.buildingTitle} · {room.floorName}
                            </p>
                          </button>
                          <a
                            href={room.roomfinderUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="motion-press inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-[var(--border-control)] bg-[var(--surface)] px-2 type-label text-[var(--accent-text)] hover:bg-[var(--hover)]"
                          >
                            <ExternalLink size={ICON_SIZE.xs} aria-hidden="true" />
                            <span>{t`Floor plan`}</span>
                          </a>
                        </div>
                      ))}
                    </section>
                  )}

                  {searchResult.rooms.length === 0 && searchResult.buildings.length === 0 && (
                    <EmptyState
                      icon={<Building2 size={ICON_SIZE.md} aria-hidden="true" />}
                      message={t`No buildings or rooms match this search query.`}
                      actionLabel={t`Clear search`}
                      onAction={() => setSearchText('')}
                    />
                  )}
                </>
              )}

              {mode === 'list' && !isSearching && sortedBuildings.length > 0 && (
                <section className="flex flex-col gap-2">
                  <SectionHeading>{t`Buildings`}</SectionHeading>
                  {sortedBuildings.map((building) => (
                    <BuildingRow
                      key={building.id}
                      building={building}
                      selected={building.id === desktopPreviewBuildingId}
                      isFav={favoriteBuildingIds.includes(building.id)}
                      onSelect={() => selectBuilding(building.id)}
                      onToggleFav={() => toggleFavoriteBuilding(building.id)}
                    />
                  ))}
                </section>
              )}
            </div>
          </ScrollFadeList>
        </aside>

        {/* Right detail pane: always visible on desktop, shown on mobile when selectedBuildingId is active */}
        <section className={`min-h-0 min-w-0 flex-1 flex-col ${detailOpenOnMobile ? 'flex' : 'hidden lg:flex'}`}>
          <ScrollFadeList className="flex-1 overflow-y-auto p-4 md:p-6">
            {desktopPreviewBuildingId ? (
              <BuildingDetailView
                key={`${desktopPreviewBuildingId}:${selectedFloorId ?? ''}:${highlightRoomId ?? ''}`}
                buildingId={desktopPreviewBuildingId}
                initialFloorId={selectedFloorId}
                highlightRoomId={highlightRoomId}
                onBack={() => setSelectedBuildingId(null)}
                showBackButton={selectedBuildingId !== null}
              />
            ) : (
              <EmptyState
                icon={<Building2 size={ICON_SIZE.md} aria-hidden="true" />}
                message={t`Search LMU buildings, lecture halls, and rooms.`}
              />
            )}
          </ScrollFadeList>
        </section>
      </div>
    </div>
  );
}
