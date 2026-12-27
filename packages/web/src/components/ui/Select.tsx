/**
 * The app's own select (AMSY 5a, ported from Scribbl): never the native `<select>`, whose list the Android WebView
 * shows as a system dialog outside AMSY and the themes. A field with the current value and a chevron (a select-only
 * combobox, so a `<label for>` names it) that opens its list (SelectList.tsx) as a menu on a wide screen and a sheet
 * on a phone. Closing gives the focus back to the field. The list leaves with the motion of S26, at once with reduced
 * motion. The pure parts: lib/listbox.ts.
 */
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronDown } from 'lucide-react';
import { motionOn } from '../../lib/motion.ts';
import { FIELD } from './field.ts';
import { ICON_SIZE } from './iconSizes.ts';
import { SelectList } from './SelectList.tsx';

export interface SelectOption<T> {
  value: T;
  label: string;
}

type Phase = 'closed' | 'open' | 'closing';

/** Below this width the list is a sheet from the bottom. */
const PHONE = '(max-width: 767px)';
/** How long the list stays after it was closed, for its way out: the durations of `.motion-menu-out` and `-sheet-out`. */
const EXIT_MS = { menu: 100, sheet: 140 } as const;

export interface SelectProps<T extends string | number> {
  value: T;
  options: readonly SelectOption<T>[];
  onChange: (value: T) => void;
  /** The field's name: the title of the sheet, the listbox's name, and the field's own where no `<label for>` names it. */
  label: string;
  /** For a `<label htmlFor>` beside it. */
  id?: string;
  /** Whether a visible `<label for>` names the field; else `label` does. */
  labelled?: boolean;
  disabled?: boolean;
  /** Width and placement in the row. */
  className?: string;
}

export function Select<T extends string | number>({
  value,
  options,
  onChange,
  label,
  id,
  labelled = false,
  disabled = false,
  className = '',
}: SelectProps<T>) {
  const autoId = useId();
  const fieldId = id ?? `select${autoId.replace(/:/g, '')}`;
  const listId = `${fieldId}-list`;
  const fieldRef = useRef<HTMLButtonElement>(null);
  const [phase, setPhase] = useState<Phase>('closed');
  const [sheet, setSheet] = useState(false);
  // Counts the openings, so each list starts at the chosen option, also one opened while the last is still leaving
  const [opening, setOpening] = useState(0);
  const chosen = options.findIndex((o) => o.value === value);

  const openList = () => {
    if (disabled || options.length === 0) return;
    setSheet(typeof window.matchMedia === 'function' && window.matchMedia(PHONE).matches);
    setOpening((n) => n + 1);
    setPhase('open');
  };

  const close = useCallback((refocus: boolean) => {
    // With reduced motion there is no way out to wait for
    const next: Phase = motionOn() ? 'closing' : 'closed';
    setPhase((p) => (p === 'open' ? next : p));
    if (refocus) fieldRef.current?.focus({ preventScroll: true });
  }, []);

  const choose = (index: number) => {
    const option = options[index];
    if (option && option.value !== value) onChange(option.value);
    close(true);
  };

  // The way out, then gone
  useEffect(() => {
    if (phase !== 'closing') return;
    const timer = setTimeout(() => setPhase('closed'), sheet ? EXIT_MS.sheet : EXIT_MS.menu);
    return () => clearTimeout(timer);
  }, [phase, sheet]);

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      openList();
    }
  };

  return (
    <>
      <button
        ref={fieldRef}
        type="button"
        id={fieldId}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={phase === 'open'}
        aria-controls={phase === 'closed' ? undefined : listId}
        aria-label={labelled ? undefined : label}
        disabled={disabled}
        onClick={() => (phase === 'open' ? close(true) : openList())}
        onKeyDown={handleKeyDown}
        className={`inline-flex min-w-0 items-center justify-between gap-2 text-left ${FIELD} ${className}`}
      >
        <span className="min-w-0 truncate">{options[chosen]?.label ?? ''}</span>
        <ChevronDown
          size={ICON_SIZE.sm}
          aria-hidden="true"
          className={`motion-turn shrink-0 text-[var(--text-muted)] ${phase === 'open' ? 'rotate-180' : ''}`}
        />
      </button>
      {phase !== 'closed' && (
        <SelectList
          key={opening}
          id={listId}
          label={label}
          labels={options.map((o) => o.label)}
          chosen={chosen}
          sheet={sheet}
          leaving={phase === 'closing'}
          fieldRef={fieldRef}
          onChoose={choose}
          onClose={close}
        />
      )}
    </>
  );
}
