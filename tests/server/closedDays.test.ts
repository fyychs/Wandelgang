/**
 * Closed days on the Studentenwerk's menu pages (packages/shared/src/domain/closedDays.ts). The markup is Mensa
 * Leopoldstraße's page as fetched on 2026-12-26, where 4 to 6 January were each one entry "xxx" / "Feiertag".
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { closedDayOf, type Canteen, type DailyMenu } from '@wandelgang/shared';
import { getAllCanteenMenus, getUpcomingDishDates, saveCanteenMenus } from '../../packages/server/src/db/cacheRepo.ts';
import { openDatabase } from '../../packages/server/src/db/database.ts';
import { createFeedTranslations } from '../../packages/server/src/fetchers/feedTranslations.ts';
import { parseStudentenwerkHtml } from '../../packages/server/src/fetchers/mensaParser.ts';
import { createCachedTranslator } from '../../packages/server/src/fetchers/translator.ts';

/** The closed day's one entry, as the page has it. */
const CLOSED_ITEM = `	<li class="c-menu-dish-list__item  u-clearfix  clearfix  js-menu__list-item"
        data-essen-fleischlos="0"
        data-essen-typ=""
        data-essen-zusatz=""
        data-essen-allergene=""
        data-essen-co2-wert=""
        data-essen-co2-bewertung=""
        data-essen-h2o-wert=""
        data-essen-h2o-bewertung=""
    ><dl class="c-menu-dish-list__item-definition"><dt class="c-menu-dish-list__group  js-menu-dish-list__group">
				<span class="stwm-artname">xxx</span>
			</dt><dd class="c-menu-dish-list__dish  c-menu-dish"><p class="c-menu-dish__title">Feiertag</p><span class="c-menu-dish__marker-list"><span class="[ c-menu-dish__marker  c-menu-dish__marker--type ]  [ c-tooltip  c-tooltip--inverse  c-tooltip--schedule ]  js-schedule-tooltip  u-text-sup" data-essen="" data-essen-typ=""></span><span class="[ c-menu-dish__marker  c-menu-dish__marker--additional ]  [ c-tooltip  c-tooltip--inverse  c-tooltip--schedule ]  js-schedule-tooltip  u-text-sup" data-essen="" data-essen-zusatz=""></span><span class="[ c-menu-dish__marker  c-menu-dish__marker--allergen ]  [ c-tooltip  c-tooltip--inverse  c-tooltip--schedule ]  js-schedule-tooltip  u-text-sup" data-essen="" data-essen-allergene="">[Allergene]</span></span><span class="c-menu-dish__icons  c-menu-dish__icons--type  js-menu-dish__icons--type  [ c-tooltip  c-tooltip--inverse  c-tooltip--schedule ]  js-schedule-tooltip">
					
    



	


				</span></dd></dl></li>`;

/** The first dish of 7 January, the first day with a menu. */
const RAVIOLI_ITEM = `	<li class="c-menu-dish-list__item  u-clearfix  clearfix  js-menu__list-item"
        data-essen-fleischlos="1"
        data-essen-typ=""
        data-essen-zusatz="Kn"
        data-essen-allergene="Ei,Gl,GlW,Mi"
        data-essen-co2-wert=""
        data-essen-co2-bewertung=""
        data-essen-h2o-wert=""
        data-essen-h2o-bewertung=""
    ><dl class="c-menu-dish-list__item-definition"><dt class="c-menu-dish-list__group  js-menu-dish-list__group">
				<span class="stwm-artname">Pasta</span>
			</dt><dd class="c-menu-dish-list__dish  c-menu-dish"><p class="c-menu-dish__title">Ravioli Pesto Verde in pikanter Kräutersauce</p><span class="c-menu-dish__marker-list"><span class="[ c-menu-dish__marker  c-menu-dish__marker--type ]  [ c-tooltip  c-tooltip--inverse  c-tooltip--schedule ]  js-schedule-tooltip  u-text-sup" data-essen="" data-essen-typ=""></span><span class="[ c-menu-dish__marker  c-menu-dish__marker--additional ]  [ c-tooltip  c-tooltip--inverse  c-tooltip--schedule ]  js-schedule-tooltip  u-text-sup" data-essen="Kn" data-essen-zusatz="Kn">(Kn)</span><span class="[ c-menu-dish__marker  c-menu-dish__marker--allergen ]  [ c-tooltip  c-tooltip--inverse  c-tooltip--schedule ]  js-schedule-tooltip  u-text-sup" data-essen="Ei,Gl,GlW,Mi" data-essen-allergene="Ei,Gl,GlW,Mi">[Allergene]</span></span><span class="c-menu-dish__icons  c-menu-dish__icons--type  js-menu-dish__icons--type  [ c-tooltip  c-tooltip--inverse  c-tooltip--schedule ]  js-schedule-tooltip">
					
    
<span title="fleischlos" class="fleischlos"><svg class="[ c-svg-icon  c-svg-icon--mensa ]"><use xlink:href="/_frontend/speiseplan/svgs/External/symbol/svg/sprite.symbol.svg#Servus--es_vegetarisch"></use></svg></span>


	


				</span></dd></dl></li>`;

/** 4 January as the page has it, with its one entry. */
const CLOSED_DAY = `<div class="c-schedule__item"><div class="c-schedule__header  heute_2027-01-04  anker"><a name="heute"></a><span>Montag, <strong>04.01.2027</strong></span></div><ul class="c-menu-dish-list">

				
${CLOSED_ITEM}

			</ul></div>`;

