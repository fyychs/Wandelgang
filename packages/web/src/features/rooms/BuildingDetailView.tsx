/**
 * Roomfinder building detail pane showing address, aliases, OpenStreetMap + verified official
 * LMU Roomfinder links (`bw...`), floor selector tabs, compact-normalized floor room filter,
 * highlighted search room target, and responsive room grid.
 */
import { useMemo, useState } from 'react';
import { t } from '@lingui/core/macro';
import { ArrowLeft, Building2, ExternalLink, MapPin, Star } from 'lucide-react';
import { normalizeCompactSearchText, normalizeSearchText } from '@wandelgang/shared';
import { Button } from '../../components/ui/Controls.tsx';
import { ICON_SIZE } from '../../components/ui/iconSizes.ts';
import { EmptyState, InlineError, LoadingSkeleton, SearchField, SectionHeading } from '../../components/ui/Primitives.tsx';
import { fetchBuildingDetail } from '../../lib/apiClient.ts';
import { useApiQuery } from '../../lib/useApiQuery.ts';
import { usePreferencesStore } from '../../store/preferencesStore.ts';

export function BuildingDetailView({
  buildingId,
  initialFloorId = null,
  highlightRoomId = null,
  onBack,
  showBackButton = true,
}: {
  buildingId: string;
  initialFloorId?: string | null;
  highlightRoomId?: string | null;
  onBack?: () => void;
  showBackButton?: boolean;
}) {
  const query = useApiQuery((signal) => fetchBuildingDetail(buildingId, signal), `building:${buildingId}`);
  const favoriteBuildingIds = usePreferencesStore((s) => s.favoriteBuildingIds);
  const toggleFavoriteBuilding = usePreferencesStore((s) => s.toggleFavoriteBuilding);

  const [selectedFloorId, setSelectedFloorId] = useState<string>(initialFloorId ?? '');
  const [roomFilter, setRoomFilter] = useState<string>('');

  const detail = query.data;
  const isFav = favoriteBuildingIds.includes(buildingId);

  const activeFloor = useMemo(() => {
    if (!detail || detail.floors.length === 0) return undefined;
    return detail.floors.find((f) => f.id === selectedFloorId) ?? detail.floors[0];
  }, [detail, selectedFloorId]);

  const filteredRooms = useMemo(() => {
    if (!activeFloor) return [];
    const norm = normalizeSearchText(roomFilter);
    const compact = normalizeCompactSearchText(roomFilter);
    if (!norm) return activeFloor.rooms;
    return activeFloor.rooms.filter(
      (room) =>
        normalizeSearchText(room.name).includes(norm) || (compact.length > 0 && normalizeCompactSearchText(room.name).includes(compact))
    );
  }, [activeFloor, roomFilter]);

  return (
    <div className="motion-panel flex flex-col gap-5">
      {showBackButton && onBack && (
        <div className="lg:hidden">
          <Button variant="secondary" size="md" icon={<ArrowLeft size={ICON_SIZE.sm} aria-hidden="true" />} onClick={onBack}>
            {t`All buildings`}
          </Button>
        </div>
      )}

      {query.error && <InlineError message={t`Building details could not be loaded.`} onRetry={query.reload} />}
      {query.showSpinner && !detail && <LoadingSkeleton rows={3} />}

      {detail && (
        <>
          <section className="flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-4 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="type-heading text-[var(--text-strong)]">{detail.title}</h2>
                <p className="mt-1 flex items-center gap-2 type-body text-[var(--text-muted)]">
                  <MapPin size={ICON_SIZE.xs} aria-hidden="true" className="shrink-0" />
                  <span>{detail.address}</span>
                </p>
                {detail.aliases.length > 0 && <p className="mt-1 type-caption text-[var(--text-muted)]">{detail.aliases.join(' · ')}</p>}
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  variant={isFav ? 'active' : 'secondary'}
                  size="md"
                  aria-pressed={isFav}
                  aria-label={isFav ? t`Remove building from favorites` : t`Save building as favorite`}
                  icon={<Star size={ICON_SIZE.sm} aria-hidden="true" className={isFav ? 'fill-current' : ''} />}
                  onClick={() => toggleFavoriteBuilding(detail.id)}
                >
                  {isFav ? t`Saved` : t`Favorite`}
                </Button>
                {detail.roomfinderUrl && (
                  <a
                    href={detail.roomfinderUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="motion-press inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--accent-border)] bg-[var(--accent-subtle)] px-3 type-body-medium text-[var(--accent-text)] hover:bg-[var(--accent-muted)]"
                  >
                    <ExternalLink size={ICON_SIZE.xs} aria-hidden="true" />
                    <span>{t`Official Roomfinder`}</span>
                  </a>
                )}
                <a
                  href={`https://www.openstreetmap.org/?mlat=${detail.coordinates.latitude}&mlon=${detail.coordinates.longitude}#map=18/${detail.coordinates.latitude}/${detail.coordinates.longitude}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="motion-press inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--border-control)] bg-[var(--surface-raised)] px-3 type-body-medium text-[var(--accent-text)] hover:bg-[var(--hover)]"
                >
                  <ExternalLink size={ICON_SIZE.xs} aria-hidden="true" />
                  <span>{t`Open map`}</span>
                </a>
              </div>
            </div>
          </section>

          {detail.floors.length > 0 && (
            <section className="flex flex-col gap-2">
              <SectionHeading>{t`Floors`}</SectionHeading>
              <div className="flex flex-wrap gap-2" role="tablist" aria-label={t`Building floors`}>
                {detail.floors.map((floor) => {
                  const selected = floor.id === activeFloor?.id;
                  return (
                    <button
                      key={floor.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => setSelectedFloorId(floor.id)}
                      className={`motion-press h-9 rounded-md border px-3 type-body-medium ${
                        selected
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]'
                          : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--hover)]'
                      }`}
                    >
                      {floor.level} · {floor.name}
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {activeFloor && (
            <section className="flex flex-col gap-3">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <SectionHeading>{t`Rooms on ${activeFloor.name}`}</SectionHeading>
                <div className="w-full sm:max-w-xs">
                  <SearchField
                    value={roomFilter}
                    onChange={setRoomFilter}
                    placeholder={t`Filter rooms on this floor`}
                    ariaLabel={t`Filter rooms on this floor`}
                  />
                </div>
              </div>

              {filteredRooms.length > 0 ? (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                  {filteredRooms.map((room) => {
                    const isHighlighted = highlightRoomId === room.id;
                    return (
                      <a
                        key={room.id}
                        href={room.roomfinderUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`motion-press flex h-11 items-center justify-between gap-2 rounded-lg border px-3 hover:border-[var(--accent-border)] hover:bg-[var(--hover)] ${
                          isHighlighted
                            ? 'border-[var(--accent)] bg-[var(--accent-subtle)]'
                            : 'border-[var(--border-subtle)] bg-[var(--surface-raised)]'
                        }`}
                      >
                        <span className="truncate type-code text-[var(--text-strong)]">{room.name}</span>
                        <ExternalLink size={ICON_SIZE.xs} aria-hidden="true" className="shrink-0 text-[var(--accent-text)]" />
                      </a>
                    );
                  })}
                </div>
              ) : (
                <EmptyState
                  icon={<Building2 size={ICON_SIZE.md} aria-hidden="true" />}
                  message={t`No rooms on this floor match your filter.`}
                  actionLabel={t`Clear filter`}
                  onAction={() => setRoomFilter('')}
                />
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
