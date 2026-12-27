/**
 * Deleting a schedule entry or a grade asks in the entry's row first (S12): the trash button only asks, and only the
 * confirm button deletes. One row asks at a time; another row's trash button, Cancel and Escape end the question. The
 * focus goes to the confirm button and, after Cancel or Escape, back to the trash button. The row has to wrap
 * (`flex-wrap`): the question takes a line of its own, so the entry stays readable and a double tap deletes nothing.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { t } from '@lingui/core/macro';
import { Trash2 } from 'lucide-react';
import { IconButton } from '../../components/ui/Controls.tsx';
import { ICON_SIZE } from '../../components/ui/iconSizes.ts';
import { InlineConfirm } from '../../components/ui/InlineConfirm.tsx';

/** Holds which entry of one list is asked about and returns what that entry's `DeleteEntry` needs. */
export function useDeleteQuestion(remove: (id: string) => void) {
  const [askedId, setAskedId] = useState<string | null>(null);
  return (id: string) => ({
    asking: askedId === id,
    onAsk: () => setAskedId(id),
    onCancel: () => setAskedId(null),
    onDelete: () => {
      setAskedId(null);
      remove(id);
    },
  });
}

export function DeleteEntry({
  name,
  asking,
  onAsk,
  onCancel,
  onDelete,
}: {
  /** The entry's own title, which the buttons' accessible names carry. */
  name: string;
  asking: boolean;
  onAsk: () => void;
  onCancel: () => void;
  onDelete: () => void;
}) {
  const trashRef = useRef<HTMLButtonElement>(null);
  const handsFocusBack = useRef(false);

  const cancel = useCallback(() => {
    handsFocusBack.current = true;
    onCancel();
  }, [onCancel]);

  // A disabled button cannot take the focus, so it gets it back only once the question has ended
  useEffect(() => {
    if (asking || !handsFocusBack.current) return;
    handsFocusBack.current = false;
    trashRef.current?.focus();
  }, [asking]);

  useEffect(() => {
    if (!asking) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') cancel();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [asking, cancel]);

  return (
    <>
      <IconButton ref={trashRef} label={t`Remove ${name}`} size="sm" disabled={asking} onClick={onAsk}>
        <Trash2 size={ICON_SIZE.sm} aria-hidden="true" />
      </IconButton>
      <InlineConfirm
        open={asking}
        className="w-full items-end"
        confirmLabel={t`Delete`}
        confirmName={t`Delete ${name}`}
        focusConfirm
        onConfirm={onDelete}
        onCancel={cancel}
      />
    </>
  );
}
