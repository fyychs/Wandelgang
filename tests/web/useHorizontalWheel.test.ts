/**
 * Mouse-wheel scrolling of horizontal tab rows on desktop: a vertical turn moves the row sideways until its end, then
 * the page takes over; sideways gestures, Shift and Ctrl keep the browser's own behavior.
 */
import { render } from '@testing-library/react';
import { createElement, useRef } from 'react';
import { describe, expect, it } from 'vitest';
import { horizontalWheelTarget, useHorizontalWheel } from '../../packages/web/src/lib/useHorizontalWheel.ts';

const wheel = (deltaY: number, extra: Partial<{ deltaX: number; deltaMode: number; ctrlKey: boolean; shiftKey: boolean }> = {}) => ({
  deltaX: 0,
  deltaY,
  deltaMode: 0,
  ctrlKey: false,
  shiftKey: false,
  ...extra,
});

describe('horizontalWheelTarget', () => {
  it('moves the row sideways by the vertical turn and stops at its ends', () => {
    expect(horizontalWheelTarget(0, 300, wheel(100), 400)).toBe(100);
    expect(horizontalWheelTarget(250, 300, wheel(100), 400)).toBe(300);
    expect(horizontalWheelTarget(50, 300, wheel(-100), 400)).toBe(0);
  });

  it('leaves the event to the page at an end, when nothing overflows, and for sideways, Shift or Ctrl wheels', () => {
    expect(horizontalWheelTarget(300, 300, wheel(100), 400)).toBeNull();
    expect(horizontalWheelTarget(0, 300, wheel(-100), 400)).toBeNull();
    expect(horizontalWheelTarget(0, 0, wheel(100), 400)).toBeNull();
    expect(horizontalWheelTarget(0, 300, wheel(10, { deltaX: 40 }), 400)).toBeNull();
    expect(horizontalWheelTarget(0, 300, wheel(100, { shiftKey: true }), 400)).toBeNull();
    expect(horizontalWheelTarget(0, 300, wheel(100, { ctrlKey: true }), 400)).toBeNull();
  });

  it('turns line and page wheel steps into pixels', () => {
    expect(horizontalWheelTarget(0, 1000, wheel(3, { deltaMode: 1 }), 400)).toBe(48);
    expect(horizontalWheelTarget(0, 1000, wheel(1, { deltaMode: 2 }), 400)).toBe(400);
  });
});

describe('useHorizontalWheel', () => {
  function Row() {
    const ref = useRef<HTMLDivElement | null>(null);
    useHorizontalWheel(ref);
    return createElement('div', { ref, 'data-testid': 'row' });
  }

  it('scrolls an overflowing row sideways and keeps the wheel from also scrolling the page', () => {
    const { getByTestId, unmount } = render(createElement(Row));
    const row = getByTestId('row');
    Object.defineProperty(row, 'scrollWidth', { configurable: true, value: 900 });
    Object.defineProperty(row, 'clientWidth', { configurable: true, value: 400 });

    const turn = new WheelEvent('wheel', { deltaY: 120, cancelable: true });
    row.dispatchEvent(turn);
    expect(row.scrollLeft).toBe(120);
    expect(turn.defaultPrevented).toBe(true);

    const sideways = new WheelEvent('wheel', { deltaX: 60, deltaY: 10, cancelable: true });
    row.dispatchEvent(sideways);
    expect(row.scrollLeft).toBe(120);
    expect(sideways.defaultPrevented).toBe(false);
    unmount();
  });
});
