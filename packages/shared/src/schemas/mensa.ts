/**
 * Zod schemas and domain types for Studentenwerk München canteens, menus, dishes, and dietary labels.
 */
import { z } from 'zod';
import { CoordinatesSchema, OpeningHourSlotSchema } from './common.ts';

export const CanteenTypeSchema = z.enum(['mensa', 'stubistro', 'stucafe', 'espressobar']);
export type CanteenType = z.infer<typeof CanteenTypeSchema>;

export const PriceGroupSchema = z.enum(['students', 'staff', 'guests']);
export type PriceGroup = z.infer<typeof PriceGroupSchema>;

export const DietFilterSchema = z.enum(['all', 'vegetarian', 'vegan']);
export type DietFilter = z.infer<typeof DietFilterSchema>;

export const DietLabelSchema = z.enum(['vegan', 'vegetarian', 'meat', 'pork', 'beef', 'veal', 'fish', 'garlic', 'alcohol']);
export type DietLabel = z.infer<typeof DietLabelSchema>;

export const AllergenCodeSchema = z.enum([
  'gluten',
  'wheat',
  'rye',
  'barley',
  'oats',
  'spelt',
  'milk',
  'eggs',
  'fish',
  'shellfish',
  'peanuts',
  'soy',
  'nuts',
  'almonds',
  'hazelnuts',
  'walnuts',
  'cashews',
  'pistachios',
  'celery',
  'mustard',
  'sesame',
  'sulfites',
  'lupin',
  'molluscs',
]);
export type AllergenCode = z.infer<typeof AllergenCodeSchema>;

/**
 * Studentenwerk additive markers from the Speiseplan legend ("Zusatzstoffe" and "Sonstiges").
 * Gelatine (14) and animal rennet (15) are not allergens but must be visible on the dish card.
 */
export const AdditiveCodeSchema = z.enum([
  'colour',
  'preservative',
  'antioxidant',
  'flavour_enhancer',
  'sulphured',
  'blackened',
  'waxed',
  'phosphate',
  'sweetener',
  'phenylalanine',
  'sugar_sweetener',
  'cocoa_glaze',
  'gelatine',
  'animal_rennet',
]);
export type AdditiveCode = z.infer<typeof AdditiveCodeSchema>;

export const DishPriceTierSchema = z.object({
  basePrice: z.number().nonnegative(),
  pricePerUnit: z.number().nonnegative(),
  unit: z.string().nullable(),
});
export type DishPriceTier = z.infer<typeof DishPriceTierSchema>;

export const DishPricesSchema = z.object({
  students: DishPriceTierSchema,
  staff: DishPriceTierSchema,
  guests: DishPriceTierSchema,
});
export type DishPrices = z.infer<typeof DishPricesSchema>;

export const DishSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  titleEn: z.string().nullable().default(null),
  category: z.string(),
  categoryEn: z.string().nullable().default(null),
  labels: z.array(DietLabelSchema),
  allergens: z.array(AllergenCodeSchema),
  additives: z.array(AdditiveCodeSchema).default([]),
  prices: DishPricesSchema,
});
export type Dish = z.infer<typeof DishSchema>;

/** A day the canteen's page marks as closed, with the reason the page gives ("Feiertag", "Betriebsferien"). */
export const ClosedDaySchema = z.object({
  reason: z.string().min(1),
  reasonEn: z.string().nullable().default(null),
});
export type ClosedDay = z.infer<typeof ClosedDaySchema>;

/** One day of a canteen: its dishes, or none and `closed` where the page says the canteen is closed that day. */
export const DailyMenuSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dishes: z.array(DishSchema),
  closed: ClosedDaySchema.nullable().default(null),
});
export type DailyMenu = z.infer<typeof DailyMenuSchema>;

export const CanteenSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  type: CanteenTypeSchema,
  area: z.string().min(1),
  address: z.string().min(1),
  coordinates: CoordinatesSchema,
  urlId: z.number().int().positive().nullable(),
  openingHours: z.array(OpeningHourSlotSchema),
  servingHours: z.array(OpeningHourSlotSchema),
});
export type Canteen = z.infer<typeof CanteenSchema>;

export const CanteenWithMenusSchema = CanteenSchema.extend({
  menus: z.array(DailyMenuSchema),
});
export type CanteenWithMenus = z.infer<typeof CanteenWithMenusSchema>;

export const MensaListResponseSchema = z.object({
  canteens: z.array(CanteenWithMenusSchema),
  updatedAt: z.string().nullable(),
});
export type MensaListResponse = z.infer<typeof MensaListResponseSchema>;

export const UpcomingDishOccurrenceSchema = z.object({
  canteenId: z.string().min(1),
  canteenName: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  title: z.string().min(1),
  titleEn: z.string().nullable().default(null),
  prices: DishPricesSchema,
});
export type UpcomingDishOccurrence = z.infer<typeof UpcomingDishOccurrenceSchema>;

export const DishUpcomingResponseSchema = z.object({
  query: z.string(),
  occurrences: z.array(UpcomingDishOccurrenceSchema),
});
export type DishUpcomingResponse = z.infer<typeof DishUpcomingResponseSchema>;
