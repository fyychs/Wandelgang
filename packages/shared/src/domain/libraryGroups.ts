/**
 * The two groups the Libraries screen and the Home card show UB locations in: libraries (the central library and the
 * subject libraries) and learning centers (Lernzentren and PC rooms, the UB's own grouping on its opening-hours page).
 */
import type { LibraryCategory } from '../schemas/libraries.ts';

export type LibraryGroup = 'libraries' | 'learning_centers';

/** The group a location belongs to, from its category. */
export function libraryGroupOf(category: LibraryCategory): LibraryGroup {
  return category === 'study_center' ? 'learning_centers' : 'libraries';
}
