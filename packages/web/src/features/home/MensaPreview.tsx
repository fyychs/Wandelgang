/**
 * Home's Mensa section: the first canteen (favorites first) with today's menu or the next one. A day that has passed is
 * never shown, a later day is named above the preview, and a closed day says so with the reason its page gives.
 */
import { useMemo } from 'react';
import { t } from '@lingui/core/macro';
import { ChevronRight, UtensilsCrossed } from 'lucide-react';
import { filterDishes, formatDishPrice, type CanteenWithMenus, type Dish } from '@wandelgang/shared';
import { CARD } from '../../components/ui/card.ts';
import { Button } from '../../components/ui/Controls.tsx';
import { ICON_SIZE } from '../../components/ui/iconSizes.ts';
import { SectionHeading } from '../../components/ui/Primitives.tsx';
import { formatIsoDate, useActiveLanguage } from '../../i18n/index.ts';
import { usePreferencesStore } from '../../store/preferencesStore.ts';
import { closedDayText } from '../mensa/mensaLabels.ts';

function Note({ text }: { text: string }) {
  return (
    <div className={`flex items-center gap-2 ${CARD} p-4 text-[var(--text-muted)]`}>
      <UtensilsCrossed size={ICON_SIZE.sm} aria-hidden="true" />
      <span className="type-body">{text}</span>
    </div>
  );
}

function DishCard({ dish, locale }: { dish: Dish; locale: string }) {
  const priceGroup = usePreferencesStore((s) => s.priceGroup);
  const isEnglish = !locale.startsWith('de');
  const title = isEnglish && dish.titleEn ? dish.titleEn : dish.title;
  const category = isEnglish && dish.categoryEn ? dish.categoryEn : dish.category;
  const price = formatDishPrice(dish.prices[priceGroup], locale === 'pseudo' ? 'en' : locale);
  return (
    <article className={`flex flex-col justify-between gap-2 ${CARD} p-4`}>
      <div>
        {category && <p className="type-description text-[var(--text-muted)]">{category}</p>}
        <p className="mt-1 type-body-medium text-[var(--text-strong)]">{title}</p>
      </div>
      {price && <p className="type-label tabular-nums text-[var(--accent-text)]">{price}</p>}
    </article>
  );
}

export function MensaPreview({ canteen, todayIso, onOpen }: { canteen: CanteenWithMenus | null; todayIso: string; onOpen: () => void }) {
  const locale = useActiveLanguage();
  const dietFilter = usePreferencesStore((s) => s.dietFilter);
  const excludedAllergens = usePreferencesStore((s) => s.excludedAllergens);

  const menu = useMemo(() => canteen?.menus.find((m) => m.date >= todayIso) ?? null, [canteen, todayIso]);
  const dishes = useMemo(
    () => (menu ? filterDishes(menu.dishes, { diet: dietFilter, excludedAllergens, query: '' }).slice(0, 6) : []),
    [menu, dietFilter, excludedAllergens]
  );
  const day = menu && menu.date !== todayIso ? formatIsoDate(menu.date, locale, { weekday: 'long', day: 'numeric', month: 'long' }) : null;

  return (
    <section className="flex flex-col gap-3">
      <SectionHeading
        action={
          <Button variant="accent" size="sm" onClick={onOpen}>
            <span>{t`Full menu`}</span>
            <ChevronRight size={ICON_SIZE.xs} aria-hidden="true" />
          </Button>
        }
      >
        {canteen ? canteen.name : t`Mensa`}
      </SectionHeading>
      {day && <p className="type-description text-[var(--text-muted)]">{t`Menu for ${day}`}</p>}

      {menu?.closed ? (
        <Note text={closedDayText(menu.closed, locale)} />
      ) : dishes.length > 0 ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {dishes.map((dish) => (
            <DishCard key={dish.id} dish={dish} locale={locale} />
          ))}
        </div>
      ) : (
        <Note text={t`Open Mensa to browse menus and select favorite canteens.`} />
      )}
    </section>
  );
}
