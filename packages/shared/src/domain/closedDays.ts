/**
 * Closed days on the Studentenwerk's menu pages. The page enters a day the canteen is closed as one entry of the
 * category "xxx" whose title is the reason ("Feiertag"), without type, additive or allergen markers (seen 2026-12-26 at
 * Mensa Leopoldstraße for 4 to 6 January; the only such entry among the menu texts translated since 2026-12-01).
 *
 * A meal wrongly hidden would be worse than a placeholder shown, so the sign is narrow: only a day whose every entry
 * has that category and no marker at all is closed. A day that mixes such an entry with dishes keeps all of them.
 */
import type { DailyMenu, Dish } from '../schemas/mensa.ts';

const PLACEHOLDER_CATEGORY = 'xxx';

function isPlaceholder(dish: Dish): boolean {
  return (
    dish.category.trim().toLowerCase() === PLACEHOLDER_CATEGORY &&
    dish.labels.length === 0 &&
    dish.allergens.length === 0 &&
    dish.additives.length === 0
  );
}

/** The day as a closed day when every entry is the page's placeholder, otherwise the day as it is. */
export function closedDayOf(menu: DailyMenu): DailyMenu {
  if (menu.closed || menu.dishes.length === 0 || !menu.dishes.every(isPlaceholder)) return menu;
  const reasons = [...new Set(menu.dishes.map((dish) => dish.title))];
  const english = menu.dishes.map((dish) => dish.titleEn);
  const reasonEn = english.every((text) => text !== null) ? [...new Set(english)].join(' · ') : null;
  return { date: menu.date, dishes: [], closed: { reason: reasons.join(' · '), reasonEn } };
}
