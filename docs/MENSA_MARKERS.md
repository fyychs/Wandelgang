# Mensa markers

The Mensa parser reads the official Studentenwerk München Speiseplan HTML. This page records the mapping checked on **1 December 2026** against the legend at
`https://www.studierendenwerk-muenchen-oberbayern.de/gastronomie/speiseplan/speiseplan_411_-de.html` (the legend is the same for every canteen).

The parser must never infer a food property from `data-essen-fleischlos="0"`. That attribute only means “not meatless”; it is also set for desserts containing gelatine or cheese with animal rennet, and the official page does not show a meat marker for those.

## Allergens (`data-essen-allergene`)

| Official | Meaning                    | App badge        |
| -------- | -------------------------- | ---------------- |
| `Ei`     | Hühnerei                   | Eggs             |
| `En`     | Erdnuss                    | Peanuts          |
| `Fi`     | Fisch                      | Fish             |
| `Gl`     | Glutenhaltiges Getreide    | Gluten           |
| `GlW`    | Weizen                     | Wheat            |
| `GlR`    | Roggen                     | Rye              |
| `GlG`    | Gerste                     | Barley           |
| `GlH`    | Hafer                      | Oats             |
| `GlD`    | Dinkel                     | Spelt            |
| `Kr`     | Krebstiere                 | Crustaceans      |
| `Lu`     | Lupinen                    | Lupin            |
| `Mi`     | Milch und Laktose          | Milk and lactose |
| `Sc`     | Schalenfrüchte             | Tree nuts        |
| `ScM`    | Mandeln                    | Almonds          |
| `ScH`    | Haselnüsse                 | Hazelnuts        |
| `ScW`    | Walnüsse                   | Walnuts          |
| `ScC`    | Cashewnüsse                | Cashews          |
| `ScP`    | Pistazien                  | Pistachios       |
| `Se`     | Sesamsamen                 | Sesame           |
| `Sf`     | Senf                       | Mustard          |
| `Sl`     | Sellerie                   | Celery           |
| `So`     | Soja                       | Soy              |
| `Sw`     | Schwefeldioxid und Sulfite | Sulfites         |
| `Wt`     | Weichtiere                 | Molluscs         |

Every official code is stored. A dish can carry the generic code and a subtype at the same time (for example `Sc` + `ScW`); the card shows both visible badges because that is what the official page declares. Settings lets you exclude either the generic group or a specific subtype; excluding `gluten` also matches its cereals and excluding `nuts` also matches the specific nuts.

## Additives and other markers (`data-essen-zusatz`)

| Official | Meaning                               | App badge               |
| -------- | ------------------------------------- | ----------------------- |
| `1`      | mit Farbstoff                         | Colour                  |
| `2`      | mit Konservierungsstoff               | Preservative            |
| `3`      | mit Antioxidationsmittel              | Antioxidant             |
| `4`      | mit Geschmacksverstärker              | Flavor enhancer         |
| `5`      | geschwefelt                           | Sulfured                |
| `6`      | geschwärzt                            | Blackened               |
| `7`      | gewachst                              | Waxed                   |
| `8`      | mit Phosphat                          | Phosphate               |
| `9`      | mit Süßungsmittel                     | Sweetener               |
| `10`     | enthält eine Phenylalaninquelle       | Phenylalanine source    |
| `11`     | mit einer Zuckerart und Süßungsmittel | Sugar and sweetener     |
| `13`     | kakaohaltige Fettglasur               | Cocoa fat glaze         |
| `14`     | Gelatine                              | Gelatine                |
| `15`     | Nutzung von tierischem Lab im Käse    | Animal rennet in cheese |
| `Kn`     | Knoblauch                             | Garlic (diet marker)    |
| `99`     | Alkohol                               | Alcohol (diet marker)   |

Additives are shown as muted badges below the allergens. `14` and `15` are the important non-allergen animal-derived markers; `Kn` and `99` stay diet markers so they are also available in the dietary badges.

## Diet/type markers (`data-essen-typ` and `data-essen-fleischlos`)

| Official                    | Meaning         | App label          |
| --------------------------- | --------------- | ------------------ |
| `data-essen-fleischlos="2"` | vegan           | Vegan + Vegetarian |
| `data-essen-fleischlos="1"` | vegetarian      | Vegetarian         |
| `data-essen-fleischlos="0"` | not meatless    | no label           |
| `v`                         | vegan           | Vegan + Vegetarian |
| `f`                         | vegetarian      | Vegetarian         |
| `S`                         | Schweinefleisch | Pork               |
| `R`                         | Rindfleisch     | Beef               |
| `K`                         | Kalbfleisch     | Veal               |
| `Fi`                        | Fisch           | Fish               |
| `Kn`                        | Knoblauch       | Garlic             |
| `99`                        | Alkohol         | Alcohol            |

There is no generic `Meat` badge anymore: the official page states the animal type, and “not meatless” alone says nothing about meat. The legacy `meat` label remains in the schema for old cached dishes but the parser no longer creates it.

## Closed days

The page enters a day the canteen is closed as one entry of the category `xxx` whose title is the reason (seen on 26 December 2026 at Mensa Leopoldstraße: `Feiertag` for 4 to 6 January), with no `data-essen-typ`, `data-essen-zusatz` or `data-essen-allergene`. A day whose every entry looks like that is stored as closed, with the reason and its English, and has no dishes, prices or badges; it is not in the dish search. A day that has such an entry beside a dish keeps all its entries, since a meal hidden by mistake would be worse than a placeholder shown (`packages/shared/src/domain/closedDays.ts`). Days stored before 0.1.31 are turned into closed days when the database opens.

## UI

Food labels use `TagBadge` from `components/ui/Primitives.tsx`: accent (the app's green) for vegan/vegetarian, warning (amber) with a `Wine` icon for alcohol, neutral for other diet and allergen labels, muted for additives. The alcohol badge is the one explicit warning marker; allergens and other diet markers stay neutral because they are content, not statuses. The "Upcoming dates" action sits in a right-aligned footer so it has the same position on every card.
