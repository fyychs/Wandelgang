/**
 * The question asked in place before something is deleted (S12): a destructive confirm and a Cancel, with an optional
 * sentence on what goes. The reset in Settings and the delete of a schedule entry or a grade ask with it, so both look
 * and move alike: it fades in and, once closed, fades out faster before it is removed (S26).
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { t } from '@lingui/core/macro';
import { Button } from './Controls.tsx';

/** Past the row's exit (`--duration-row-out`, 140 ms), so the animation's own end comes first wherever it is reported. */
const EXIT_FALLBACK_MS = 300;

export function InlineConfirm({
  open,
  trigger = null,
  message,
  confirmLabel,
  confirmName,
  focusConfirm = false,
  onConfirm,
  onCancel,
  className = '',
}: {
  open: boolean;
  /** What stands in this place while nothing is asked. */
  trigger?: ReactNode;
  message?: string;
  confirmLabel: string;
  /** The confirm button's accessible name, where its visible label alone does not say what goes. */
  confirmName?: string;
  /** Moves the focus to the confirm button when the question appears. */
  focusConfirm?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  className?: string;
}) {
  // `gone` differs from `never` so that the trigger fades back in after a question, but not when the screen opens
  const [question, setQuestion] = useState<'never' | 'shown' | 'gone'>('never');
  if (open && question !== 'shown') setQuestion('shown');

  const confirmRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (open && focusConfirm) confirmRef.current?.focus();
  }, [open, focusConfirm]);

  // The end of the exit animation usually removes the question. With reduced motion it lasts 0 ms, and Chromium did not
  // always report that end (1 of 6 Playwright runs): the faded question then held the trigger's place for good
  useEffect(() => {
    if (open || question !== 'shown') return;
    const fallback = setTimeout(() => setQuestion('gone'), EXIT_FALLBACK_MS);
    return () => clearTimeout(fallback);
  }, [open, question]);

  if (question === 'never') return trigger;
  if (question === 'gone') return trigger && <div className="motion-row">{trigger}</div>;

  return (
    <div
      className={`${open ? 'motion-row' : 'motion-row-out'} flex flex-col gap-2 ${className}`}
      // While it fades out it can no longer be reached. `inert` alone does that; Chromium refuses `aria-hidden` here,
      // because the button just tapped still has the focus
      inert={!open}
      onAnimationEnd={() => {
        if (!open) setQuestion('gone');
      }}
    >
      {/* Only the sentence is capped: a cap on the whole question wraps the buttons, whose German labels need 298 px */}
      {message && <p className="type-body text-[var(--text)] sm:max-w-72">{message}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button ref={confirmRef} variant="destructive" size="md" aria-label={confirmName} onClick={onConfirm}>
          {confirmLabel}
        </Button>
        <Button variant="secondary" size="md" onClick={onCancel}>
          {t`Cancel`}
        </Button>
      </div>
    </div>
  );
}
