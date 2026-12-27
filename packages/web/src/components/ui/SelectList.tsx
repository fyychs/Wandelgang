/**
 * The open list of the app's own select (Select.tsx): on a wide screen a menu at its field, on a phone a sheet from the
 * bottom with the field's name as its title. A listbox with roving focus: the arrow keys, Home, End, Page Up and Down
 * move, letters find an option, Enter or Space choose, Escape and Tab close it, as does a step back in the history. A
 * menu also closes on a press outside, a scroll of what lies under it and a new window size; a sheet on its scrim.
 */
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Check } from 'lucide-react';
import { LAYER } from '../../lib/layers.ts';
import { findTyped, isListKey, moveTo, placeList } from '../../lib/listbox.ts';
import { ICON_SIZE } from './iconSizes.ts';
import { ScrollFadeList } from './ScrollFadeList.tsx';

/** Letters typed within this time count as one search. */
const TYPING_MS = 700;

const ROW =
  'flex min-h-9 cursor-pointer select-none items-center gap-2 rounded-md px-3 py-2 hover:bg-[var(--hover)] focus:bg-[var(--hover)] focus-visible:-outline-offset-2 active:bg-[var(--selected)] pointer-coarse:min-h-11';

export interface SelectListProps {
  id: string;
  /** The listbox's name, and the sheet's title. */
  label: string;
  labels: readonly string[];
  /** The index of the chosen option, -1 when none is. */
  chosen: number;
  sheet: boolean;
  /** Closed already, and on its way out. */
  leaving: boolean;
  fieldRef: RefObject<HTMLElement | null>;
  onChoose: (index: number) => void;
  /** Closes without a choice; `refocus` gives the focus back to the field. */
  onClose: (refocus: boolean) => void;
}

/** Puts the open menu at its field, from its own size, before it is painted. */
function useMenuPlace(
  menu: boolean,
  fieldRef: RefObject<HTMLElement | null>,
  popRef: RefObject<HTMLElement | null>,
  listRef: RefObject<HTMLElement | null>
): void {
  useLayoutEffect(() => {
    const pop = popRef.current;
    const field = fieldRef.current;
    if (!menu || !pop || !field || !listRef.current) return;
    const place = placeList(
      field.getBoundingClientRect(),
      { width: window.innerWidth, height: window.innerHeight },
      { width: pop.offsetWidth, height: listRef.current.scrollHeight }
    );
    Object.assign(pop.style, {
      left: `${place.left}px`,
      minWidth: `${place.width}px`,
      top: place.top === undefined ? '' : `${place.top}px`,
      bottom: place.bottom === undefined ? '' : `${place.bottom}px`,
      maxHeight: `${place.maxHeight}px`,
    });
  }, [menu, fieldRef, popRef, listRef]);
}

/**
 * Closes the open list without a choice when something happens around it. A sheet covers the page, so only its scrim's
 * click and a step back close it: closed already on the press, the scrim would be out of the way before a finger's tap
 * turns into a click, and the click would land on what lies beneath.
 */
function useDismiss(
  open: boolean,
  sheet: boolean,
  onClose: (refocus: boolean) => void,
  fieldRef: RefObject<HTMLElement | null>,
  popRef: RefObject<HTMLElement | null>
): void {
  useEffect(() => {
    if (!open) return;
    const inside = (target: EventTarget | null, element: HTMLElement | null) => target instanceof Node && !!element?.contains(target);
    const pressed = (e: Event) => {
      if (!sheet && !inside(e.target, popRef.current) && !inside(e.target, fieldRef.current)) onClose(false);
    };
    const scrolled = (e: Event) => {
      if (!sheet && !inside(e.target, popRef.current)) onClose(false);
    };
    const resized = () => {
      if (!sheet) onClose(false);
    };
    // The step back is Android's back button, which goes back in the WebView's history
    const gone = () => onClose(false);
    document.addEventListener('pointerdown', pressed, true);
    // A scroll that was under way when the list opened (a fling just before the tap) reports itself in the next frame;
    // only a scroll after that moves the page away from the open list. Scroll events go out before the frame's callbacks.
    const listen = requestAnimationFrame(() => document.addEventListener('scroll', scrolled, true));
    window.addEventListener('resize', resized);
    window.addEventListener('popstate', gone);
    return () => {
      cancelAnimationFrame(listen);
      document.removeEventListener('pointerdown', pressed, true);
      document.removeEventListener('scroll', scrolled, true);
      window.removeEventListener('resize', resized);
      window.removeEventListener('popstate', gone);
    };
  }, [open, sheet, onClose, fieldRef, popRef]);
}

