/**
 * The imprint and the privacy policy, always one step away (shared rule S47, AMSY components/Rechtstexte "Wo die Links
 * stehen"): in the left sidebar directly below Settings on desktop (>= md), and at the foot of every tab on phones
 * (< md, where there is no sidebar), in label size and text-muted. The pages are standalone documents and open in a tab
 * of their own, like the links in Settings → Legal.
 */
import { t } from '@lingui/core/macro';

// On the links themselves: the app's base rule colors every link in accent-text, which inheritance would not override.
// The touch area reaches over the line around them instead of adding room (AMSY check, "Links below content")
const LINK_CLASS =
  'touch-area inline-flex h-6 items-center text-[var(--text-muted)] underline-offset-2 hover:text-[var(--text-strong)] hover:underline';

/** "Imprint · Privacy" as two links, for the sidebar footer, the foot of a mobile tab, or inside a note. */
export function LegalLinks() {
  return (
    <span className="inline-flex items-center gap-2">
      <a href="/imprint.html" target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
        {t`Imprint`}
      </a>
      <span aria-hidden="true">·</span>
      <a href="/privacy.html" target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
        {t`Privacy`}
      </a>
    </span>
  );
}

/** Left-aligned line directly below Settings in the desktop sidebar (S47); hidden on phones via the parent aside. */
export function SidebarLegalLinks() {
  return (
    <nav aria-label={t`Legal`} className="px-3 pt-1 text-left type-label text-[var(--text-muted)]">
      <LegalLinks />
    </nav>
  );
}

/** Mobile-only line at the foot of every tab, below the scrolling content and above the bottom navigation (S47). */
export function LegalFooter() {
  return (
    <nav aria-label={t`Legal`} className="shrink-0 px-4 py-2 type-label text-[var(--text-muted)] md:hidden">
      <LegalLinks />
    </nav>
  );
}
