/**
 * Today at LMU home dashboard: first-visit welcome card, full-width responsive desktop bento layout + mobile stack with quick
 * Roomfinder search, active semester card, open UB libraries summary, campus highlights, and the Mensa preview (MensaPreview.tsx).
 */
import { useMemo, useState } from 'react';
import { plural, t } from '@lingui/core/macro';
import { BookOpen, CalendarDays, ChevronRight, Clock } from 'lucide-react';
import {
  computeSemesterOverview,
  evaluateOpeningStatus,
  libraryGroupOf,
  isoDateInBerlin,
  isUpcomingScreening,
  sortCanteensWithFavorites,
} from '@wandelgang/shared';
import { CARD } from '../../components/ui/card.ts';
import { ICON_SIZE } from '../../components/ui/iconSizes.ts';
import { SearchField, StatusBadge } from '../../components/ui/Primitives.tsx';
import { ScrollFadeList } from '../../components/ui/ScrollFadeList.tsx';
import { pickLocalized, useActiveLanguage } from '../../i18n/index.ts';
import { fetchCampus, fetchLibraries, fetchMensa, fetchTimeline } from '../../lib/apiClient.ts';
import { isRoomfinderEnabled } from '../../lib/features.ts';
import type { RouteId } from '../../lib/router.ts';
import { useApiQuery } from '../../lib/useApiQuery.ts';
import { usePreferencesStore } from '../../store/preferencesStore.ts';
import { LegalLinksNote } from './LegalLinksNote.tsx';
import { ScreenHeader } from '../../components/ui/ScreenHeader.tsx';
import { WelcomeNotice } from './WelcomeNotice.tsx';
import { MensaPreview } from './MensaPreview.tsx';
import { SemesterPhaseBadge } from '../timeline/SemesterPhaseBadge.tsx';

