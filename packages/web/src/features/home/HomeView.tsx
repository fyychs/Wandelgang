/**
 * Today at LMU home dashboard: first-visit welcome card, full-width responsive desktop bento layout + mobile stack with quick
 * Roomfinder search, active semester card, open UB libraries summary, campus highlights, and today's Mensa grid.
 */
import { useMemo, useState } from 'react';
import { plural, t } from '@lingui/core/macro';
import { BookOpen, CalendarDays, ChevronRight, UtensilsCrossed } from 'lucide-react';
import {
  computeSemesterOverview,
  evaluateOpeningStatus,
  libraryGroupOf,
  filterDishes,
  formatDishPrice,
  isoDateInBerlin,
  isUpcomingScreening,
  sortCanteensWithFavorites,
} from '@wandelgang/shared';
import { Button } from '../../components/ui/Controls.tsx';
import { ICON_SIZE } from '../../components/ui/iconSizes.ts';
import { SearchField, SectionHeading, StatusBadge } from '../../components/ui/Primitives.tsx';
import { ScrollFadeList } from '../../components/ui/ScrollFadeList.tsx';
import { pickLocalized, useActiveLanguage } from '../../i18n/index.ts';
import { fetchCampus, fetchLibraries, fetchMensa, fetchTimeline } from '../../lib/apiClient.ts';
import { isRoomfinderEnabled } from '../../lib/features.ts';
import type { RouteId } from '../../lib/router.ts';
import { useApiQuery } from '../../lib/useApiQuery.ts';
import { usePreferencesStore } from '../../store/preferencesStore.ts';
import { LegalLinksNote } from './LegalLinksNote.tsx';
import { WelcomeNotice } from './WelcomeNotice.tsx';

export function HomeView({ onNavigate }: { onNavigate: (route: RouteId, query?: string) => void }) {
  const locale = useActiveLanguage();
  const [quickRoomQuery, setQuickRoomQuery] = useState<string>('');

  const mensaQuery = useApiQuery(fetchMensa, 'home-mensa');
  const librariesQuery = useApiQuery(fetchLibraries, 'home-libraries');
  const timelineQuery = useApiQuery(fetchTimeline, 'home-timeline');
  const campusQuery = useApiQuery(fetchCampus, 'home-campus');

  const favoriteCanteenIds = usePreferencesStore((s) => s.favoriteCanteenIds);
  const dietFilter = usePreferencesStore((s) => s.dietFilter);
  const excludedAllergens = usePreferencesStore((s) => s.excludedAllergens);
  const priceGroup = usePreferencesStore((s) => s.priceGroup);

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

  const previewDishes = useMemo(() => {
    if (!featuredCanteen) return [];
    const menu = featuredCanteen.menus.find((m) => m.date >= todayIso) ?? featuredCanteen.menus[0];
    if (!menu) return [];
    return filterDishes(menu.dishes, { diet: dietFilter, excludedAllergens, query: '' }).slice(0, 6);
  }, [featuredCanteen, todayIso, dietFilter, excludedAllergens]);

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
      <header className="flex h-11 shrink-0 items-center justify-between gap-4 border-b border-[var(--border-subtle)] bg-[var(--surface-raised)] px-4 md:px-6">
        <h1 className="type-heading truncate text-[var(--text-strong)]">{t`Today at LMU`}</h1>
      </header>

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
                placeholder={t`Search rooms, buildings, or streets`}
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
              className="motion-press flex flex-col justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-4 text-left shadow-sm hover:border-[var(--accent-border)]"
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
                    <StatusBadge
                      tone={semesterOverview.isLecturePeriod ? 'success' : 'info'}
                      label={semesterOverview.isLecturePeriod ? t`Lecture period` : t`Semester break`}
                    />
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface)]">
                    <div
                      className="motion-progress h-full rounded-full bg-[var(--accent)]"
                      style={{ width: `${semesterOverview.progressPercent}%` }}
                    />
                  </div>
                  <p className="type-caption tabular-nums text-[var(--text-muted)]">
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
              className="motion-press flex flex-col justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-4 text-left shadow-sm hover:border-[var(--accent-border)]"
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
                  {totalLibraryCount > 0 && (
                    <StatusBadge tone={openLibraryCount > 0 ? 'success' : 'info'} label={openLibraryCount > 0 ? t`Open now` : t`Closed`} />
                  )}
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
              className="motion-press flex flex-col justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-4 text-left shadow-sm hover:border-[var(--accent-border)] md:col-span-2 xl:col-span-1"
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="type-label text-[var(--text-muted)]">{t`Campus highlights`}</span>
                <ChevronRight size={ICON_SIZE.sm} aria-hidden="true" className="text-[var(--text-muted)]" />
              </div>

              <div className="flex flex-col gap-2">
                {latestScreening && (
                  <div className="min-w-0">
                    <p className="type-caption text-[var(--text-muted)]">{latestScreening.cinemaName}</p>
                    <p className="truncate type-body-medium text-[var(--text-strong)]">{latestScreening.title}</p>
                  </div>
                )}
                {latestNews && (
                  <div className="min-w-0 border-t border-[var(--border-subtle)] pt-2">
                    <p className="type-caption text-[var(--text-muted)]">{t`LMU Newsroom`}</p>
                    <p className="truncate type-body-medium text-[var(--text-strong)]">
                      {isEnglish && latestNews.titleEn ? latestNews.titleEn : latestNews.title}
                    </p>
                  </div>
                )}
                {!latestScreening && !latestNews && <p className="type-body text-[var(--text-muted)]">{t`Explore campus`}</p>}
              </div>
            </button>
          </div>

          {/* Full-width Mensa today preview grid */}
          <section className="flex flex-col gap-3">
            <SectionHeading
              action={
                <Button variant="accent" size="sm" onClick={() => onNavigate('mensa')}>
                  <span>{t`Full menu`}</span>
                  <ChevronRight size={ICON_SIZE.xs} aria-hidden="true" />
                </Button>
              }
            >
              {featuredCanteen ? featuredCanteen.name : t`Mensa`}
            </SectionHeading>

            {previewDishes.length > 0 ? (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {previewDishes.map((dish) => {
                  const title = isEnglish && dish.titleEn ? dish.titleEn : dish.title;
                  const category = isEnglish && dish.categoryEn ? dish.categoryEn : dish.category;
                  const price = formatDishPrice(dish.prices[priceGroup], locale === 'pseudo' ? 'en' : locale);
                  return (
                    <article
                      key={dish.id}
                      className="flex flex-col justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-4 shadow-sm"
                    >
                      <div>
                        {category && <p className="type-caption text-[var(--text-muted)]">{category}</p>}
                        <p className="mt-0.5 type-body-medium text-[var(--text-strong)]">{title}</p>
                      </div>
                      {price && <p className="type-label tabular-nums text-[var(--accent-text)]">{price}</p>}
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-4 text-[var(--text-muted)]">
                <UtensilsCrossed size={ICON_SIZE.sm} aria-hidden="true" />
                <span className="type-body">{t`Open Mensa to browse menus and select favorite canteens.`}</span>
              </div>
            )}
          </section>
        </div>
      </ScrollFadeList>
    </div>
  );
}
