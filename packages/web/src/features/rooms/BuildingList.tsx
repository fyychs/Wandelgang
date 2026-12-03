/**
 * Roomfinder building presentation shared by list mode and campus-map mode:
 * the compact list row and the pinned selected-building card whose actions sit below name and location.
 */
import { plural, t } from '@lingui/core/macro';
import { Building2, ChevronRight, ExternalLink, MapPin, Star } from 'lucide-react';
import type { BuildingSummary } from '@wandelgang/shared';
import { Button, IconButton } from '../../components/ui/Controls.tsx';
import { ICON_SIZE } from '../../components/ui/iconSizes.ts';

export function BuildingRow({
  building,
  selected,
  isFav,
  onSelect,
  onToggleFav,
}: {
  building: BuildingSummary;
  selected: boolean;
  isFav: boolean;
  onSelect: () => void;
  onToggleFav: () => void;
}) {
  return (
    <div
      className={`motion-row motion-press flex items-center justify-between gap-2 rounded-lg border p-3 ${
        selected
          ? 'border-[var(--accent-border)] bg-[var(--accent-subtle)]'
          : 'border-[var(--border-subtle)] bg-[var(--surface-raised)] hover:border-[var(--border)]'
      }`}
    >
      <button
        type="button"
        onClick={onSelect}
        aria-current={selected ? 'true' : undefined}
        className="flex min-w-0 flex-1 items-center gap-2 text-left"
      >
        <Building2 size={ICON_SIZE.sm} aria-hidden="true" className="shrink-0 text-[var(--accent-text)]" />
        <div className="min-w-0 flex-1">
          <p className="truncate type-body-medium text-[var(--text-strong)]">{building.title}</p>
          <p className="mt-0.5 flex items-center gap-1 truncate type-caption text-[var(--text-muted)]">
            <MapPin size={ICON_SIZE.xs} aria-hidden="true" className="shrink-0" />
            <span className="truncate">
              {building.address} · {plural(building.roomCount, { one: '# room', other: '# rooms' })}
            </span>
          </p>
        </div>
        <ChevronRight size={ICON_SIZE.xs} aria-hidden="true" className="shrink-0 text-[var(--text-muted)] lg:hidden" />
      </button>

      <IconButton
        label={isFav ? t`Remove ${building.title} from favorites` : t`Save ${building.title} as favorite`}
        size="sm"
        active={isFav}
        aria-pressed={isFav}
        onClick={onToggleFav}
      >
        <Star size={ICON_SIZE.sm} aria-hidden="true" className={isFav ? 'fill-current' : ''} />
      </IconButton>
    </div>
  );
}

/**
 * Selected building pinned above the campus-map building list.
 * The name and location wrap instead of truncating, and the two actions sit on their own row below them.
 */
export function PinnedBuildingCard({
  building,
  isFav,
  onToggleFav,
  onShowFloors,
}: {
  building: BuildingSummary;
  isFav: boolean;
  onToggleFav: () => void;
  onShowFloors: () => void;
}) {
  return (
    <div className="rounded-xl border border-[var(--accent-border)] bg-[var(--accent-subtle)] p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="break-words type-body-medium text-[var(--text-strong)]">{building.title}</p>
          <p className="mt-0.5 flex items-start gap-1 type-caption text-[var(--text-muted)]">
            <MapPin size={ICON_SIZE.xs} aria-hidden="true" className="mt-0.5 shrink-0" />
            <span className="break-words">
              {building.address} · {plural(building.roomCount, { one: '# room', other: '# rooms' })}
            </span>
          </p>
        </div>
        <IconButton
          label={isFav ? t`Remove ${building.title} from favorites` : t`Save ${building.title} as favorite`}
          size="sm"
          active={isFav}
          aria-pressed={isFav}
          onClick={onToggleFav}
        >
          <Star size={ICON_SIZE.sm} aria-hidden="true" className={isFav ? 'fill-current' : ''} />
        </IconButton>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button variant="primary" size="sm" onClick={onShowFloors}>
          {t`Show floors`}
        </Button>
        {building.roomfinderUrl && (
          <a
            href={building.roomfinderUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="motion-press inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border-control)] bg-[var(--surface)] px-2.5 type-label text-[var(--accent-text)] hover:bg-[var(--hover)]"
          >
            <ExternalLink size={ICON_SIZE.xs} aria-hidden="true" />
            <span>{t`Official Roomfinder`}</span>
          </a>
        )}
      </div>
    </div>
  );
}
