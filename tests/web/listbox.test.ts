/** The pure parts of the app's own select (lib/listbox.ts): keys, typed letters, the list's place (AMSY 5a). */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { findTyped, isListKey, moveTo, placeList } from '../../packages/web/src/lib/listbox.ts';

describe('moveTo: the option a key moves to', () => {
  it('moves one down or up and stops at the ends, never going round', () => {
    expect(moveTo('ArrowDown', 1, 3)).toBe(2);
    expect(moveTo('ArrowDown', 2, 3)).toBe(2);
    expect(moveTo('ArrowUp', 1, 3)).toBe(0);
    expect(moveTo('ArrowUp', 0, 3)).toBe(0);
  });

  it('goes to the first or the last, and five at a time with Page Up and Down', () => {
    expect(moveTo('Home', 2, 9)).toBe(0);
    expect(moveTo('End', 2, 9)).toBe(8);
    expect(moveTo('PageDown', 2, 9)).toBe(7);
    expect(moveTo('PageDown', 6, 9)).toBe(8);
    expect(moveTo('PageUp', 6, 9)).toBe(1);
    expect(moveTo('PageUp', 3, 9)).toBe(0);
    expect(moveTo('End', 0, 0)).toBe(-1);
  });

  it('knows only the keys that move', () => {
    expect(['ArrowDown', 'ArrowUp', 'Home', 'End', 'PageDown', 'PageUp'].every(isListKey)).toBe(true);
    expect(['Enter', ' ', 'Escape', 'Tab', 'a', 'ArrowLeft'].some(isListKey)).toBe(false);
  });
});

describe('findTyped: the option typed letters find', () => {
  const labels = ['System (English)', 'English', 'Deutsch', 'Español', 'Eesti'];

  it('finds the next label that starts with the letters, ignoring case and accents, and goes round', () => {
    expect(findTyped(labels, 'd', 0)).toBe(2);
    expect(findTyped(labels, 'esp', 0)).toBe(3);
    expect(findTyped(labels, 'ESPA', 3)).toBe(3);
    expect(findTyped(labels, 's', 4)).toBe(0);
    expect(findTyped(labels, 'x', 0)).toBe(-1);
    expect(findTyped(labels, '', 0)).toBe(-1);
  });

  it('steps through the labels of one letter when it is typed again', () => {
    expect(findTyped(labels, 'e', 0)).toBe(1);
    expect(findTyped(labels, 'ee', 1)).toBe(3);
    expect(findTyped(labels, 'eee', 3)).toBe(4);
    expect(findTyped(labels, 'eeee', 4)).toBe(1);
  });
});

describe('placeList: where the list of a field opens', () => {
  const window = { width: 1000, height: 800 };
  const field = (left: number, top: number, width = 200) => ({ left, top, bottom: top + 36, width });

  it('opens below the field, in line with it and as wide, when it fits', () => {
    expect(placeList(field(100, 100), window, { width: 120, height: 200 })).toEqual({ left: 100, width: 200, top: 140, maxHeight: 652 });
  });

  it('opens above when the room below is too small and there is more above, and scrolls where neither fits', () => {
    expect(placeList(field(100, 600), window, { width: 200, height: 300 })).toEqual({ left: 100, width: 200, bottom: 204, maxHeight: 588 });
    // Too long for either side: the side with more room, here below
    expect(placeList(field(100, 300), window, { width: 200, height: 2000 })).toEqual({ left: 100, width: 200, top: 340, maxHeight: 452 });
    expect(placeList(field(100, 500), window, { width: 200, height: 2000 })).toEqual({
      left: 100,
      width: 200,
      bottom: 304,
      maxHeight: 488,
    });
  });

  it('grows for long labels toward the middle of the window, and stays inside it', () => {
    // A field on the left grows to the right; one on the right (the end of a settings row) to the left
    expect(placeList(field(100, 100, 90), window, { width: 300, height: 100 })).toMatchObject({ left: 100, width: 300 });
    expect(placeList(field(600, 100, 90), window, { width: 300, height: 100 })).toMatchObject({ left: 390, width: 300 });
    expect(placeList(field(900, 100, 90), window, { width: 300, height: 100 })).toMatchObject({ left: 690, width: 300 });
    expect(placeList(field(0, 100, 90), { width: 216, height: 800 }, { width: 400, height: 100 })).toMatchObject({ left: 8, width: 200 });
  });

  it('never leaves the window, wherever the field and however large the list (property)', () => {
    fc.assert(
      fc.property(
        fc.record({ width: fc.integer({ min: 216, max: 3000 }), height: fc.integer({ min: 200, max: 3000 }) }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.integer({ min: 40, max: 600 }),
        fc.record({ width: fc.integer({ min: 0, max: 4000 }), height: fc.integer({ min: 0, max: 4000 }) }),
        (win, fx, fy, fw, size) => {
          const width = Math.min(fw, win.width);
          const left = fx * (win.width - width);
          const top = fy * (win.height - 36);
          const place = placeList({ left, top, bottom: top + 36, width }, win, size);
          expect(place.left).toBeGreaterThanOrEqual(8);
          expect(place.left + place.width).toBeLessThanOrEqual(win.width - 8 + 1e-9);
          const height = Math.min(size.height, place.maxHeight);
          const start = place.top ?? win.height - (place.bottom ?? 0) - height;
          expect(start).toBeGreaterThanOrEqual(8 - 1e-9);
          expect(start + height).toBeLessThanOrEqual(win.height - 8 + 1e-9);
        }
      )
    );
  });
});
