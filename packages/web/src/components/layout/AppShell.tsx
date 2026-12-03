/**
 * Full-viewport desktop + mobile application shell (S9, S13, S26, S34, S35):
 * - Desktop (>= md): edge-to-edge full-screen flex layout (`h-dvh w-full`), fixed 17rem left sidebar with 44px header,
 *   ScrollFadeList navigation, and Settings footer with "Imprint · Privacy" directly below it (S47); right column fills
 *   100% of remaining viewport width with a flush 44px top bar.
 * - Mobile (< md): sticky 44px top header bar with Settings IconButton, scrollable content ending with "Imprint · Privacy"
 *   at the foot of every tab (S47), and 48px bottom navigation bar.
 */
import type { ReactNode } from 'react';
import { t } from '@lingui/core/macro';
import { BookOpen, Building2, CalendarDays, Compass, Home, Settings, UtensilsCrossed, WifiOff } from 'lucide-react';
import { isRoomfinderEnabled } from '../../lib/features.ts';
import { LAYER } from '../../lib/layers.ts';
import type { RouteId } from '../../lib/router.ts';
import { useOnlineStatus } from '../../lib/useOnlineStatus.ts';
import { IconButton } from '../ui/Controls.tsx';
import { ICON_SIZE } from '../ui/iconSizes.ts';
import { ScrollFadeList } from '../ui/ScrollFadeList.tsx';
import { LegalFooter, SidebarLegalLinks } from './LegalLinks.tsx';

interface NavItem {
  id: RouteId;
  label: string;
  shortLabel: string;
  icon: ReactNode;
}

function buildPrimaryNav(): NavItem[] {
  return [
    { id: 'home', label: t`Home`, shortLabel: t`Home`, icon: <Home size={ICON_SIZE.md} aria-hidden="true" /> },
    { id: 'mensa', label: t`Mensa`, shortLabel: t`Mensa`, icon: <UtensilsCrossed size={ICON_SIZE.md} aria-hidden="true" /> },
    { id: 'rooms', label: t`Roomfinder`, shortLabel: t`Rooms`, icon: <Building2 size={ICON_SIZE.md} aria-hidden="true" /> },
    { id: 'libraries', label: t`Libraries`, shortLabel: t`Library`, icon: <BookOpen size={ICON_SIZE.md} aria-hidden="true" /> },
    { id: 'timeline', label: t`Semester dates`, shortLabel: t`Dates`, icon: <CalendarDays size={ICON_SIZE.md} aria-hidden="true" /> },
    { id: 'campus', label: t`Campus`, shortLabel: t`Campus`, icon: <Compass size={ICON_SIZE.md} aria-hidden="true" /> },
  ];
}

function BrandMark() {
  // The master icon is a full-bleed square (S49, AMSY components/App-Icon); at 24px, rounded-md (6px) is its 25% radius.
  return <img src="/icon.svg" alt="" width={24} height={24} className="h-6 w-6 shrink-0 rounded-md" />;
}

