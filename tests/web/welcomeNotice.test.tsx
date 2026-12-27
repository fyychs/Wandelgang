/**
 * First-visit welcome card on Home: shown until dismissed on this device, links the source code, explains installing
 * the app while it runs in a browser tab, and folds away (removed when its exit animation ends) instead of a cut.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SOURCE_CODE_URL } from '@wandelgang/shared';
import { LEGAL_LINKS_STORAGE_KEY, WELCOME_STORAGE_KEY } from '../../packages/web/src/features/home/onceNotices.ts';
import { WelcomeNotice } from '../../packages/web/src/features/home/WelcomeNotice.tsx';

describe('WelcomeNotice', () => {
  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('greets a first visit and links the source code', () => {
    render(<WelcomeNotice />);

    expect(screen.getByRole('region', { name: 'Welcome to Wandelgang' })).toBeInTheDocument();
    expect(screen.getByText(/alternative to an app that many students liked/)).toBeInTheDocument();
    expect(screen.getByText(/built in two days/)).toBeInTheDocument();
    expect(screen.getByText(/not affiliated with LMU Munich or LMU Students/)).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'Source code on GitHub' });
    expect(link).toHaveAttribute('href', SOURCE_CODE_URL);
    expect(link).toHaveAttribute('target', '_blank');
  });

  it('says where the imprint and the privacy policy always are, with both links (S47)', () => {
    render(<WelcomeNotice />);

    expect(screen.getByText('The imprint and the privacy policy are always at the foot of each tab.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Imprint' })).toHaveAttribute('href', '/imprint.html');
    expect(screen.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy.html');
  });

  it('remembers the dismissal on this device and folds away before it is removed', () => {
    const { container } = render(<WelcomeNotice />);

    fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
    expect(localStorage.getItem(WELCOME_STORAGE_KEY)).toBe('dismissed');
    // The card already said where the legal links are, so the separate note never follows it
    expect(localStorage.getItem(LEGAL_LINKS_STORAGE_KEY)).toBe('dismissed');
    const wrapper = container.firstElementChild;
    expect(wrapper).toHaveClass('motion-fold-out');

    // jsdom lacks AnimationEvent, so React listens for the prefixed event name there; a browser sends animationend.
    if (wrapper) fireEvent(wrapper, new Event('webkitAnimationEnd', { bubbles: true }));
    expect(screen.queryByRole('region', { name: 'Welcome to Wandelgang' })).not.toBeInTheDocument();
  });

  it('explains how to install the app on iPhone and Android while it runs in a browser tab', () => {
    render(<WelcomeNotice />);

    expect(screen.getByText(/On iPhone, open it in Safari, tap the share icon, then Add to Home Screen/)).toBeInTheDocument();
    expect(screen.getByText(/most Chromium-based browsers such as Chrome offer Install app/)).toBeInTheDocument();
  });

  it('leaves out the install hint once the app is installed', () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: true }) as MediaQueryList)
    );
    render(<WelcomeNotice />);

    expect(screen.getByRole('region', { name: 'Welcome to Wandelgang' })).toBeInTheDocument();
    expect(screen.queryByText(/Add to Home Screen/)).not.toBeInTheDocument();
  });

  it('stays hidden once dismissed', () => {
    localStorage.setItem(WELCOME_STORAGE_KEY, 'dismissed');
    render(<WelcomeNotice />);

    expect(screen.queryByRole('region', { name: 'Welcome to Wandelgang' })).not.toBeInTheDocument();
  });
});
