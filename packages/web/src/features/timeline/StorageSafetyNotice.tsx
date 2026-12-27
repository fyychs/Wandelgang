/**
 * Quiet inline notice (S12, S14, S16) on the personal study tools: iOS Safari deletes the
 * script-writable storage of websites unused for seven days of browser use, and
 * navigator.storage.persist() does not exempt a tab from that — only installing the app
 * (Home Screen web apps are exempt) does. Shown only when personal data exists, the app
 * runs in a browser tab, and the notice was not dismissed on this device.
 */
import { useState } from 'react';
import { t } from '@lingui/core/macro';
import { Home, X } from 'lucide-react';
import { CARD } from '../../components/ui/card.ts';
import { IconButton } from '../../components/ui/Controls.tsx';
import { ICON_SIZE } from '../../components/ui/iconSizes.ts';
import { isStandaloneApp } from '../../lib/storagePersistence.ts';
import { useStudyStore } from '../../store/studyStore.ts';

export const SAFETY_NOTICE_STORAGE_KEY = 'wandelgang_storage_notice_v1';

function isDismissedOnDevice(): boolean {
  try {
    return localStorage.getItem(SAFETY_NOTICE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function StorageSafetyNotice() {
  const events = useStudyStore((s) => s.events);
  const grades = useStudyStore((s) => s.grades);
  const [dismissed, setDismissed] = useState<boolean>(isDismissedOnDevice);

  const hasPersonalData = events.length + grades.length > 0;
  if (dismissed || isStandaloneApp() || !hasPersonalData) return null;

  function handleDismiss(): void {
    try {
      localStorage.setItem(SAFETY_NOTICE_STORAGE_KEY, 'true');
    } catch {
      // Best effort: the notice simply reappears if the write fails.
    }
    setDismissed(true);
  }

  return (
    <div
      role="note"
      aria-label={t`Keep your data on this device`}
      className={`motion-row flex items-start justify-between gap-3 ${CARD} p-4`}
    >
      <div className="flex min-w-0 items-start gap-2">
        <span className="flex h-5 shrink-0 items-center text-[var(--accent-text)]">
          <Home size={ICON_SIZE.sm} aria-hidden="true" />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <p className="type-body-medium text-[var(--text-strong)]">{t`Your schedule and grades are stored only on this device.`}</p>
          <p className="type-description text-[var(--text-muted)]">
            {t`Browsers can delete the data of websites you do not use for seven days. Installing this app keeps your data.`}
          </p>
          <p className="type-description text-[var(--text-muted)]">{t`In Safari: tap the share icon, then Add to Home Screen.`}</p>
        </div>
      </div>
      <IconButton label={t`Dismiss storage notice`} size="sm" onClick={handleDismiss}>
        <X size={ICON_SIZE.sm} aria-hidden="true" />
      </IconButton>
    </div>
  );
}