export function AppShell({ route, onNavigate, children }: { route: RouteId; onNavigate: (next: RouteId) => void; children: ReactNode }) {
  const isOnline = useOnlineStatus();
  const roomfinderEnabled = isRoomfinderEnabled();
  // Six tabs, five while the room search is switched off; the phone's bottom bar has one column per tab
  const primaryNav = buildPrimaryNav().filter((item) => roomfinderEnabled || item.id !== 'rooms');

  return (
    <div className="flex min-h-dvh w-full bg-[var(--bg)] text-[var(--text)] md:h-dvh md:overflow-hidden">
      <a
        href="#main-content"
        style={{ zIndex: LAYER.toast }}
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:rounded-md focus:bg-[var(--accent)] focus:px-3 focus:py-2 focus:text-[var(--on-accent)]"
      >
        {t`Skip to content`}
      </a>

      {/* Desktop left sidebar anchored flush to viewport edge (17rem / 272px wide, 44px header) */}
      <aside
        aria-label={t`Primary navigation`}
        className="hidden w-[17rem] shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--surface)] md:flex"
      >
        <div className="flex h-11 shrink-0 items-center gap-2 border-b border-[var(--border-subtle)] px-4">
          <BrandMark />
          <span className="truncate type-title text-[var(--text-strong)]">Wandelgang</span>
        </div>

        <ScrollFadeList className="flex-1 overflow-y-auto p-2">
          <nav className="flex flex-col gap-1">
            {primaryNav.map((item) => {
              const active = route === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => onNavigate(item.id)}
                  className={`motion-press flex h-9 w-full items-center gap-3 rounded-lg px-3 text-left type-body-medium ${
                    active
                      ? 'bg-[var(--accent-subtle)] text-[var(--accent-text)]'
                      : 'text-[var(--text)] hover:bg-[var(--hover-on-surface)] hover:text-[var(--text-strong)]'
                  }`}
                >
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </ScrollFadeList>

        <div className="shrink-0 border-t border-[var(--border-subtle)] p-2">
          <button
            type="button"
            aria-current={route === 'settings' ? 'page' : undefined}
            onClick={() => onNavigate('settings')}
            className={`motion-press flex h-9 w-full items-center gap-3 rounded-lg px-3 text-left type-body-medium ${
              route === 'settings'
                ? 'bg-[var(--accent-subtle)] text-[var(--accent-text)]'
                : 'text-[var(--text)] hover:bg-[var(--hover-on-surface)] hover:text-[var(--text-strong)]'
            }`}
          >
            <Settings size={ICON_SIZE.md} aria-hidden="true" />
            <span>{t`Settings`}</span>
          </button>
          <SidebarLegalLinks />
        </div>
      </aside>

      {/* Main full-width workspace column */}
      <div className="flex min-w-0 flex-1 flex-col md:overflow-hidden">
        {/* Mobile top header bar (44px) */}
        <header
          style={{ zIndex: LAYER.chrome }}
          className="sticky top-0 box-content flex h-11 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--surface)] px-3 pt-[env(safe-area-inset-top)] md:hidden"
        >
          <div className="flex min-w-0 items-center gap-2">
            <BrandMark />
            <span className="truncate type-title text-[var(--text-strong)]">Wandelgang</span>
          </div>
          <IconButton
            label={t`Settings`}
            size="lg"
            active={route === 'settings'}
            aria-current={route === 'settings' ? 'page' : undefined}
            onClick={() => onNavigate('settings')}
          >
            <Settings size={ICON_SIZE.lg} aria-hidden="true" />
          </IconButton>
        </header>

        {/* Quiet offline banner (S35); the fold animates both directions without a layout cut (S26). */}
        <div className="motion-fold shrink-0" data-open={!isOnline ? 'true' : 'false'} aria-hidden={isOnline}>
          <div>
            <div
              role="status"
              className="flex items-center gap-2 border-b border-[var(--warning-border)] bg-[var(--warning-subtle)] px-4 py-2 type-body text-[var(--warning-text)]"
            >
              <WifiOff size={ICON_SIZE.sm} aria-hidden="true" className="shrink-0" />
              <span>{t`Offline. Saved menus, rooms, and dates stay available on this device.`}</span>
            </div>
          </div>
        </div>

        <main
          id="main-content"
          tabIndex={-1}
          className="flex min-h-0 min-w-0 flex-1 flex-col pb-[calc(4rem+env(safe-area-inset-bottom))] md:overflow-hidden md:pb-0"
        >
          {children}
          <LegalFooter />
        </main>
      </div>

      {/* Mobile bottom navigation bar (48px touch target) */}
      <nav
        aria-label={t`Mobile navigation`}
        style={{ zIndex: LAYER.chrome }}
        className={`fixed inset-x-0 bottom-0 grid ${primaryNav.length === 5 ? 'grid-cols-5' : 'grid-cols-6'} border-t border-[var(--border-subtle)] bg-[var(--surface)] pb-[env(safe-area-inset-bottom)] md:hidden`}
      >
        {primaryNav.map((item) => {
          const active = route === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => onNavigate(item.id)}
              className={`motion-press flex h-12 flex-col items-center justify-center gap-0.5 px-1 ${
                active ? 'text-[var(--accent-text)]' : 'text-[var(--text-muted)]'
              }`}
            >
              {item.icon}
              <span className="type-caption max-w-full truncate">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
