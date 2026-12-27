/**
 * The app's own select (components/ui/Select.tsx, AMSY 5a): never the native `<select>`, whose list the Android
 * WebView shows as a system dialog outside AMSY and the themes. A field that opens a listbox: a menu on a wide screen,
 * a sheet on a phone.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Select } from '../../packages/web/src/components/ui/Select.tsx';

const SIZES = [
  { value: 'small', label: 'Small' },
  { value: 'medium', label: 'Medium' },
  { value: 'large', label: 'Large' },
  { value: 'larger', label: 'Larger' },
] as const;
type Size = (typeof SIZES)[number]['value'];

function Sizes({ onChange, disabled = false }: { onChange?: (value: Size) => void; disabled?: boolean }) {
  const [value, setValue] = useState<Size>('medium');
  return (
    <Select<Size>
      label="Size"
      value={value}
      options={SIZES}
      disabled={disabled}
      onChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
    />
  );
}

const field = () => screen.getByRole('combobox', { name: 'Size' });
const list = () => screen.getByRole('listbox', { name: 'Size' });
const option = (name: string) => within(list()).getByRole('option', { name });

/** Says which of the media queries the component asks about hold: a phone, or reduced motion. */
function screenIs({ phone = false, reducedMotion = false }) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('max-width: 767px') ? phone : reducedMotion,
    addEventListener() {},
    removeEventListener() {},
  }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('the app’s own select', () => {
  it('is a field with the value and a chevron, named by its label, and no native <select>', () => {
    const { container } = render(<Sizes />);
    expect(field()).toHaveTextContent('Medium');
    expect(field()).toHaveAttribute('aria-expanded', 'false');
    expect(field()).toHaveAttribute('aria-haspopup', 'listbox');
    expect(container.querySelector('select')).toBeNull();
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('opens a list with the chosen option marked, and a click on another chooses it and closes the list', () => {
    const onChange = vi.fn();
    render(<Sizes onChange={onChange} />);
    fireEvent.click(field());
    expect(field()).toHaveAttribute('aria-expanded', 'true');
    expect(
      within(list())
        .getAllByRole('option')
        .map((o) => o.textContent)
    ).toEqual(['Small', 'Medium', 'Large', 'Larger']);
    expect(option('Medium')).toHaveAttribute('aria-selected', 'true');
    expect(option('Medium')).toHaveClass('text-[var(--accent-text)]');
    expect(option('Small')).toHaveAttribute('aria-selected', 'false');
    // The focus is on the chosen option
    expect(option('Medium')).toHaveFocus();

    fireEvent.click(option('Large'));
    expect(onChange).toHaveBeenCalledWith('large');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(field()).toHaveTextContent('Large');
    expect(field()).toHaveFocus();
  });

  it('is driven by the keys of a listbox: arrows, Home, End, letters, and Enter to choose', () => {
    const onChange = vi.fn();
    render(<Sizes onChange={onChange} />);
    fireEvent.keyDown(field(), { key: 'ArrowDown' });
    expect(option('Medium')).toHaveFocus();
    fireEvent.keyDown(list(), { key: 'ArrowDown' });
    expect(option('Large')).toHaveFocus();
    fireEvent.keyDown(list(), { key: 'Home' });
    expect(option('Small')).toHaveFocus();
    fireEvent.keyDown(list(), { key: 'ArrowUp' });
    expect(option('Small')).toHaveFocus();
    fireEvent.keyDown(list(), { key: 'End' });
    expect(option('Larger')).toHaveFocus();
    fireEvent.keyDown(list(), { key: 'm' });
    expect(option('Medium')).toHaveFocus();
    fireEvent.keyDown(list(), { key: 'Enter' });
    // The chosen one again: no change
    expect(onChange).not.toHaveBeenCalled();
    expect(field()).toHaveFocus();

    fireEvent.keyDown(field(), { key: 'ArrowUp' });
    fireEvent.keyDown(list(), { key: 'l' });
    expect(option('Large')).toHaveFocus();
    fireEvent.keyDown(list(), { key: ' ' });
    expect(onChange).toHaveBeenCalledWith('large');
  });

  it('closes on Escape and Tab without a choice, gives the focus back, and keeps the key from what surrounds it', () => {
    const onChange = vi.fn();
    const aroundKeys = vi.fn();
    document.addEventListener('keydown', aroundKeys);
    render(<Sizes onChange={onChange} />);
    for (const key of ['Escape', 'Tab']) {
      fireEvent.click(field());
      fireEvent.keyDown(list(), { key: 'ArrowDown' });
      fireEvent.keyDown(list(), { key });
      expect(screen.queryByRole('listbox')).toBeNull();
      expect(field()).toHaveFocus();
    }
    expect(onChange).not.toHaveBeenCalled();
    expect(aroundKeys).not.toHaveBeenCalled();
    document.removeEventListener('keydown', aroundKeys);
  });

  it('closes when pressed outside or on a step back, and leaves the page after its way out', () => {
    screenIs({});
    vi.useFakeTimers();
    render(
      <div>
        <Sizes />
        <p>Elsewhere</p>
      </div>
    );
    fireEvent.click(field());
    fireEvent.pointerDown(screen.getByText('Elsewhere'));
    expect(screen.queryByRole('listbox')).toBeNull();
    // A step back in the history (Android's back button) closes it too
    fireEvent.click(field());
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(screen.queryByRole('listbox')).toBeNull();
    // Still drawn for its way out (hidden from the page's tree), then gone
    expect(document.querySelector('[role="listbox"]')).not.toBeNull();
    act(() => vi.advanceTimersByTime(150));
    expect(document.querySelector('[role="listbox"]')).toBeNull();
  });

  it('leaves at once with reduced motion', () => {
    screenIs({ reducedMotion: true });
    render(<Sizes />);
    fireEvent.click(field());
    fireEvent.keyDown(list(), { key: 'Escape' });
    expect(document.querySelector('[role="listbox"]')).toBeNull();
  });

  it('opens as a sheet from the bottom with the field’s name as its title on a phone', () => {
    screenIs({ phone: true, reducedMotion: true });
    const onChange = vi.fn();
    render(<Sizes onChange={onChange} />);
    fireEvent.click(field());
    const sheet = list().parentElement;
    expect(sheet).toHaveClass('motion-sheet-in');
    expect(within(sheet as HTMLElement).getByText('Size')).toBeInTheDocument();
    // A tap on the dimmed page closes it without a choice, on the click: closed on the press already, a finger's click
    // would reach what lies beneath
    const scrim = sheet?.previousElementSibling as Element;
    fireEvent.pointerDown(scrim);
    fireEvent(window, new Event('resize'));
    expect(list()).toBeInTheDocument();
    fireEvent.click(scrim);
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('closes its menu when the window changes size, and reopens at the chosen option', () => {
    screenIs({ reducedMotion: true });
    render(<Sizes />);
    fireEvent.click(field());
    fireEvent.keyDown(list(), { key: 'End' });
    fireEvent(window, new Event('resize'));
    expect(screen.queryByRole('listbox')).toBeNull();
    fireEvent.click(field());
    expect(option('Medium')).toHaveFocus();
  });

  it('closes its menu on a scroll of the page under it, but not on one under way when it opened', () => {
    screenIs({ reducedMotion: true });
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback));
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    render(
      <div data-testid="page">
        <Sizes />
      </div>
    );
    const page = screen.getByTestId('page');
    fireEvent.click(field());
    // A fling just before the tap reports its scroll in the next frame, before the frame's callbacks run
    fireEvent.scroll(page);
    expect(list()).toBeInTheDocument();
    act(() => {
      for (const callback of frames.splice(0)) callback(0);
    });
    // The list's own scroll keeps it open; the page moving under it closes it
    fireEvent.scroll(list());
    expect(list()).toBeInTheDocument();
    fireEvent.scroll(page);
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('starts at the chosen option when reopened on its way out', () => {
    screenIs({});
    render(<Sizes />);
    fireEvent.click(field());
    fireEvent.keyDown(list(), { key: 'End' });
    fireEvent.keyDown(list(), { key: 'Escape' });
    fireEvent.click(field());
    expect(option('Medium')).toHaveFocus();
    expect(screen.getAllByRole('listbox')).toHaveLength(1);
  });

  it('does not open while it is turned off', () => {
    render(<Sizes disabled />);
    expect(field()).toBeDisabled();
    fireEvent.click(field());
    expect(screen.queryByRole('listbox')).toBeNull();
  });
});
