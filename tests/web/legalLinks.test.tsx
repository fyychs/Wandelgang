/**
 * The legal links (S47): "Imprint · Privacy" at the foot of every tab, and once per device a note that says so. A new
 * device reads it in the welcome card; a device that dismissed the welcome before gets the separate note once.
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { AppShell } from '../../packages/web/src/components/layout/AppShell.tsx';
import { LegalLinksNote } from '../../packages/web/src/features/home/LegalLinksNote.tsx';
import { LEGAL_LINKS_STORAGE_KEY, WELCOME_STORAGE_KEY } from '../../packages/web/src/features/home/onceNotices.ts';
import type { RouteId } from '../../packages/web/src/lib/router.ts';

const ROUTES: RouteId[] = ['home', 'mensa', 'rooms', 'libraries', 'timeline', 'campus', 'settings'];
const NOTE = { name: 'Imprint and privacy policy' };

describe('legal links in the desktop sidebar and at the foot of every mobile tab (S47)', () => {
  it.each(ROUTES)('places Imprint and Privacy below Settings in the sidebar and at the foot of the %s tab', (route) => {
    render(
      <AppShell route={route} onNavigate={() => undefined}>
        <p>Tab content</p>
      </AppShell>
    );

    // Desktop left sidebar: directly below the Settings button, left-aligned
    const sidebar = screen.getByRole('complementary', { name: 'Primary navigation' });
    const sidebarLegal = within(sidebar).getByRole('navigation', { name: 'Legal' });
    const settingsBtn = within(sidebar).getByRole('button', { name: 'Settings' });
    expect(within(sidebarLegal).getByRole('link', { name: 'Imprint' })).toHaveAttribute('href', '/imprint.html');
    expect(within(sidebarLegal).getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy.html');
    expect(within(sidebarLegal).getByRole('link', { name: 'Imprint' })).toHaveClass('text-[var(--text-muted)]');
    expect(settingsBtn.compareDocumentPosition(sidebarLegal) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // Mobile tab footer: hidden on desktop, after the tab's content on phones
    const legal = within(screen.getByRole('main')).getByRole('navigation', { name: 'Legal' });
    expect(legal).toHaveClass('md:hidden');
    expect(within(legal).getByRole('link', { name: 'Imprint' })).toHaveAttribute('href', '/imprint.html');
    expect(within(legal).getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy.html');
    expect(within(legal).getByRole('link', { name: 'Imprint' })).toHaveClass('text-[var(--text-muted)]');
    expect(screen.getByText('Tab content').compareDocumentPosition(legal) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('LegalLinksNote', () => {
  afterEach(() => {
    localStorage.clear();
  });

  it('stays away on a new device, whose welcome card already says it', () => {
    render(<LegalLinksNote />);

    expect(screen.queryByRole('region', NOTE)).not.toBeInTheDocument();
  });

  it('shows once on a device that dismissed the welcome before, with both links', () => {
    localStorage.setItem(WELCOME_STORAGE_KEY, 'dismissed');
    const { container, unmount } = render(<LegalLinksNote />);

    const note = screen.getByRole('region', NOTE);
    expect(within(note).getByText('The imprint and the privacy policy are always at the foot of each tab.')).toBeInTheDocument();
    expect(within(note).getByRole('link', { name: 'Imprint' })).toHaveAttribute('href', '/imprint.html');
    expect(within(note).getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy.html');

    fireEvent.click(within(note).getByRole('button', { name: 'Got it' }));
    expect(localStorage.getItem(LEGAL_LINKS_STORAGE_KEY)).toBe('dismissed');
    const wrapper = container.firstElementChild;
    expect(wrapper).toHaveClass('motion-fold-out');
    // jsdom lacks AnimationEvent, so React listens for the prefixed event name there; a browser sends animationend.
    if (wrapper) fireEvent(wrapper, new Event('webkitAnimationEnd', { bubbles: true }));
    expect(screen.queryByRole('region', NOTE)).not.toBeInTheDocument();

    // Opening Home again on this device: the note does not come back
    unmount();
    render(<LegalLinksNote />);
    expect(screen.queryByRole('region', NOTE)).not.toBeInTheDocument();
  });

  it('does not fold away on its own entrance animation', () => {
    localStorage.setItem(WELCOME_STORAGE_KEY, 'dismissed');
    const { container } = render(<LegalLinksNote />);

    const wrapper = container.firstElementChild;
    if (wrapper) fireEvent(wrapper, new Event('webkitAnimationEnd', { bubbles: true }));
    expect(screen.getByRole('region', NOTE)).toBeInTheDocument();
    expect(localStorage.getItem(LEGAL_LINKS_STORAGE_KEY)).toBeNull();
  });
});
