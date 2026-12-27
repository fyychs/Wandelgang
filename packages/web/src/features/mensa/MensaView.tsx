/**
 * Mensa & Studentenwerk dining screen supporting all 32 Studentenwerk München locations,
 * desktop split-pane master-detail layout with searchable canteen rail, multi-column dish grid,
 * and mobile horizontal canteen switcher.
 */
import { useMemo, useState } from 'react';
import { t } from '@lingui/core/macro';
import { Clock, MapPin, Star, UtensilsCrossed } from 'lucide-react';
import {
  evaluateOpeningStatus,
  filterDishes,
  isoDateInBerlin,
  normalizeSearchText,
  sortCanteensWithFavorites,
  type CanteenWithMenus,
  type DietFilter,
} from '@wandelgang/shared';
import { CARD } from '../../components/ui/card.ts';
import { Button, Segmented, type SegmentedOption } from '../../components/ui/Controls.tsx';
import { ICON_SIZE } from '../../components/ui/iconSizes.ts';
import { EmptyState, InlineError, LoadingSkeleton, SearchField, SectionHeading, StatusBadge } from '../../components/ui/Primitives.tsx';
import { ScrollFadeList } from '../../components/ui/ScrollFadeList.tsx';
import { formatIsoDate, formatTimestamp, useActiveLanguage } from '../../i18n/index.ts';
import { fetchMensa } from '../../lib/apiClient.ts';
import { useApiQuery } from '../../lib/useApiQuery.ts';
import { usePreferencesStore } from '../../store/preferencesStore.ts';
import { DishRow } from './DishRow.tsx';
import { ScreenHeader } from '../../components/ui/ScreenHeader.tsx';
import { canteenTypeLabel, closedDayText, dietFilterLabel, priceGroupLabel } from './mensaLabels.ts';

function pickInitialDate(canteen: CanteenWithMenus | undefined, todayIso: string): string {
  if (!canteen || canteen.menus.length === 0) return todayIso;
  const exactOrNext = canteen.menus.find((m) => m.date >= todayIso);
  return exactOrNext?.date ?? canteen.menus[0]?.date ?? todayIso;
}

function OpeningStatusPill({ canteen, now }: { canteen: CanteenWithMenus; now: Date }) {
  const status = evaluateOpeningStatus(canteen.openingHours, now);
  if (status.state === 'open') {
    const closes = status.closesAt ?? '';
    return <StatusBadge tone="success" label={t`Open until ${closes}`} />;
  }
  if (status.state === 'closing_soon') {
    const closes = status.closesAt ?? '';
    return <StatusBadge tone="warning" label={t`Closing at ${closes}`} icon={<Clock size={ICON_SIZE.xs} aria-hidden="true" />} />;
  }
  if (status.opensAt) {
    const opens = status.opensAt;
    return <StatusBadge tone="info" label={t`Opens at ${opens}`} icon={<Clock size={ICON_SIZE.xs} aria-hidden="true" />} />;
  }
  return <StatusBadge tone="danger" label={t`Closed`} icon={<Clock size={ICON_SIZE.xs} aria-hidden="true" />} />;
}

