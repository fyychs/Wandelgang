import { describe, expect, it } from 'vitest';
import { test, fc } from '@fast-check/vitest';
import {
  filterDishes,
  formatDishPrice,
  matchesDietFilter,
  sortCanteensWithFavorites,
  type AllergenCode,
  type DietLabel,
  type Dish,
} from '@wandelgang/shared';

function makeDish(overrides: Partial<Dish> = {}): Dish {
  return {
    id: 'dish-1',
    title: 'Kichererbsen-Curry',
    titleEn: null,
    category: 'Aktionsgericht',
    categoryEn: null,
    labels: ['vegan'],
    allergens: ['soy'],
    additives: [],
    prices: {
      students: { basePrice: 0, pricePerUnit: 0.8, unit: '100g' },
      staff: { basePrice: 0, pricePerUnit: 1.0, unit: '100g' },
      guests: { basePrice: 0, pricePerUnit: 1.35, unit: '100g' },
    },
    ...overrides,
  };
}

describe('mensaFilter', () => {
  const veganDish = makeDish({ id: '1', title: 'Tofu-Curry', labels: ['vegan'], allergens: ['soy'] });
  const vegetarianDish = makeDish({ id: '2', title: 'Käsespätzle', labels: ['vegetarian'], allergens: ['gluten', 'milk'] });
  const meatDish = makeDish({ id: '3', title: 'Schweinebraten', labels: ['meat', 'pork'], allergens: [] });

  it('filters by dietary mode correctly (vegan implies vegetarian)', () => {
    expect(matchesDietFilter(veganDish, 'vegan')).toBe(true);
    expect(matchesDietFilter(veganDish, 'vegetarian')).toBe(true);
    expect(matchesDietFilter(vegetarianDish, 'vegan')).toBe(false);
    expect(matchesDietFilter(vegetarianDish, 'vegetarian')).toBe(true);
    expect(matchesDietFilter(meatDish, 'vegetarian')).toBe(false);
    expect(matchesDietFilter(meatDish, 'all')).toBe(true);
  });

  it('combines diet, allergen exclusion, and umlaut-insensitive search', () => {
    const dishes = [veganDish, vegetarianDish, meatDish];
    expect(filterDishes(dishes, { diet: 'vegetarian', excludedAllergens: ['milk'], query: '' })).toEqual([veganDish]);
    expect(filterDishes(dishes, { diet: 'all', excludedAllergens: [], query: 'kaesespaetzle' })).toEqual([vegetarianDish]);

    const walnutDish = makeDish({ id: '4', labels: [], allergens: ['walnuts'] });
    const barleyDish = makeDish({ id: '5', labels: [], allergens: ['barley'] });
    expect(filterDishes([walnutDish], { diet: 'all', excludedAllergens: ['nuts'], query: '' })).toEqual([]);
    expect(filterDishes([barleyDish], { diet: 'all', excludedAllergens: ['gluten'], query: '' })).toEqual([]);
  });

  it('sorts favorited canteens first while keeping relative order', () => {
    const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
    const sorted = sortCanteensWithFavorites(items, ['c', 'a']);
    expect(sorted.map((item) => item.id)).toEqual(['a', 'c', 'b', 'd']);
  });

  it('formats fixed, per-unit, combined, and zero prices', () => {
    expect(formatDishPrice({ basePrice: 0, pricePerUnit: 0, unit: null }, 'de-DE')).toBeNull();
    expect(formatDishPrice({ basePrice: 2.5, pricePerUnit: 0, unit: null }, 'en-US')).toContain('2.50');
    expect(formatDishPrice({ basePrice: 0, pricePerUnit: 0.8, unit: '100g' }, 'en-US')).toContain('100g');
    expect(formatDishPrice({ basePrice: 1.0, pricePerUnit: 0.8, unit: '100g' }, 'en-US')).toContain('+');
  });

  const labelArb = fc.constantFrom<DietLabel>('vegan', 'vegetarian', 'meat', 'pork', 'beef', 'veal', 'fish', 'garlic', 'alcohol');
  const allergenArb = fc.constantFrom<AllergenCode>('gluten', 'milk', 'eggs', 'soy', 'nuts', 'peanuts', 'fish', 'rye', 'almonds');

  test.prop([
    fc.array(
      fc.record({
        id: fc.string({ minLength: 1, maxLength: 8 }),
        title: fc.string({ minLength: 1, maxLength: 24 }),
        category: fc.string({ maxLength: 12 }),
        labels: fc.uniqueArray(labelArb),
        allergens: fc.uniqueArray(allergenArb),
      })
    ),
    fc.uniqueArray(allergenArb),
  ])('filtering vegan is always a subset of vegetarian, and excluded allergens never appear', (rawDishes, excluded) => {
    const dishes: Dish[] = rawDishes.map((d) => makeDish(d));
    const veganIds = new Set(filterDishes(dishes, { diet: 'vegan', excludedAllergens: excluded, query: '' }).map((d) => d.id));
    const vegResults = filterDishes(dishes, { diet: 'vegetarian', excludedAllergens: excluded, query: '' });
    const vegIds = new Set(vegResults.map((d) => d.id));

    for (const id of veganIds) {
      expect(vegIds.has(id)).toBe(true);
    }
    for (const dish of vegResults) {
      for (const allergen of excluded) {
        expect(dish.allergens).not.toContain(allergen);
      }
    }
  });
});
