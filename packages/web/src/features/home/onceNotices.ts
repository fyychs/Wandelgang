/**
 * Notes on Home that a device sees until it dismisses them (S12: inline, never a dialog). Two are kept apart:
 * the welcome card, and where the imprint and the privacy policy always are (S47). A new device learns the second
 * inside the welcome card, so dismissing the welcome settles both; a device that dismissed the welcome before the
 * legal links moved to the foot of each tab gets the second once on its own.
 */
import { useState } from 'react';

export const WELCOME_STORAGE_KEY = 'wandelgang_welcome_v1';
export const LEGAL_LINKS_STORAGE_KEY = 'wandelgang_legal_links_v1';

const DISMISSED = 'dismissed';

export function isDismissed(key: string): boolean {
  try {
    return localStorage.getItem(key) === DISMISSED;
  } catch {
    return false;
  }
}

function markDismissed(keys: readonly string[]): void {
  for (const key of keys) {
    try {
      localStorage.setItem(key, DISMISSED);
    } catch {
      // Best effort: without storage the note simply shows again on the next visit.
    }
  }
}

export type NoticeState = 'shown' | 'leaving' | 'gone';

/**
 * State of one note: shown while `isDue` held when Home opened, then folding away after `dismiss` (S26) and gone once
 * the exit animation ends. `dismiss` records every key in `settles`.
 */
export function useOnceNotice(isDue: () => boolean, settles: readonly string[]) {
  const [state, setState] = useState<NoticeState>(() => (isDue() ? 'shown' : 'gone'));
  return {
    state,
    dismiss: (): void => {
      markDismissed(settles);
      setState('leaving');
    },
    onAnimationEnd: (): void => {
      setState((current) => (current === 'leaving' ? 'gone' : current));
    },
  };
}
