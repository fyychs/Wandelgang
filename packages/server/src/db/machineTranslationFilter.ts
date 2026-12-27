/**
 * MACHINE_TRANSLATION=off (S54). The server then builds no LLM backend, so it sends no text to a model, and its answers
 * carry no text a model wrote. Stored feeds may still hold English a model wrote while the setting was on, and a
 * source whose page has not changed is not parsed again, so the API drops every English field whose German source a
 * model translated: a translation_cache row with a provider other than the built-in glossary. The glossary's terms
 * and the catalog's own English notes stay, since no model wrote them; the English view shows the German original
 * for everything else.
 *
 * The rows are read once at startup: with the setting off no model row can be added while the server runs.
 */
import type Database from 'better-sqlite3';
import type { DailyMenu, Library, NewsArticle, SportCourse, UpcomingDishOccurrence } from '@wandelgang/shared';
import { hashTranslatableText } from './translationCacheRepo.ts';

/** Provider name of the built-in glossary in translation_cache (fetchers/translator.ts). */
const GLOSSARY_PROVIDER = 'glossary';

export interface MachineTranslationFilter {
  menus(menus: readonly DailyMenu[]): DailyMenu[];
  occurrences(occurrences: readonly UpcomingDishOccurrence[]): UpcomingDishOccurrence[];
  libraries(libraries: readonly Library[]): Library[];
  courses(courses: readonly SportCourse[]): SportCourse[];
  news(articles: readonly NewsArticle[]): NewsArticle[];
}

export function createMachineTranslationFilter(db: Database.Database): MachineTranslationFilter {
  const rows = db
    .prepare("SELECT text_hash FROM translation_cache WHERE source_lang = 'de' AND target_lang = 'en' AND provider <> ?")
    .all(GLOSSARY_PROVIDER) as { text_hash: string }[];
  const modelSources = new Set(rows.map((row) => row.text_hash));

  /** The English text unless a model translated its German source. */
  const keep = (source: string | null, english: string | null): string | null =>
    source !== null && english !== null && modelSources.has(hashTranslatableText(source)) ? null : english;

  return {
    menus: (menus) =>
      menus.map((menu) => ({
        ...menu,
        closed: menu.closed && { ...menu.closed, reasonEn: keep(menu.closed.reason, menu.closed.reasonEn) },
        dishes: menu.dishes.map((dish) => ({
          ...dish,
          titleEn: keep(dish.title, dish.titleEn),
          categoryEn: keep(dish.category, dish.categoryEn),
        })),
      })),
    occurrences: (occurrences) => occurrences.map((item) => ({ ...item, titleEn: keep(item.title, item.titleEn) })),
    libraries: (libraries) => libraries.map((library) => ({ ...library, noteEn: keep(library.note, library.noteEn) })),
    courses: (courses) =>
      courses.map((course) => ({
        ...course,
        titleEn: keep(course.title, course.titleEn),
        summaryEn: keep(course.summary, course.summaryEn),
      })),
    news: (articles) =>
      articles.map((article) => ({
        ...article,
        titleEn: keep(article.title, article.titleEn),
        teaserEn: keep(article.teaser, article.teaserEn),
      })),
  };
}
