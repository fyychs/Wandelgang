/**
 * Pure HTML parser for Studentenwerk München Oberbayern daily canteen menus.
 * Ports the exact Studentenwerk allergen/diet marker mapping and self-service pricing table.
 */
import { parse, type HTMLElement } from 'node-html-parser';
import {
  closedDayOf,
  type AdditiveCode,
  type AllergenCode,
  type DailyMenu,
  type DietLabel,
  type Dish,
  type DishPrices,
} from '@wandelgang/shared';
import { normalizeUpstreamText } from './textNormalizer.ts';

/**
 * A table asked with words from the page. A Map, because a plain object answers "constructor" or "toString" with a member
 * every object inherits, and the cache drops a whole day that holds one.
 */
function table<Value>(entries: Record<string, Value>): ReadonlyMap<string, Value> {
  return new Map(Object.entries(entries));
}

/**
 * Official Studentenwerk München Speiseplan legend (checked 2026-12-01 at
 * `.../gastronomie/speiseplan/speiseplan_411_-de.html`): every allergen code maps 1:1
 * to its official meaning, including cereal and nut subtypes. `Sc` is the generic tree-nut code.
 */
const ALLERGEN_MAP = table<AllergenCode>({
  Ei: 'eggs',
  En: 'peanuts',
  Fi: 'fish',
  Gl: 'gluten',
  GlW: 'wheat',
  GlR: 'rye',
  GlG: 'barley',
  GlH: 'oats',
  GlD: 'spelt',
  Kr: 'shellfish',
  Lu: 'lupin',
  Mi: 'milk',
  Sc: 'nuts',
  ScM: 'almonds',
  ScH: 'hazelnuts',
  ScW: 'walnuts',
  ScC: 'cashews',
  ScP: 'pistachios',
  Se: 'sesame',
  Sf: 'mustard',
  Sl: 'celery',
  So: 'soy',
  Sw: 'sulfites',
  Wt: 'molluscs',
});

/** Additive markers 1–15 from the same legend. Kn (garlic) and 99 (alcohol) stay diet labels. */
const ADDITIVE_MAP = table<AdditiveCode>({
  '1': 'colour',
  '2': 'preservative',
  '3': 'antioxidant',
  '4': 'flavour_enhancer',
  '5': 'sulphured',
  '6': 'blackened',
  '7': 'waxed',
  '8': 'phosphate',
  '9': 'sweetener',
  '10': 'phenylalanine',
  '11': 'sugar_sweetener',
  '13': 'cocoa_glaze',
  '14': 'gelatine',
  '15': 'animal_rennet',
});

const LABEL_MAP = table<DietLabel>({
  v: 'vegan',
  f: 'vegetarian',
  S: 'pork',
  R: 'beef',
  K: 'veal',
  Fi: 'fish',
  Kn: 'garlic',
  '99': 'alcohol',
});

const FIXED_PRICE_CANTEENS = new Set(['mensa-lothstr']);

const FIXED_PRICES = table<readonly [number, number, number]>({
  'Tagesgericht 1': [1.0, 2.25, 3.1],
  'Tagesgericht 2': [1.7, 2.5, 3.5],
  'Tagesgericht 3': [2.05, 2.85, 3.9],
  'Tagesgericht 4': [2.55, 3.2, 4.3],
  Suppe: [0.6, 0.7, 1.1],
  Beilage: [0.65, 0.9, 1.25],
  Stärkebeilagen: [0.65, 0.9, 1.25],
  Obst: [0.85, 0.85, 0.85],
});

function makeSelfServicePrice(base: readonly [number, number, number], perUnit: readonly [number, number, number]): DishPrices {
  const unit = perUnit[0] > 0 ? '100g' : null;
  return {
    students: { basePrice: base[0], pricePerUnit: perUnit[0], unit },
    staff: { basePrice: base[1], pricePerUnit: perUnit[1], unit },
    guests: { basePrice: base[2], pricePerUnit: perUnit[2], unit },
  };
}

function resolveSelfServiceBase(
  category: string,
  title: string,
  meatlessCode: string,
  hasFish: boolean
): readonly [number, number, number] {
  if (category === 'Dessert (Glas)') return [1.5, 1.5, 1.5];
  if (category === 'Pizza') return meatlessCode === '0' ? [4.5, 5.0, 5.5] : [4.0, 4.5, 5.0];
  if (category === 'Beilagen' || category === 'Studitopf' || title.toLowerCase().includes('suppe')) return [0, 0, 0];
  if (meatlessCode !== '0') return [0, 0, 0];
  if (hasFish) return [1.5, 1.5, 1.5];
  const lowered = title.toLowerCase();
  if (lowered.includes('wurst') || lowered.includes('würstchen')) return [0.5, 0.5, 0.5];
  return [1.0, 1.0, 1.0];
}

