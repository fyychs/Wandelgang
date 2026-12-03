/**
 * LMU University Library (UB) locations screen with full-width filter bar and responsive 2-to-3 column
 * desktop card grid showing live Munich opening status, subject areas, facilities, study zones, phone,
 * map link, localized notes, favorites, and seat booking links.
 */
import { useMemo, useState } from 'react';
import { t } from '@lingui/core/macro';
import { AlertCircle, BookOpen, Clock, ExternalLink, LampDesk, MapPin, Phone, Star } from 'lucide-react';
import {
  evaluateOpeningStatus,
  libraryGroupOf,
  normalizeSearchText,
  type Library,
  type LibraryCategory,
  type LibraryGroup,
} from '@wandelgang/shared';
import { IconButton, Segmented, type SegmentedOption } from '../../components/ui/Controls.tsx';
import { ICON_SIZE } from '../../components/ui/iconSizes.ts';
import {
  EmptyState,
  InlineError,
  LoadingSkeleton,
  ScreenToolbar,
  SearchField,
  SectionHeading,
  StatusBadge,
  TagBadge,
} from '../../components/ui/Primitives.tsx';
import { ScrollFadeList } from '../../components/ui/ScrollFadeList.tsx';
import { formatTimestamp, useActiveLanguage } from '../../i18n/index.ts';
import { fetchLibraries } from '../../lib/apiClient.ts';
import { useApiQuery } from '../../lib/useApiQuery.ts';
import { usePreferencesStore } from '../../store/preferencesStore.ts';

type LibraryFilter = 'all' | 'open' | 'favorites';

function categoryLabel(category: LibraryCategory): string {
  switch (category) {
    case 'central':
      return t`Central library`;
    case 'subject':
      return t`Subject library`;
    case 'study_center':
      return t`Learning center`;
  }
}

