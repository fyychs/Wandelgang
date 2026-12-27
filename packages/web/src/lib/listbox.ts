/**
 * The pure parts of the app's own select (components/ui/Select.tsx): which option a key moves to, which one typed
 * letters find, and where the list opens next to its field. Kept apart from the component so they are tested
 * without a browser.
 */

/** The keys that move through an open list. */
export type ListKey = 'ArrowDown' | 'ArrowUp' | 'Home' | 'End' | 'PageDown' | 'PageUp';

const LIST_KEYS = new Set<string>(['ArrowDown', 'ArrowUp', 'Home', 'End', 'PageDown', 'PageUp']);

export const isListKey = (key: string): key is ListKey => LIST_KEYS.has(key);

/** How many rows PageDown and PageUp move. */
const PAGE = 5;

/**
 * The option a key moves to from `current` among `count` options: one down or up (stopping at the ends, as a
 * listbox does, never wrapping), the first or the last, five down or up.
 */
export function moveTo(key: ListKey, current: number, count: number): number {
  if (count <= 0) return -1;
  const last = count - 1;
  switch (key) {
    case 'ArrowDown':
      return Math.min(last, current + 1);
    case 'ArrowUp':
      return Math.max(0, current - 1);
    case 'Home':
      return 0;
    case 'End':
      return last;
    case 'PageDown':
      return Math.min(last, current + PAGE);
    case 'PageUp':
      return Math.max(0, current - PAGE);
  }
}

/**
 * The option that letters typed in quick succession find: the next one after `current` whose label starts with
 * them (ignoring case and accents), going round to the top; -1 when none does. One letter typed again steps through
 * the options that start with it.
 */
export function findTyped(labels: readonly string[], typed: string, current: number): number {
  const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();
  const wanted = fold(typed);
  if (!wanted) return -1;
  const repeated = [...wanted].every((c) => c === wanted[0]);
  const prefix = repeated ? wanted.charAt(0) : wanted;
  // A longer search starts at the current option (it may still match); one letter again moves on from it
  const start = repeated ? current + 1 : Math.max(0, current);
  for (let k = 0; k < labels.length; k++) {
    const i = (start + k) % labels.length;
    if (fold(labels[i] ?? '').startsWith(prefix)) return i;
  }
  return -1;
}

export interface FieldRect {
  left: number;
  top: number;
  bottom: number;
  width: number;
}

export interface ListPlace {
  left: number;
  width: number;
  /** From the top of the window, when the list opens below its field. */
  top?: number;
  /** From the bottom of the window, when it opens above. */
  bottom?: number;
  /** The most it may be high there; longer lists scroll. */
  maxHeight: number;
}

/** Space between the list and the window's edges. */
const INSET = 8;
/** Space between the field and the list. */
const GAP = 4;

/**
 * Where the list of a field opens on a wide screen: in line with the field and at least as wide (wider when its
 * labels need it, within the window, toward the middle of the window), below it, or above it when the room below is
 * less than the list needs and there is more above. It never leaves the window: a list longer than the room scrolls.
 */
export function placeList(field: FieldRect, window: { width: number; height: number }, size: { width: number; height: number }): ListPlace {
  const width = Math.min(Math.max(field.width, size.width), window.width - 2 * INSET);
  // A list wider than its field grows away from the nearer edge of the window: a field at the end of a settings row
  // keeps its list inside the card
  const rightHalf = field.left + field.width / 2 > window.width / 2;
  const wanted = rightHalf ? field.left + field.width - width : field.left;
  const left = Math.max(INSET, Math.min(wanted, window.width - width - INSET));
  const below = window.height - field.bottom - GAP - INSET;
  const above = field.top - GAP - INSET;
  if (size.height <= below || below >= above) return { left, width, top: field.bottom + GAP, maxHeight: Math.max(0, below) };
  return { left, width, bottom: window.height - field.top + GAP, maxHeight: Math.max(0, above) };
}