function computeDishPrices(canteenId: string, category: string, title: string, meatlessCode: string, hasFish: boolean): DishPrices {
  if (FIXED_PRICE_CANTEENS.has(canteenId)) {
    const fixed = FIXED_PRICES.get(category);
    if (fixed) return makeSelfServicePrice(fixed, [0, 0, 0]);
  }
  const base = resolveSelfServiceBase(category, title, meatlessCode, hasFish);
  if (category === 'Pizza' || category === 'Dessert (Glas)') {
    return makeSelfServicePrice(base, [0, 0, 0]);
  }
  if (category === 'Studitopf' || title.toLowerCase().includes('suppe')) {
    return makeSelfServicePrice(base, [0.33, 0.65, 1.35]);
  }
  return makeSelfServicePrice(base, [0.8, 1.0, 1.35]);
}

function parseMarkers(rawCodes: string[]): { labels: DietLabel[]; allergens: AllergenCode[] } {
  const labels = new Set<DietLabel>();
  const allergens = new Set<AllergenCode>();

  for (const raw of rawCodes) {
    for (const token of raw.split(',')) {
      const code = token.trim();
      if (!code) continue;
      const label = LABEL_MAP.get(code);
      if (label) labels.add(label);
      const allergen = ALLERGEN_MAP.get(code);
      if (allergen) allergens.add(allergen);
    }
  }
  if (labels.has('vegan')) labels.add('vegetarian');
  return { labels: [...labels], allergens: [...allergens] };
}

function parseAdditives(raw: string): AdditiveCode[] {
  const additives = new Set<AdditiveCode>();
  for (const token of raw.split(',')) {
    const additive = ADDITIVE_MAP.get(token.trim());
    if (additive) additives.add(additive);
  }
  return [...additives];
}

function applyDietFlag(labels: DietLabel[], meatlessCode: string): DietLabel[] {
  const set = new Set<DietLabel>(labels);
  if (meatlessCode === '2') {
    set.add('vegan');
    set.add('vegetarian');
  } else if (meatlessCode === '1') {
    set.add('vegetarian');
  }
  return [...set];
}

/** Parses a German date like "Montag, 30.11.2026" or "30.11.2026" into YYYY-MM-DD, or null. */
export function parseStudentenwerkDate(raw: string): string | null {
  const match = /(\d{2})\.(\d{2})\.(\d{4})/.exec(raw);
  if (!match?.[1] || !match[2] || !match[3]) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${year}-${match[2]}-${match[1]}`;
}

function parseDayDishes(dayEl: HTMLElement, canteenId: string, dateIso: string): Dish[] {
  const items = dayEl.querySelectorAll('li.c-menu-dish-list__item');
  const dishes: Dish[] = [];
  let currentCategory = '';

  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    if (!item) continue;
    const categoryText = normalizeUpstreamText(item.querySelector('span.stwm-artname')?.text ?? '');
    if (categoryText.length > 0) currentCategory = categoryText;

    const titleEl = item.querySelector('p.c-menu-dish__title');
    const title = normalizeUpstreamText(titleEl?.text ?? '');
    if (!title) continue;

    const meatless = item.getAttribute('data-essen-fleischlos') ?? '';
    const additiveMarkers = item.getAttribute('data-essen-zusatz') ?? '';
    const { labels: rawLabels, allergens } = parseMarkers([
      additiveMarkers,
      item.getAttribute('data-essen-allergene') ?? '',
      item.getAttribute('data-essen-typ') ?? '',
    ]);
    const labels = applyDietFlag(rawLabels, meatless);
    const additives = parseAdditives(additiveMarkers);
    const prices = computeDishPrices(canteenId, currentCategory, title, meatless, labels.includes('fish'));

    dishes.push({
      id: `${canteenId}:${dateIso}:${index}`,
      title,
      titleEn: null,
      category: currentCategory,
      categoryEn: null,
      labels,
      allergens,
      additives,
      prices,
    });
  }
  return dishes;
}

/**
 * Parses a full Studentenwerk speiseplan HTML document into chronologically ordered DailyMenu entries. A closed day comes
 * with its reason and no dishes (closedDays.ts in the shared package).
 */
export function parseStudentenwerkHtml(html: string, canteenId: string): DailyMenu[] {
  const root = parse(html);
  const scheduleItems = root.querySelectorAll('div.c-schedule__item');
  const menusByDate = new Map<string, DailyMenu>();

  for (const dayEl of scheduleItems) {
    const headerText = dayEl.querySelector('strong')?.text ?? '';
    const dateIso = parseStudentenwerkDate(headerText);
    if (!dateIso) continue;
    const dishes = parseDayDishes(dayEl, canteenId, dateIso);
    if (dishes.length > 0) {
      menusByDate.set(dateIso, closedDayOf({ date: dateIso, dishes, closed: null }));
    }
  }
  return [...menusByDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}
