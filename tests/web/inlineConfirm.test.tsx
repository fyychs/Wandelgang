/**
 * The inline question ends also when the browser reports no end of its exit animation. With reduced motion the exit lasts
 * 0 ms, and Chromium did not always send `animationend` for it (1 of 6 Playwright runs): the question stayed, faded to
 * nothing, and the reset button never came back.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InlineConfirm } from '../../packages/web/src/components/ui/InlineConfirm.tsx';
import { activateLanguage } from '../../packages/web/src/i18n/index.ts';

function Question() {
  const [open, setOpen] = useState(false);
  return (
    <InlineConfirm
      open={open}
      trigger={<button onClick={() => setOpen(true)}>Ask</button>}
      message="This deletes it."
      confirmLabel="Confirm"
      onConfirm={() => setOpen(false)}
      onCancel={() => setOpen(false)}
    />
  );
}

beforeEach(async () => {
  await activateLanguage('en');
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

describe('an inline question whose exit animation reports no end', () => {
  it('gives its place back to the trigger after the exit time', () => {
    render(<Question />);
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    act(() => vi.advanceTimersByTime(1000));

    expect(screen.getByRole('button', { name: 'Ask' })).toBeTruthy();
    expect(screen.queryByText('This deletes it.')).toBeNull();
  });

  it('asks again after the trigger came back that way', () => {
    render(<Question />);
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    act(() => vi.advanceTimersByTime(1000));

    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));

    expect(screen.getByText('This deletes it.')).toBeTruthy();
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByText('This deletes it.')).toBeTruthy();
  });
});