function LibraryCard({
  library,
  now,
  locale,
  isFav,
  onToggleFav,
}: {
  library: Library;
  now: Date;
  locale: string;
  isFav: boolean;
  onToggleFav: () => void;
}) {
  const status = evaluateOpeningStatus(library.openingHours, now);
  const closes = status.closesAt ?? '';
  const opens = status.opensAt ?? '';
  const isEnglish = !locale.startsWith('de');
  const displayNote = isEnglish && library.noteEn ? library.noteEn : library.note;

  return (
    <article className="motion-row flex flex-col justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-4 shadow-sm">
      <div className="flex flex-col gap-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="type-title text-[var(--text-strong)]">{library.name}</h2>
            <p className="mt-0.5 flex items-center gap-1 type-caption text-[var(--text-muted)]">
              <MapPin size={ICON_SIZE.xs} aria-hidden="true" className="shrink-0" />
              <span className="truncate">
                {categoryLabel(library.category)} · {library.address}
              </span>
            </p>
          </div>
          <IconButton
            label={isFav ? t`Remove ${library.name} from favorites` : t`Save ${library.name} as favorite`}
            size="sm"
            active={isFav}
            aria-pressed={isFav}
            onClick={onToggleFav}
          >
            <Star size={ICON_SIZE.sm} aria-hidden="true" className={isFav ? 'fill-current' : ''} />
          </IconButton>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {status.state === 'open' && <StatusBadge tone="success" label={t`Open until ${closes}`} />}
          {status.state === 'closing_soon' && (
            <StatusBadge tone="warning" label={t`Closing at ${closes}`} icon={<Clock size={ICON_SIZE.xs} aria-hidden="true" />} />
          )}
          {status.state === 'closed' && status.opensAt && (
            <StatusBadge tone="info" label={t`Opens at ${opens}`} icon={<Clock size={ICON_SIZE.xs} aria-hidden="true" />} />
          )}
          {status.state === 'closed' && !status.opensAt && (
            <StatusBadge tone="danger" label={t`Closed`} icon={<Clock size={ICON_SIZE.xs} aria-hidden="true" />} />
          )}
        </div>

        {library.rawHoursText && (
          <p className="flex items-start gap-2 type-body text-[var(--text)]">
            <Clock size={ICON_SIZE.sm} aria-hidden="true" className="mt-0.5 shrink-0 text-[var(--text-muted)]" />
            <span>{library.rawHoursText}</span>
          </p>
        )}

        {library.areas.length > 0 && (
          <ul className="flex flex-col gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-2">
            {library.areas.map((area) => (
              <li key={area.name} className="flex flex-wrap items-baseline justify-between gap-2 type-caption">
                <span className="text-[var(--text-strong)]">{area.name}</span>
                <span className="tabular-nums text-[var(--text-muted)]">{area.hours}</span>
              </li>
            ))}
          </ul>
        )}

        {library.subjectAreas.length > 0 && <p className="type-caption text-[var(--text-muted)]">{library.subjectAreas.join(' · ')}</p>}

        {library.facilities.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {library.facilities.map((facility) => (
              <TagBadge key={facility} tone="neutral">
                {facility}
              </TagBadge>
            ))}
          </div>
        )}

        {displayNote && (
          <p className="flex items-start gap-2 rounded-md border border-[var(--warning-border)] bg-[var(--warning-subtle)] px-3 py-2 type-caption text-[var(--warning-text)]">
            <AlertCircle size={ICON_SIZE.xs} aria-hidden="true" className="mt-0.5 shrink-0" />
            <span>{displayNote}</span>
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-2 border-t border-[var(--border-subtle)] pt-3">
        <a
          href={library.websiteUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="motion-press inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--border-control)] bg-[var(--surface-raised)] px-3 type-body-medium text-[var(--accent-text)] hover:bg-[var(--hover)]"
        >
          <ExternalLink size={ICON_SIZE.xs} aria-hidden="true" />
          <span>{t`UB website`}</span>
        </a>
        {library.reservationUrl && (
          <a
            href={library.reservationUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="motion-press inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--accent-border)] bg-[var(--accent-subtle)] px-3 type-body-medium text-[var(--accent-text)] hover:bg-[var(--accent-muted)]"
          >
            <ExternalLink size={ICON_SIZE.xs} aria-hidden="true" />
            <span>{t`Book study seat`}</span>
          </a>
        )}
        {library.phone && (
          <a
            href={`tel:${library.phone.replace(/\s+/g, '')}`}
            className="motion-press inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--border-control)] bg-[var(--surface-raised)] px-3 type-body-medium text-[var(--text)] hover:bg-[var(--hover)]"
          >
            <Phone size={ICON_SIZE.xs} aria-hidden="true" />
            <span className="tabular-nums">{library.phone}</span>
          </a>
        )}
        {library.coordinates && (
          <a
            href={`https://www.openstreetmap.org/?mlat=${library.coordinates.latitude}&mlon=${library.coordinates.longitude}#map=18/${library.coordinates.latitude}/${library.coordinates.longitude}`}
            target="_blank"
            rel="noopener noreferrer"
            className="motion-press inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--border-control)] bg-[var(--surface-raised)] px-3 type-body-medium text-[var(--text)] hover:bg-[var(--hover)]"
          >
            <MapPin size={ICON_SIZE.xs} aria-hidden="true" />
            <span>{t`Map`}</span>
          </a>
        )}
      </div>
    </article>
  );
}

export function LibrariesView() {
  const locale = useActiveLanguage();
  const query = useApiQuery(fetchLibraries, 'libraries');
  const favoriteLibraryIds = usePreferencesStore((s) => s.favoriteLibraryIds);
  const toggleFavoriteLibrary = usePreferencesStore((s) => s.toggleFavoriteLibrary);

  const [group, setGroup] = useState<LibraryGroup>('libraries');
  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [search, setSearch] = useState<string>('');
  const now = useMemo(() => new Date(), []);

  const visibleLibraries = useMemo(() => {
    const list = query.data?.libraries ?? [];
    const favSet = new Set(favoriteLibraryIds);
    const norm = normalizeSearchText(search);
    return list
      .filter((lib) => {
        if (libraryGroupOf(lib.category) !== group) return false;
        if (filter === 'favorites' && !favSet.has(lib.id)) return false;
        if (filter === 'open') {
          const state = evaluateOpeningStatus(lib.openingHours, now).state;
          if (state === 'closed') return false;
        }
        if (norm.length > 0) {
          const haystack = normalizeSearchText(
            `${lib.name} ${lib.address} ${lib.rawHoursText} ${lib.subjectAreas.join(' ')} ${lib.facilities.join(' ')}`
          );
          if (!haystack.includes(norm)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const fa = favSet.has(a.id) ? 0 : 1;
        const fb = favSet.has(b.id) ? 0 : 1;
        return fa !== fb ? fa - fb : a.name.localeCompare(b.name);
      });
  }, [query.data?.libraries, favoriteLibraryIds, group, filter, search, now]);

  const groupOptions: SegmentedOption<LibraryGroup>[] = [
    { value: 'libraries', label: t`Libraries`, icon: <BookOpen size={ICON_SIZE.xs} aria-hidden="true" /> },
    { value: 'learning_centers', label: t`Learning centers`, icon: <LampDesk size={ICON_SIZE.xs} aria-hidden="true" /> },
  ];

  const filterOptions: SegmentedOption<LibraryFilter>[] = [
    { value: 'all', label: t`All` },
    { value: 'open', label: t`Open now` },
    { value: 'favorites', label: t`Favorites` },
  ];

  return (
    <div className="motion-panel flex min-h-0 flex-1 flex-col">
      <header className="flex h-11 shrink-0 items-center justify-between gap-4 border-b border-[var(--border-subtle)] bg-[var(--surface-raised)] px-4 md:px-6">
        <h1 className="type-heading truncate text-[var(--text-strong)]">{t`Libraries`}</h1>
        {query.data?.updatedAt && (
          <span className="shrink-0 type-caption text-[var(--text-muted)]">
            {t`Updated ${formatTimestamp(query.data.updatedAt, locale)}`}
          </span>
        )}
      </header>

      <ScreenToolbar>
        <Segmented options={groupOptions} value={group} onChange={setGroup} ariaLabel={t`Library groups`} />
      </ScreenToolbar>

      <ScreenToolbar className="justify-between">
        <Segmented options={filterOptions} value={filter} onChange={setFilter} ariaLabel={t`Filter libraries`} />
        <div className="w-full sm:max-w-xs">
          <SearchField value={search} onChange={setSearch} placeholder={t`Search libraries or subjects`} ariaLabel={t`Search libraries`} />
        </div>
      </ScreenToolbar>

      <ScrollFadeList key={`${group}-${filter}`} className="flex-1 overflow-y-auto p-4 md:p-6">
        <div className="flex flex-col gap-5">
          {query.error && <InlineError message={t`Library opening hours could not be loaded.`} onRetry={query.reload} />}
          {query.showSpinner && !query.data && <LoadingSkeleton rows={6} />}

          {query.data && (
            <section key={`${group}-${filter}`} className="motion-tab flex flex-col gap-3">
              <SectionHeading>{group === 'libraries' ? t`Libraries` : t`Learning centers`}</SectionHeading>
              {visibleLibraries.length > 0 ? (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {visibleLibraries.map((lib) => (
                    <LibraryCard
                      key={lib.id}
                      library={lib}
                      now={now}
                      locale={locale}
                      isFav={favoriteLibraryIds.includes(lib.id)}
                      onToggleFav={() => toggleFavoriteLibrary(lib.id)}
                    />
                  ))}
                </div>
              ) : (
                <EmptyState
                  icon={<BookOpen size={ICON_SIZE.md} aria-hidden="true" />}
                  message={t`No libraries match your current filter.`}
                  actionLabel={t`Show all libraries`}
                  onAction={() => {
                    setFilter('all');
                    setSearch('');
                  }}
                />
              )}
            </section>
          )}
        </div>
      </ScrollFadeList>
    </div>
  );
}
