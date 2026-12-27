/**
 * The one look of a text field, also the field of the app's own select (AMSY 5a, S9, S27): 36 px high with 14/20 text,
 * and on touch 44 px with 16 px text, so iOS does not zoom into a focused field. The focus ring is the shared outline
 * of amsy.css. A caller adds only width, room for an icon and `tabular-nums`.
 */
export const FIELD =
  'h-9 rounded-md border border-[var(--border-control)] bg-[var(--surface-raised)] px-3 type-body text-[var(--text-strong)] placeholder:text-[var(--text-muted)] disabled:cursor-not-allowed disabled:opacity-40 pointer-coarse:h-11 pointer-coarse:type-input';