export function MensaView() {
  const locale = useActiveLanguage();
  const query = useApiQuery(fetchMensa, 'mensa');
  const favoriteCanteenIds = usePreferencesStore((s) => s.favoriteCanteenIds);
  const toggleFavoriteCanteen = usePreferencesStore((s) => s.toggleFavoriteCanteen);
  const priceGroup = usePreferencesStore((s) => s.priceGroup);
  const dietFilter = usePreferencesStore((s) => s.dietFilter);
  const setDietFilter = usePreferencesStore((s) => s.setDietFilter);
  const excludedAllergens = usePreferencesStore((s) => s.excludedAllergens);

  const [canteenSearch, setCanteenSearch] = useState<string>('');
  const [selectedCanteenId, setSelectedCanteenId] = useState<string>('');
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [dishSearch, setDishSearch] = useState<string>('');

  const now = useMemo(() => new Date(), []);
  const todayIso = useMemo(() => isoDateInBerlin(now), [now]);

  const sortedCanteens = useMemo(
    () => sortCanteensWithFavorites(query.data?.canteens ?? [], favoriteCanteenIds),
    [query.data?.canteens, favoriteCanteenIds]
  );

  const filteredCanteens = useMemo(() => {
    const norm = normalizeSearchText(canteenSearch);
    if (!norm) return sortedCanteens;
    return sortedCanteens.filter((c) => normalizeSearchText(`${c.name} ${c.area} ${c.address} ${c.type}`).includes(norm));
  }, [sortedCanteens, canteenSearch]);

  const activeCanteen = useMemo(() => {
    if (sortedCanteens.length === 0) return undefined;
    return (
      filteredCanteens.find((c) => c.id === selectedCanteenId) ??
      sortedCanteens.find((c) => c.id === selectedCanteenId) ??
      filteredCanteens[0] ??
      sortedCanteens[0]
    );
  }, [sortedCanteens, filteredCanteens, selectedCanteenId]);

  const activeDate = useMemo(() => {
    if (!activeCanteen) return todayIso;
    if (activeCanteen.menus.some((m) => m.date === selectedDate)) return selectedDate;
    return pickInitialDate(activeCanteen, todayIso);
  }, [activeCanteen, selectedDate, todayIso]);

  const activeMenu = useMemo(() => activeCanteen?.menus.find((m) => m.date === activeDate), [activeCanteen, activeDate]);

  const visibleDishes = useMemo(
    () =>
      filterDishes(activeMenu?.dishes ?? [], {
        diet: dietFilter,
        excludedAllergens,
        query: dishSearch,
      }),
    [activeMenu?.dishes, dietFilter, excludedAllergens, dishSearch]
  );

  const dietOptions: SegmentedOption<DietFilter>[] = [
    { value: 'all', label: dietFilterLabel('all') },
    { value: 'vegetarian', label: dietFilterLabel('vegetarian') },
    { value: 'vegan', label: dietFilterLabel('vegan') },
  ];

  const selectCanteen = (id: string) => {
    setSelectedCanteenId(id);
    setSelectedDate('');
  };

  return (
    <div className="motion-panel flex min-h-0 flex-1 flex-col">
      {/* Flush 44px screen header */}
      <ScreenHeader title={t`Mensa`}>
        <span>{t`Prices: ${priceGroupLabel(priceGroup)}`}</span>
        {query.data?.updatedAt && <span className="hidden sm:inline">{t`Updated ${formatTimestamp(query.data.updatedAt, locale)}`}</span>}
      </ScreenHeader>

      {query.error && (
        <div className="p-4 md:px-6">
          <InlineError message={t`Menus could not be loaded right now.`} onRetry={query.reload} />
        </div>
      )}
      {query.showSpinner && !query.data && (
        <div className="p-4 md:p-6">
          <LoadingSkeleton rows={4} />
        </div>
      )}

      {sortedCanteens.length > 0 && activeCanteen && (
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row lg:overflow-hidden">
          {/* Single responsive canteen selector: horizontal scrolling strip on mobile, searchable rail on desktop */}
          <aside
            aria-label={t`Canteens`}
            className="flex shrink-0 flex-col border-b border-[var(--border-subtle)] bg-[var(--surface)] lg:w-72 lg:border-b-0 lg:border-r xl:w-80"
          >
            <div className="flex flex-col gap-2 border-b border-[var(--border-subtle)] px-4 py-2 lg:px-3">
              <div className="hidden lg:block">
                <SectionHeading>{t`Canteens`}</SectionHeading>
              </div>
              <SearchField
                value={canteenSearch}
                onChange={setCanteenSearch}
                placeholder={t`Filter canteens`}
                ariaLabel={t`Filter canteens`}
              />
            </div>
            <ScrollFadeList className="flex gap-2 overflow-x-auto px-4 py-2 lg:flex-1 lg:flex-col lg:gap-1 lg:overflow-x-hidden lg:overflow-y-auto lg:p-2">
              {filteredCanteens.map((canteen) => {
                const isSelected = canteen.id === activeCanteen.id;
                const isFav = favoriteCanteenIds.includes(canteen.id);
                return (
                  <button
                    key={canteen.id}
                    type="button"
                    onClick={() => selectCanteen(canteen.id)}
                    className={`motion-press flex shrink-0 items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left lg:w-full lg:flex-col lg:items-stretch lg:gap-1 lg:border-transparent ${
                      isSelected
                        ? 'border-[var(--accent-border)] bg-[var(--accent-subtle)] text-[var(--accent-text)]'
                        : 'border-[var(--border)] bg-[var(--surface-raised)] text-[var(--text-strong)] hover:bg-[var(--hover-on-surface)] lg:bg-transparent'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="whitespace-nowrap type-body-medium lg:truncate">{canteen.name}</span>
                      {isFav && (
                        <>
                          <Star size={ICON_SIZE.xs} aria-hidden="true" className="shrink-0 fill-current" />
                          <span className="sr-only">{t`Favorite`}</span>
                        </>
                      )}
                    </div>
                    <span className="hidden truncate type-description text-[var(--text-muted)] lg:block">
                      {canteenTypeLabel(canteen.type)} · {canteen.area}
                    </span>
                  </button>
                );
              })}
              {filteredCanteens.length === 0 && (
                <p className="px-2 py-3 type-description text-[var(--text-muted)]">{t`No canteens match your filter.`}</p>
              )}
            </ScrollFadeList>
          </aside>

          {/* Right detail workspace */}
          <ScrollFadeList className="flex-1 overflow-y-auto p-4 md:p-6">
            <div className="flex flex-col gap-5">
              {/* Canteen info & weekday tabs */}
              <section className={`flex flex-col gap-3 ${CARD} p-4`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="type-title text-[var(--text-strong)]">{activeCanteen.name}</h2>
                      <OpeningStatusPill canteen={activeCanteen} now={now} />
                    </div>
                    <p className="mt-1 flex items-center gap-2 type-body text-[var(--text-muted)]">
                      <MapPin size={ICON_SIZE.xs} aria-hidden="true" className="shrink-0" />
                      <span>
                        {canteenTypeLabel(activeCanteen.type)} · {activeCanteen.address}
                      </span>
                    </p>
                  </div>

                  <Button
                    variant={favoriteCanteenIds.includes(activeCanteen.id) ? 'active' : 'secondary'}
                    size="md"
                    aria-pressed={favoriteCanteenIds.includes(activeCanteen.id)}
                    aria-label={
                      favoriteCanteenIds.includes(activeCanteen.id) ? t`Remove canteen from favorites` : t`Save canteen as favorite`
                    }
                    icon={
                      <Star
                        size={ICON_SIZE.sm}
                        aria-hidden="true"
                        className={favoriteCanteenIds.includes(activeCanteen.id) ? 'fill-current' : ''}
                      />
                    }
                    onClick={() => toggleFavoriteCanteen(activeCanteen.id)}
                  >
                    {favoriteCanteenIds.includes(activeCanteen.id) ? t`Saved` : t`Favorite`}
                  </Button>
                </div>

                {activeCanteen.menus.length > 0 && (
                  <div
                    className="flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible"
                    role="tablist"
                    aria-label={t`Menu dates`}
                  >
                    {activeCanteen.menus.map((menu) => {
                      const isCurrent = menu.date === activeDate;
                      return (
                        <button
                          key={menu.date}
                          type="button"
                          role="tab"
                          aria-selected={isCurrent}
                          onClick={() => setSelectedDate(menu.date)}
                          className={`motion-press h-9 shrink-0 whitespace-nowrap rounded-md border px-3 type-body-medium ${
                            isCurrent
                              ? 'border-[var(--accent-border)] bg-[var(--accent-subtle)] text-[var(--accent-text)]'
                              : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--hover)]'
                          }`}
                        >
                          {formatIsoDate(menu.date, locale)}
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Toolbar: dietary filter + search */}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <Segmented
                  options={dietOptions}
                  value={dietFilter}
                  onChange={setDietFilter}
                  ariaLabel={t`Dietary preference`}
                  fill="phone"
                />
                <div className="w-full sm:max-w-xs">
                  <SearchField value={dishSearch} onChange={setDishSearch} placeholder={t`Filter dishes`} ariaLabel={t`Filter dishes`} />
                </div>
              </div>

              {/* Multi-column desktop dish grid */}
              <section className="flex flex-col gap-3">
                <SectionHeading>{t`Dishes`}</SectionHeading>
                {activeMenu?.closed ? (
                  <EmptyState
                    icon={<UtensilsCrossed size={ICON_SIZE.xl} aria-hidden="true" />}
                    message={closedDayText(activeMenu.closed, locale)}
                  />
                ) : visibleDishes.length > 0 ? (
                  <div className="grid grid-cols-1 gap-3 xl:grid-cols-2 2xl:grid-cols-3">
                    {visibleDishes.map((dish) => (
                      <DishRow key={dish.id} dish={dish} priceGroup={priceGroup} locale={locale} />
                    ))}
                  </div>
                ) : activeMenu && activeMenu.dishes.length > 0 ? (
                  <EmptyState
                    icon={<UtensilsCrossed size={ICON_SIZE.xl} aria-hidden="true" />}
                    message={t`No dishes match the active dietary or search filters.`}
                    actionLabel={t`Show all dishes`}
                    onAction={() => {
                      setDietFilter('all');
                      setDishSearch('');
                    }}
                  />
                ) : (
                  <EmptyState
                    icon={<UtensilsCrossed size={ICON_SIZE.xl} aria-hidden="true" />}
                    message={t`No menu is published for this canteen on the selected day.`}
                  />
                )}
              </section>
            </div>
          </ScrollFadeList>
        </div>
      )}
    </div>
  );
}