export function SelectList({ id, label, labels, chosen, sheet, leaving, fieldRef, onChoose, onClose }: SelectListProps) {
  const popRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(() => Math.max(0, chosen));
  const typed = useRef({ text: '', at: 0 });

  useMenuPlace(!leaving && !sheet, fieldRef, popRef, listRef);
  useDismiss(!leaving, sheet, onClose, fieldRef, popRef);

  // The focus on the active option, in view. Only the list moves: scrollIntoView may also scroll what lies under the
  // menu, and that scroll would close it (useDismiss)
  useEffect(() => {
    const list = listRef.current;
    const row = list?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    if (leaving || !list || !row) return;
    row.focus({ preventScroll: true });
    const view = list.getBoundingClientRect();
    const place = row.getBoundingClientRect();
    if (place.top < view.top) list.scrollTop -= view.top - place.top;
    else if (place.bottom > view.bottom) list.scrollTop += place.bottom - view.bottom;
  }, [leaving, active]);

  const search = (letter: string) => {
    const now = Date.now();
    const text = now - typed.current.at < TYPING_MS ? typed.current.text + letter : letter;
    typed.current = { text, at: now };
    const found = findTyped(labels, text, active);
    if (found >= 0) setActive(found);
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    // Nothing of it reaches what surrounds the field: a form, or a dialog that closes on Escape
    e.stopPropagation();
    const { key } = e;
    if (isListKey(key)) {
      e.preventDefault();
      setActive((i) => moveTo(key, i, labels.length));
    } else if (key === 'Enter' || key === ' ') {
      e.preventDefault();
      onChoose(active);
    } else if (key === 'Escape' || key === 'Tab') {
      e.preventDefault();
      onClose(true);
    } else if (key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      search(key);
    }
  };

  const titleId = `${id}-title`;
  const list = (
    <ScrollFadeList
      ref={listRef}
      role="listbox"
      id={id}
      aria-labelledby={sheet ? titleId : undefined}
      aria-label={sheet ? undefined : label}
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      className={`overflow-y-auto overscroll-contain ${sheet ? 'max-h-[60vh] px-2 pb-2' : 'p-1'}`}
    >
      {labels.map((text, i) => (
        <div
          // The list does not change while it is open, so the index names a row
          key={i}
          role="option"
          data-index={i}
          aria-selected={i === chosen}
          tabIndex={i === active ? 0 : -1}
          onClick={() => onChoose(i)}
          // The focus follows a mouse, so one row is lit at a time (a finger only chooses)
          onPointerMove={(e) => e.pointerType === 'mouse' && i !== active && setActive(i)}
          className={`${ROW} ${i === chosen ? 'type-body-medium text-[var(--accent-text)]' : 'type-body text-[var(--text-strong)]'}`}
        >
          <span className="min-w-0 flex-1">{text}</span>
          <Check size={ICON_SIZE.sm} aria-hidden="true" className={`shrink-0 ${i === chosen ? '' : 'invisible'}`} />
        </div>
      ))}
    </ScrollFadeList>
  );

  const popup = sheet ? (
    <div className="fixed inset-0" style={{ zIndex: LAYER.modal }} aria-hidden={leaving || undefined} inert={leaving}>
      <div
        className={`absolute inset-0 bg-[var(--scrim)] ${leaving ? 'motion-scrim-out' : 'motion-scrim-in'}`}
        onClick={() => onClose(true)}
      />
      <div
        ref={popRef}
        className={`absolute inset-x-0 bottom-0 flex flex-col rounded-t-xl border-t border-[var(--border)] bg-[var(--surface-raised)] pb-[env(safe-area-inset-bottom)] shadow-2xl ${
          leaving ? 'motion-sheet-out' : 'motion-sheet-in'
        }`}
      >
        <div id={titleId} className="px-4 pb-2 pt-4 type-title text-[var(--text-strong)]">
          {label}
        </div>
        {list}
      </div>
    </div>
  ) : (
    <div
      ref={popRef}
      style={{ zIndex: LAYER.popover }}
      aria-hidden={leaving || undefined}
      inert={leaving}
      className={`fixed flex max-w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] shadow-xl ${
        leaving ? 'motion-menu-out' : 'motion-menu-in'
      }`}
    >
      {list}
    </div>
  );

  return createPortal(popup, document.body);
}