const day = (date: string, items: readonly string[]) =>
  `<div class="c-schedule__item"><div class="c-schedule__header  anker"><span>Donnerstag, <strong>${date}</strong></span></div><ul class="c-menu-dish-list">${items.join('')}</ul></div>`;

describe('closed days on the menu pages', () => {
  it('reads the closed day of the real page as closed, with its reason, and the next day as dishes', () => {
    const menus = parseStudentenwerkHtml(CLOSED_DAY + day('07.01.2027', [RAVIOLI_ITEM]), 'mensa-leopoldstr');
    expect(menus[0]).toEqual({ date: '2027-01-04', dishes: [], closed: { reason: 'Feiertag', reasonEn: null } });
    expect(menus[1]?.closed).toBeNull();
    expect(menus[1]?.dishes.map((dish) => [dish.category, dish.title])).toEqual([
      ['Pasta', 'Ravioli Pesto Verde in pikanter Kräutersauce'],
    ]);
  });

  it('keeps every entry of a day that has the placeholder beside a dish: no meal is hidden', () => {
    const [menu] = parseStudentenwerkHtml(day('07.01.2027', [CLOSED_ITEM, RAVIOLI_ITEM]), 'mensa-leopoldstr');
    expect(menu?.closed).toBeNull();
    expect(menu?.dishes.map((dish) => dish.title)).toEqual(['Feiertag', 'Ravioli Pesto Verde in pikanter Kräutersauce']);
  });

  it('keeps an entry of the category "xxx" that carries a marker', () => {
    const marked = CLOSED_ITEM.replace('data-essen-allergene=""', 'data-essen-allergene="Gl"');
    const [menu] = parseStudentenwerkHtml(day('07.01.2027', [marked]), 'mensa-leopoldstr');
    expect(menu?.closed).toBeNull();
    expect(menu?.dishes).toHaveLength(1);
  });

  it('takes the English of the placeholder along, and leaves a day with dishes as it is', () => {
    expect(closedDayOf({ date: '2027-01-04', dishes: [PLACEHOLDER_DISH], closed: null }).closed).toEqual({
      reason: 'Feiertag',
      reasonEn: 'Holiday',
    });
    const withDish: DailyMenu = { date: '2027-01-07', dishes: [{ ...PLACEHOLDER_DISH, category: 'Pasta' }], closed: null };
    expect(closedDayOf(withDish)).toBe(withDish);
  });
});

/** The placeholder as 0.1.30 stored it: a dish with a price. */
const PLACEHOLDER_DISH = {
  id: 'mensa-leopoldstr:2027-01-04:0',
  title: 'Feiertag',
  titleEn: 'Holiday',
  category: 'xxx',
  categoryEn: 'xxx',
  labels: [],
  allergens: [],
  additives: [],
  prices: {
    students: { basePrice: 1, pricePerUnit: 0.8, unit: '100g' },
    staff: { basePrice: 1, pricePerUnit: 1, unit: '100g' },
    guests: { basePrice: 1, pricePerUnit: 1.35, unit: '100g' },
  },
};

const CANTEENS = [{ id: 'mensa-leopoldstr', name: 'Mensa Leopoldstraße' }] as Canteen[];
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'wandelgang-closed-'));
afterAll(() => fs.rmSync(work, { recursive: true, force: true }));

describe('closed days already stored', () => {
  it('turns a stored placeholder into a closed day when the database opens, also from before the column', () => {
    const file = path.join(work, 'old.db');
    const old = openDatabase(file, { seedRoomfinderData: false });
    old.exec('ALTER TABLE mensa_menus DROP COLUMN closed_json');
    const insert = old.prepare('INSERT INTO mensa_menus (canteen_id, menu_date, dishes_json, updated_at) VALUES (?, ?, ?, ?)');
    insert.run('mensa-leopoldstr', '2027-01-04', JSON.stringify([PLACEHOLDER_DISH]), 'x');
    insert.run(
      'mensa-leopoldstr',
      '2027-01-07',
      JSON.stringify([{ ...PLACEHOLDER_DISH, id: 'd', category: 'Pasta', title: 'Ravioli' }]),
      'x'
    );
    old.close();

    const db = openDatabase(file, { seedRoomfinderData: false });
    const menus = getAllCanteenMenus(db).get('mensa-leopoldstr');
    expect(menus?.[0]).toEqual({ date: '2027-01-04', dishes: [], closed: { reason: 'Feiertag', reasonEn: 'Holiday' } });
    expect(menus?.[1]?.dishes.map((dish) => dish.title)).toEqual(['Ravioli']);
    expect(getUpcomingDishDates(db, 'Feiertag', CANTEENS, '2027-01-01')).toEqual([]);
    expect(getUpcomingDishDates(db, 'Ravioli', CANTEENS, '2027-01-01')).toHaveLength(1);
    db.close();
  });

  it('adds the English of a stored reason when it arrives', async () => {
    const db = openDatabase(':memory:', { seedRoomfinderData: false });
    const closed: DailyMenu = { date: '2027-01-04', dishes: [], closed: { reason: 'Betriebsferien', reasonEn: null } };
    saveCanteenMenus(db, 'mensa-leopoldstr', [closed], 'x');
    const backend = {
      name: 'llm:test',
      translateBatch: (texts: readonly string[]) => Promise.resolve(new Map(texts.map((text) => [text, `EN ${text}`]))),
    };
    createFeedTranslations(db, createCachedTranslator(db, backend)).translateStored('mensa');
    await expect
      .poll(() => getAllCanteenMenus(db).get('mensa-leopoldstr')?.[0]?.closed)
      .toEqual({ reason: 'Betriebsferien', reasonEn: 'EN Betriebsferien' });
    db.close();
  });
});
