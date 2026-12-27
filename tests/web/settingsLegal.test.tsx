/**
 * Settings "Legal" section: the imprint, the privacy policy and the AGPL source code link open in a new tab,
 * and the source link points at the single SOURCE_CODE_URL constant that forks change.
 */
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SOURCE_CODE_URL } from '@wandelgang/shared';
import { DataAndAboutTab } from '../../packages/web/src/features/settings/SettingsDataTab.tsx';

describe('Settings legal links', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('offline')))
    );
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: false }) as MediaQueryList)
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('links the public source code under the AGPL notice', () => {
    render(<DataAndAboutTab />);

    const link = screen.getByRole('link', { name: 'Open source code' });
    expect(link).toHaveAttribute('href', SOURCE_CODE_URL);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByText(/GNU AGPL, version 3 or later/)).toBeInTheDocument();
  });

  it('keeps the non-affiliation note, the imprint and the privacy policy next to it', () => {
    render(<DataAndAboutTab />);

    expect(screen.getByText('Wandelgang is not affiliated with LMU Munich or LMU Students.')).toBeInTheDocument();

    expect(screen.getByRole('link', { name: 'Open imprint' })).toHaveAttribute('href', '/imprint.html');
    expect(screen.getByRole('link', { name: 'Open privacy policy' })).toHaveAttribute('href', '/privacy.html');
    expect(screen.getByRole('link', { name: 'Open software licenses' })).toHaveAttribute('href', '/licenses.txt');
  });
});
