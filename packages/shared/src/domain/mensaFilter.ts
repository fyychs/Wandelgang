/**
 * Pure filtering, sorting, and price formatting logic for Studentenwerk München menus and canteens.
 */
import type { AllergenCode, Canteen, DietFilter, Dish, DishPriceTier } from '../schemas/mensa.ts';
import { normalizeSearchText } from './searchRank.ts';

export interface DishFilterOptions {
  diet: DietFilter;
  excludedAllergens: readonly AllergenCode[];
  query: string;
}

/** Returns true when a dish satisfies the selected dietary filter. */
export function matchesDietFilter(dish: Dish, filter: DietFilter): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'vegan':
      return dish.labels.includes('vegan');
    case 'vegetarian':
      return dish.labels.includes('vegan') || dish.labels.includes('vegetarian');
  }
}

/** Excluding a generic group also removes its official subtypes (gluten cereals, tree nuts). */
const ALLERGEN_GROUP_MEMBERS: Partial<Record<AllergenCode, readonly AllergenCode[]>> = {
  gluten: ['wheat', 'rye', 'barley', 'oats', 'spelt'],
  nuts: ['almonds', 'hazelnuts', 'walnuts', 'cashews', 'pistachios'],
};

function isExcludedAllergen(actual: AllergenCode, excluded: readonly AllergenCode[]): boolean {
  return excluded.some((code) => code === actual || (ALLERGEN_GROUP_MEMBERS[code]?.includes(actual) ?? false));
}

/** Returns true when a dish contains none of the user's excluded allergens. */
export function matchesAllergenFilter(dish: Dish, excludedAllergens: readonly AllergenCode[]): boolean {
  if (excludedAllergens.length === 0) return true;
  return !dish.allergens.some((allergen) => isExcludedAllergen(allergen, excludedAllergens));
}

/** Filters dishes by dietary preference, allergen exclusions, and normalized substring search. */
export function filterDishes(dishes: readonly Dish[], options: DishFilterOptions): Dish[] {
  const normalizedQuery = normalizeSearchText(options.query);
  return dishes.filter((dish) => {
    if (!matchesDietFilter(dish, options.diet)) return false;
    if (!matchesAllergenFilter(dish, options.excludedAllergens)) return false;
    if (normalizedQuery.length > 0) {
      const haystack = normalizeSearchText(`${dish.title} ${dish.titleEn ?? ''} ${dish.category} ${dish.categoryEn ?? ''}`);
      if (!haystack.includes(normalizedQuery)) return false;
    }
    return true;
  });
}

/** Places favorited canteens first while preserving the original relative ordering within each group. */
export function sortCanteensWithFavorites<T extends Pick<Canteen, 'id'>>(canteens: readonly T[], favoriteIds: readonly string[]): T[] {
  const favSet = new Set(favoriteIds);
  return [...canteens].sort((a, b) => {
    const aFav = favSet.has(a.id) ? 0 : 1;
    const bFav = favSet.has(b.id) ? 0 : 1;
    return aFav - bFav;
  });
}

/** Formats a Studentenwerk dish price tier (fixed, per-100g, or base + per-100g) via Intl.NumberFormat. */
export function formatDishPrice(tier: DishPriceTier, locale: string): string | null {
  const formatter = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  if (tier.basePrice === 0 && tier.pricePerUnit === 0) {
    return null;
  }
  if (tier.basePrice > 0 && tier.pricePerUnit > 0 && tier.unit) {
    return `${formatter.format(tier.basePrice)} + ${formatter.format(tier.pricePerUnit)} / ${tier.unit}`;
  }
  if (tier.pricePerUnit > 0 && tier.unit) {
    return `${formatter.format(tier.pricePerUnit)} / ${tier.unit}`;
  }
  return formatter.format(tier.basePrice);
}
