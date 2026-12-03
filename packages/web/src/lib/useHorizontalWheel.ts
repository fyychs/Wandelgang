/**
 * Lets a mouse wheel scroll a horizontal row (the segmented tab rows: campus sections, map areas, library groups) on
 * desktop, where a plain wheel only moves up and down. A vertical turn moves the row sideways while the row can still
 * move that way; at either end, and for sideways gestures (trackpads, Shift + wheel) and Ctrl + wheel (zoom), the
 * browser keeps its own behavior, so the page scrolls on.
 */
import { useEffect, type RefObject } from 'react';

const LINE_HEIGHT_PX = 16;

/** The scroll position a wheel event should move the row to, or null when the browser should handle the event. */
export function horizontalWheelTarget(
  scrollLeft: number,
  maxScrollLeft: number,
  event: { deltaX: number; deltaY: number; deltaMode: number; ctrlKey: boolean; shiftKey: boolean },
  pageWidth: number
): number | null {
  if (event.ctrlKey || event.shiftKey || maxScrollLeft <= 0) return null;
  if (Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return null;
  const unit = event.deltaMode === 1 ? LINE_HEIGHT_PX : event.deltaMode === 2 ? pageWidth : 1;
  const next = Math.max(0, Math.min(maxScrollLeft, scrollLeft + event.deltaY * unit));
  return next === scrollLeft ? null : next;
}

/** Attaches the wheel mapping to the element in ref (non-passive, so the page does not also scroll). */
export function useHorizontalWheel(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      const target = horizontalWheelTarget(element.scrollLeft, element.scrollWidth - element.clientWidth, event, element.clientWidth);
      if (target === null) return;
      event.preventDefault();
      element.scrollLeft = target;
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [ref]);
}
