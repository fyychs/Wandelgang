/**
 * Once per device that dismissed the welcome card before the legal links moved to the foot of each tab: a short note
 * on Home that says where the imprint and the privacy policy always are, with both links (S47; S12: inline, never a
 * dialog). A new device reads the same sentence in the welcome card instead, so it never sees two notes.
 */
import { t } from '@lingui/core/macro';
import { Info } from 'lucide-react';
import { LegalLinks } from '../../components/layout/LegalLinks.tsx';
import { Button } from '../../components/ui/Controls.tsx';
import { ICON_SIZE } from '../../components/ui/iconSizes.ts';
import { isDismissed, LEGAL_LINKS_STORAGE_KEY, useOnceNotice, WELCOME_STORAGE_KEY } from './onceNotices.ts';

export function LegalLinksNote() {
  const notice = useOnceNotice(() => isDismissed(WELCOME_STORAGE_KEY) && !isDismissed(LEGAL_LINKS_STORAGE_KEY), [LEGAL_LINKS_STORAGE_KEY]);
  if (notice.state === 'gone') return null;

  return (
    <div className={notice.state === 'leaving' ? 'motion-fold-out' : 'motion-row'} onAnimationEnd={notice.onAnimationEnd}>
      <section
        aria-label={t`Imprint and privacy policy`}
        className="flex flex-col gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-4 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex min-w-0 items-start gap-2">
          <span className="flex h-5 shrink-0 items-center text-[var(--accent-text)]">
            <Info size={ICON_SIZE.sm} aria-hidden="true" />
          </span>
          <div className="flex min-w-0 flex-col gap-1">
            <p className="type-body text-[var(--text)]">{t`The imprint and the privacy policy are always at the foot of each tab.`}</p>
            <div className="type-label text-[var(--text-muted)]">
              <LegalLinks />
            </div>
          </div>
        </div>
        <Button onClick={notice.dismiss} className="self-end sm:self-center">
          {t`Got it`}
        </Button>
      </section>
    </div>
  );
}
