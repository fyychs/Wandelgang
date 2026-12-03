/**
 * Single Mensa dish card displaying localized title/category (using cached LLM DE->EN translations when
 * English is active), dietary badges (icon + word), allergen list, tabular-nums price, and on-demand
 * inline lookup of upcoming dates when the same dish is served across Studentenwerk canteens.
 */
import { useState } from 'react';
import { t } from '@lingui/core/macro';
import { Calendar, Leaf, Wine } from 'lucide-react';
import { formatDishPrice, type Dish, type PriceGroup, type UpcomingDishOccurrence } from '@wandelgang/shared';
import { Button } from '../../components/ui/Controls.tsx';
import { ICON_SIZE } from '../../components/ui/iconSizes.ts';
import { TagBadge } from '../../components/ui/Primitives.tsx';
import { formatIsoDate } from '../../i18n/index.ts';
import { fetchUpcomingDishDates } from '../../lib/apiClient.ts';
import { additiveLabel, allergenLabel, dietLabelText } from './mensaLabels.ts';

export function DishRow({ dish, priceGroup, locale }: { dish: Dish; priceGroup: PriceGroup; locale: string }) {
  const isEnglish = !locale.startsWith('de');
  const displayTitle = isEnglish && dish.titleEn ? dish.titleEn : dish.title;
  const showGermanOriginal = isEnglish && dish.titleEn !== null && dish.titleEn !== dish.title;
  const displayCategory = isEnglish && dish.categoryEn ? dish.categoryEn : dish.category;
  const priceText = formatDishPrice(dish.prices[priceGroup], locale === 'pseudo' ? 'en' : locale);

  const visibleAllergens = dish.allergens.filter((code) => !(code === 'fish' && dish.labels.includes('fish')));

  const [expanded, setExpanded] = useState<boolean>(false);
  const [loadingUpcoming, setLoadingUpcoming] = useState<boolean>(false);
  const [upcoming, setUpcoming] = useState<UpcomingDishOccurrence[] | null>(null);
  const [upcomingError, setUpcomingError] = useState<string | null>(null);

  async function toggleUpcoming(): Promise<void> {
    if (expanded) {
      setExpanded(false);
      return;
    }
    setExpanded(true);
    if (upcoming !== null) return;
    setLoadingUpcoming(true);
    setUpcomingError(null);
    const res = await fetchUpcomingDishDates(dish.title);
    setLoadingUpcoming(false);
    if (res.ok) {
      setUpcoming(res.data.occurrences);
    } else {
      setUpcomingError(res.error);
    }
  }

  return (
    <article className="motion-row flex flex-col justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-4 shadow-sm">
      <div className="min-w-0">
        {/* Category and price share the top line, so the title below gets the card's full width instead of wrapping
            beside a price that can be as wide as "€1.00 + €0.80 / 100g" */}
        {(displayCategory || priceText) && (
          <div className="flex items-baseline justify-between gap-3">
            <p className="min-w-0 truncate type-caption text-[var(--text-muted)]">{displayCategory}</p>
            {priceText && <span className="shrink-0 type-body-medium tabular-nums text-[var(--accent-text)]">{priceText}</span>}
          </div>
        )}
        <h3 className="mt-0.5 type-title text-[var(--text-strong)]">{displayTitle}</h3>
        {showGermanOriginal && <p className="mt-0.5 type-caption text-[var(--text-muted)]">{dish.title}</p>}
      </div>

      <div className="flex min-w-0 flex-col gap-1">
        {dish.labels.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {dish.labels.map((label) => {
              const isPlant = label === 'vegan' || label === 'vegetarian';
              const isAlcohol = label === 'alcohol';
              return (
                <TagBadge
                  key={label}
                  tone={isPlant ? 'accent' : isAlcohol ? 'warning' : 'neutral'}
                  icon={
                    isPlant ? (
                      <Leaf size={ICON_SIZE.xs} aria-hidden="true" />
                    ) : isAlcohol ? (
                      <Wine size={ICON_SIZE.xs} aria-hidden="true" />
                    ) : undefined
                  }
                >
                  {dietLabelText(label)}
                </TagBadge>
              );
            })}
          </div>
        )}

        {visibleAllergens.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="type-caption text-[var(--text-muted)]">{t`Allergens`}</span>
            {visibleAllergens.map((code) => (
              <TagBadge key={code} tone="neutral">
                {allergenLabel(code)}
              </TagBadge>
            ))}
          </div>
        )}

        {dish.additives.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="type-caption text-[var(--text-muted)]">{t`Additives`}</span>
            {dish.additives.map((code) => (
              <TagBadge key={code} tone="muted">
                {additiveLabel(code)}
              </TagBadge>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-col">
        <div className="flex justify-end">
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={expanded}
            icon={<Calendar size={ICON_SIZE.xs} aria-hidden="true" />}
            onClick={() => {
              void toggleUpcoming();
            }}
          >
            {t`Upcoming dates`}
          </Button>
        </div>

        <div className="motion-fold" data-open={expanded ? 'true' : 'false'} aria-hidden={!expanded}>
          <div>
            <div className="mt-3 border-t border-[var(--border-subtle)] pt-3">
              {loadingUpcoming && <p className="type-caption text-[var(--text-muted)]">{t`Checking upcoming menus...`}</p>}
              {upcomingError && (
                <p role="alert" className="type-caption text-[var(--danger-text)]">
                  {t`Upcoming dates could not be loaded.`}
                </p>
              )}
              {upcoming?.length === 0 && (
                <p className="type-caption text-[var(--text-muted)]">{t`No further dates are listed in the current menus.`}</p>
              )}
              {upcoming && upcoming.length > 0 && (
                <ul className="flex flex-col gap-1">
                  {upcoming.slice(0, 6).map((occ, idx) => (
                    <li key={`${occ.canteenId}:${occ.date}:${idx}`} className="flex items-center justify-between gap-2 type-caption">
                      <span className="truncate text-[var(--text)]">{occ.canteenName}</span>
                      <span className="shrink-0 tabular-nums text-[var(--text-muted)]">{formatIsoDate(occ.date, locale)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
