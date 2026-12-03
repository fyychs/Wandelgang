/**
 * Shared "Update available" toast at the bottom of the screen (S48, AMSY components/Aktualisierung):
 * sits outside routes and error boundaries so a missing lazy chunk still leaves the notice visible;
 * keeps Reload's label and width unchanged while reloading (stable geometry, S10), wraps the message
 * without truncating the version, and moves in/out on AMSY's motion tokens (S26).
 */
import { t } from '@lingui/core/macro';
import { RotateCw, X } from 'lucide-react';
import { useAppUpdate, type AppUpdateOptions } from '../../lib/appUpdate.ts';
import { LAYER } from '../../lib/layers.ts';
import { Button, IconButton } from '../ui/Controls.tsx';
import { ICON_SIZE } from '../ui/iconSizes.ts';

export function AppUpdateNotice(options: AppUpdateOptions) {
  const { availableVersion, leaving, isReloading, reload, dismiss, onExitAnimationEnd } = useAppUpdate(options);

  if (!availableVersion) return null;

  const version = availableVersion;

  return (
    <div
      style={{ zIndex: LAYER.toast }}
      className="pointer-events-none fixed inset-x-4 bottom-[calc(4rem+env(safe-area-inset-bottom))] flex justify-center md:bottom-[calc(1rem+env(safe-area-inset-bottom))] md:left-[calc(17rem+1rem)]"
    >
      <div
        role="status"
        aria-live="polite"
        onAnimationEnd={(event) => {
          if (event.target === event.currentTarget) onExitAnimationEnd();
        }}
        className={`pointer-events-auto flex w-full max-w-96 items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] py-2 pl-3 pr-2 text-[var(--text-strong)] shadow-2xl ${
          leaving ? 'motion-toast-out' : 'motion-toast-in'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <RotateCw
            size={ICON_SIZE.sm}
            aria-hidden="true"
            className={`shrink-0 ${isReloading ? 'animate-spin motion-reduce:animate-none text-[var(--accent-text)]' : 'text-[var(--text-muted)]'}`}
          />
          <span className="min-w-0 type-body-medium text-[var(--text-strong)]">{t`Update available (v${version})`}</span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <Button variant="primary" size="sm" disabled={isReloading} onClick={() => void reload()}>
            {/* Keep the exact label while reloading (AMSY 1.2.2, S10): a longer string changes button width and wraps German onto three lines. */}
            {t`Reload`}
          </Button>
          <IconButton size="sm" label={t`Dismiss`} onClick={dismiss}>
            <X size={ICON_SIZE.xs} aria-hidden="true" />
          </IconButton>
        </div>
      </div>
    </div>
  );
}
