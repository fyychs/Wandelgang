/**
 * Localized label lookups for Studentenwerk canteen types, dietary markers, and EU allergens (S17, S18).
 */
import { t } from '@lingui/core/macro';
import type { AdditiveCode, AllergenCode, CanteenType, ClosedDay, DietFilter, DietLabel, PriceGroup } from '@wandelgang/shared';

export const ALL_ALLERGEN_CODES: readonly AllergenCode[] = [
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
];

export const ALL_ADDITIVE_CODES: readonly AdditiveCode[] = [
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
];

export function canteenTypeLabel(type: CanteenType): string {
  switch (type) {
    case 'mensa':
      return t`Mensa`;
    case 'stubistro':
      return t`StuBistro`;
    case 'stucafe':
      return t`StuCafé`;
    case 'espressobar':
      return t`Espressobar`;
  }
}

export function priceGroupLabel(group: PriceGroup): string {
  switch (group) {
    case 'students':
      return t`Students`;
    case 'staff':
      return t`Staff`;
    case 'guests':
      return t`Guests`;
  }
}

export function dietFilterLabel(filter: DietFilter): string {
  switch (filter) {
    case 'all':
      return t`All dishes`;
    case 'vegetarian':
      return t`Vegetarian`;
    case 'vegan':
      return t`Vegan`;
  }
}

export function dietLabelText(label: DietLabel): string {
  switch (label) {
    case 'vegan':
      return t`Vegan`;
    case 'vegetarian':
      return t`Vegetarian`;
    case 'meat':
      return t`Meat`;
    case 'pork':
      return t`Pork`;
    case 'beef':
      return t`Beef`;
    case 'veal':
      return t`Veal`;
    case 'fish':
      return t`Fish`;
    case 'garlic':
      return t`Garlic`;
    case 'alcohol':
      return t`Alcohol`;
  }
}

export function allergenLabel(code: AllergenCode): string {
  switch (code) {
    case 'gluten':
      return t`Gluten`;
    case 'wheat':
      return t`Wheat`;
    case 'rye':
      return t`Rye`;
    case 'barley':
      return t`Barley`;
    case 'oats':
      return t`Oats`;
    case 'spelt':
      return t`Spelt`;
    case 'milk':
      return t`Milk and lactose`;
    case 'eggs':
      return t`Eggs`;
    case 'fish':
      return t`Fish`;
    case 'shellfish':
      return t`Crustaceans`;
    case 'peanuts':
      return t`Peanuts`;
    case 'soy':
      return t`Soy`;
    case 'nuts':
      return t`Tree nuts`;
    case 'almonds':
      return t`Almonds`;
    case 'hazelnuts':
      return t`Hazelnuts`;
    case 'walnuts':
      return t`Walnuts`;
    case 'cashews':
      return t`Cashews`;
    case 'pistachios':
      return t`Pistachios`;
    case 'celery':
      return t`Celery`;
    case 'mustard':
      return t`Mustard`;
    case 'sesame':
      return t`Sesame`;
    case 'sulfites':
      return t`Sulfites`;
    case 'lupin':
      return t`Lupin`;
    case 'molluscs':
      return t`Molluscs`;
  }
}

/** Official Studentenwerk additive markers, shown as muted badges below the allergens. */
export function additiveLabel(code: AdditiveCode): string {
  switch (code) {
    case 'colour':
      return t`Colour`;
    case 'preservative':
      return t`Preservative`;
    case 'antioxidant':
      return t`Antioxidant`;
    case 'flavour_enhancer':
      return t`Flavor enhancer`;
    case 'sulphured':
      return t`Sulfured`;
    case 'blackened':
      return t`Blackened`;
    case 'waxed':
      return t`Waxed`;
    case 'phosphate':
      return t`Phosphate`;
    case 'sweetener':
      return t`Sweetener`;
    case 'phenylalanine':
      return t`Phenylalanine source`;
    case 'sugar_sweetener':
      return t`Sugar and sweetener`;
    case 'cocoa_glaze':
      return t`Cocoa fat glaze`;
    case 'gelatine':
      return t`Gelatine`;
    case 'animal_rennet':
      return t`Animal rennet in cheese`;
  }
}

/** A closed day with the reason its page gives, in the active language where the English is there. */
export function closedDayText(closed: ClosedDay, locale: string): string {
  const reason = !locale.startsWith('de') && closed.reasonEn ? closed.reasonEn : closed.reason;
  return t`Closed: ${reason}`;
}