export function HomeView({ onNavigate }: { onNavigate: (route: RouteId, query?: string) => void }) {
  const locale = useActiveLanguage();
  const [quickRoomQuery, setQuickRoomQuery] = useState<string>('');

  const mensaQuery = useApiQuery(fetchMensa, 'home-mensa');
  const librariesQuery = useApiQuery(fetchLibraries, 'home-libraries');
  const timelineQuery = useApiQuery(fetchTimeline, 'home-timeline');
  const campusQuery = useApiQuery(fetchCampus, 'home-campus');

  const favoriteCanteenIds = usePreferencesStore((s) => s.favoriteCanteenIds);

  const now = useMemo(() => new Date(), []);
  const todayIso = useMemo(() => isoDateInBerlin(now), [now]);

  const semesterOverview = useMemo(() => {
    if (!timelineQuery.data) return null;
    return computeSemesterOverview(timelineQuery.data.semesters, timelineQuery.data.events, todayIso);
  }, [timelineQuery.data, todayIso]);

  const featuredCanteen = useMemo(() => {
    const canteens = mensaQuery.data?.canteens ?? [];
    if (canteens.length === 0) return null;
    return sortCanteensWithFavorites(canteens, favoriteCanteenIds)[0] ?? null;
  }, [mensaQuery.data?.canteens, favoriteCanteenIds]);

  // Libraries and learning centers are counted apart, as the Libraries screen shows them in two tabs
  const libraryCounts = useMemo(() => {
    const counts = { libraries: { open: 0, total: 0 }, learning_centers: { open: 0, total: 0 } };
    for (const lib of librariesQuery.data?.libraries ?? []) {
      const group = counts[libraryGroupOf(lib.category)];
      group.total += 1;
      if (evaluateOpeningStatus(lib.openingHours, now).state !== 'closed') group.open += 1;
    }
    return counts;
  }, [librariesQuery.data?.libraries, now]);

  const openLibraryCount = libraryCounts.libraries.open;
  const totalLibraryCount = libraryCounts.libraries.total;
  const openLearningCount = libraryCounts.learning_centers.open;
  const totalLearningCount = libraryCounts.learning_centers.total;
  const isEnglish = !locale.startsWith('de');
  const latestScreening = campusQuery.data?.screenings.find((screening) => isUpcomingScreening(screening));
  const latestNews = campusQuery.data?.news[0];

  return (
    <div className="motion-panel flex min-h-0 flex-1 flex-col">
      {/* Desktop flush header strip (44px, matching sidebar header) */}
      <ScreenHeader title={t`Today at LMU`} />

      <ScrollFadeList className="flex-1 overflow-y-auto p-4 md:p-6">
        <div className="flex flex-col gap-6">
          <WelcomeNotice />
          <LegalLinksNote />

          {/* Quick Roomfinder jump, gone with the room search (ROOMFINDER_ENABLED) */}
          {isRoomfinderEnabled() && (
            <section aria-label={t`Quick room search`}>
              <SearchField
                value={quickRoomQuery}
                onChange={setQuickRoomQuery}
                placeholder={t`Search rooms, buildings, streets`}
                ariaLabel={t`Quick room search`}
                onSubmit={() => {
                  if (quickRoomQuery.trim().length > 0) {
                    onNavigate('rooms', quickRoomQuery.trim());
                  }
                }}
              />
            </section>
          )}

          {/* Top responsive 3-column bento row */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {/* Semester card */}
            <button
              type="button"
              onClick={() => onNavigate('timeline')}
              className={`motion-press flex flex-col justify-between gap-3 ${CARD} p-4 text-left hover:border-[var(--accent-border)]`}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="flex items-center gap-2 type-label text-[var(--text-muted)]">
                  <CalendarDays size={ICON_SIZE.sm} aria-hidden="true" />
                  <span>{t`Semester dates`}</span>
                </span>
                <ChevronRight size={ICON_SIZE.sm} aria-hidden="true" className="text-[var(--text-muted)]" />
              </div>

              {semesterOverview?.activeSemester ? (
                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="type-title text-[var(--text-strong)]">{pickLocalized(semesterOverview.activeSemester.label, locale)}</p>
                    <SemesterPhaseBadge overview={semesterOverview} />
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface)]">
                    <div
                      className="motion-progress h-full rounded-full bg-[var(--accent)]"
                      style={{ width: `${semesterOverview.progressPercent}%` }}
                    />
                  </div>
                  <p className="type-description tabular-nums text-[var(--text-muted)]">
                    {t`${semesterOverview.progressPercent}% completed`} ·{' '}
                    {plural(semesterOverview.daysRemainingInSemester, { one: '# day remaining', other: '# days remaining' })}
                  </p>
                </div>
              ) : (
                <p className="type-body text-[var(--text-muted)]">{t`View current lecture periods and deadlines.`}</p>
              )}
            </button>

            {/* Libraries card */}
            <button
              type="button"
              onClick={() => onNavigate('libraries')}
              className={`motion-press flex flex-col justify-between gap-3 ${CARD} p-4 text-left hover:border-[var(--accent-border)]`}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="flex items-center gap-2 type-label text-[var(--text-muted)]">
                  <BookOpen size={ICON_SIZE.sm} aria-hidden="true" />
                  <span>{t`Libraries`}</span>
                </span>
                <ChevronRight size={ICON_SIZE.sm} aria-hidden="true" className="text-[var(--text-muted)]" />
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="type-title tabular-nums text-[var(--text-strong)]">
                    {totalLibraryCount > 0
                      ? plural(totalLibraryCount, {
                          one: `${openLibraryCount} of # library open`,
                          other: `${openLibraryCount} of # libraries open`,
                        })
                      : t`University Library`}
                  </p>
                  {totalLibraryCount > 0 &&
                    (openLibraryCount > 0 ? (
                      <StatusBadge tone="success" label={t`Open now`} />
                    ) : (
                      <StatusBadge tone="danger" label={t`Closed`} icon={<Clock size={ICON_SIZE.xs} aria-hidden="true" />} />
                    ))}
                </div>
                <p className="type-body tabular-nums text-[var(--text-muted)]">
                  {totalLearningCount > 0
                    ? plural(totalLearningCount, {
                        one: `${openLearningCount} of # learning center open`,
                        other: `${openLearningCount} of # learning centers open`,
                      })
                    : t`Check regular opening hours and book study seats across UB LMU locations.`}
                </p>
              </div>
            </button>

            {/* Campus highlights card */}
            <button
              type="button"
              onClick={() => onNavigate('campus')}
              className={`motion-press flex flex-col justify-between gap-3 ${CARD} p-4 text-left hover:border-[var(--accent-border)] md:col-span-2 xl:col-span-1`}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="type-label text-[var(--text-muted)]">{t`Campus highlights`}</span>
                <ChevronRight size={ICON_SIZE.sm} aria-hidden="true" className="text-[var(--text-muted)]" />
              </div>

              <div className="flex flex-col gap-2">
                {latestScreening && (
                  <div className="min-w-0">
                    <p className="type-description text-[var(--text-muted)]">{latestScreening.cinemaName}</p>
                    <p className="truncate type-body-medium text-[var(--text-strong)]">{latestScreening.title}</p>
                  </div>
                )}
                {latestNews && (
                  <div className="min-w-0 border-t border-[var(--border)] pt-2">
                    <p className="type-description text-[var(--text-muted)]">{t`LMU Newsroom`}</p>
                    <p className="truncate type-body-medium text-[var(--text-strong)]">
                      {isEnglish && latestNews.titleEn ? latestNews.titleEn : latestNews.title}
                    </p>
                  </div>
                )}
                {!latestScreening && !latestNews && <p className="type-body text-[var(--text-muted)]">{t`Explore campus`}</p>}
              </div>
            </button>
          </div>

          <MensaPreview canteen={featuredCanteen} todayIso={todayIso} onOpen={() => onNavigate('mensa')} />
        </div>
      </ScrollFadeList>
    </div>
  );
}
