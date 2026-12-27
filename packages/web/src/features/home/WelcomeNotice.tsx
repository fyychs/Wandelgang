/**
 * Welcome card at the top of Home, shown the first time the app opens on a device (S12: inline, never a blocking
 * dialog). It says what Wandelgang is, that it is young, where the source code is, and, in a browser tab, how to
 * install the app so iOS does not delete its data after seven days unused, and that the imprint and the privacy policy
 * are always at the foot of each tab (S47). Once dismissed it stays gone on this device, and so does the separate note
 * on the legal links (onceNotices.ts). Dismissing folds the card away with the row exit motion instead of cutting it (S26).
 */
import { t } from '@lingui/core/macro';
import { ExternalLink, Info } from 'lucide-react';
import { SOURCE_CODE_URL } from '@wandelgang/shared';
import { Button } from '../../components/ui/Controls.tsx';
import { LegalLinks } from '../../components/layout/LegalLinks.tsx';
import { ICON_SIZE } from '../../components/ui/iconSizes.ts';
import { isStandaloneApp } from '../../lib/storagePersistence.ts';
import { isDismissed, LEGAL_LINKS_STORAGE_KEY, useOnceNotice, WELCOME_STORAGE_KEY } from './onceNotices.ts';

export function WelcomeNotice() {
  const notice = useOnceNotice(() => !isDismissed(WELCOME_STORAGE_KEY), [WELCOME_STORAGE_KEY, LEGAL_LINKS_STORAGE_KEY]);
  if (notice.state === 'gone') return null;

  return (
    <div className={notice.state === 'leaving' ? 'motion-fold-out' : 'motion-row'} onAnimationEnd={notice.onAnimationEnd}>
      <section
        aria-label={t`Welcome to Wandelgang`}
        className="flex flex-col gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-4 sm:flex-row sm:items-start sm:justify-between"
      >
        <div className="flex min-w-0 items-start gap-2">
          <span className="flex h-5 shrink-0 items-center text-[var(--accent-text)]">
            <Info size={ICON_SIZE.sm} aria-hidden="true" />
          </span>
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="type-body-medium text-[var(--text-strong)]">{t`Welcome to Wandelgang`}</h2>
            <p className="type-body text-[var(--text)]">
              {t`Wandelgang is an alternative to an app that many students liked and that its developers have since switched off. It is an independent student project and is not affiliated with LMU Munich or LMU Students.`}
            </p>
            <p className="type-body text-[var(--text)]">{t`It was built in two days, so expect rough edges.`}</p>
            <p className="type-body text-[var(--text)]">{t`The source code is on GitHub. You can also find the link in Settings.`}</p>
            <p className="type-body text-[var(--text)]">{t`The imprint and the privacy policy are always at the foot of each tab.`}</p>
            {!isStandaloneApp() && (
              <p className="type-body text-[var(--text)]">
                {t`To keep your schedule and grades, install the app. On iPhone, open it in Safari, tap the share icon, then Add to Home Screen. On Android, most Chromium-based browsers such as Chrome offer Install app in their menu.`}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 type-label">
              <a
                href={SOURCE_CODE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="touch-area inline-flex w-fit items-center gap-1 text-[var(--accent-text)] underline-offset-2 hover:underline"
              >
                {t`Source code on GitHub`}
                <ExternalLink size={ICON_SIZE.xs} aria-hidden="true" />
              </a>
              <span className="text-[var(--text-muted)]">
                <LegalLinks />
              </span>
            </div>
          </div>
        </div>
        <Button onClick={notice.dismiss} className="self-end sm:self-start">
          {t`Got it`}
        </Button>
      </section>
    </div>
  );
}
