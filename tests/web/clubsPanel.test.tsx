/**
 * ClubsPanel tests (S2): category and search filtering over the clubs.json catalog shape,
 * localized descriptions, contact links, and the filter-reset empty state.
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import type { StudentClub } from '@wandelgang/shared';
import { ClubsPanel } from '../../packages/web/src/features/campus/ClubsPanel.tsx';

function chooseCategory(name: string): void {
  fireEvent.click(screen.getByRole('combobox', { name: 'Filter student clubs' }));
  fireEvent.click(within(screen.getByRole('listbox', { name: 'Filter student clubs' })).getByRole('option', { name }));
}

const CLUBS: StudentClub[] = [
  {
    id: 'fs-informatik',
    name: 'Fachschaft Informatik',
    category: 'council',
    description: { en: 'Computer science student council', de: 'Fachschaft der Informatik' },
    url: 'https://fsinfo.lmu.de',
    email: 'info@fsinfo.lmu.de',
    instagramUrl: null,
    foundingYear: 1985,
    location: 'Oettingenstr. 67',
  },
  {
    id: 'lmu-rocketry',
    name: 'LMU Rocketry',
    category: 'tech',
    description: { en: 'Student rocket engineering team', de: 'Studentisches Raketenteam' },
    url: 'https://rocketry.lmu.de',
    email: null,
    instagramUrl: 'https://instagram.com/lmurocketry',
    foundingYear: null,
    location: null,
  },
  {
    id: 'lmu-orchestra',
    name: 'Academic Orchestra Munich',
    category: 'music',
    description: { en: 'Symphony orchestra for all faculties', de: 'Sinfonieorchester aller Fakultäten' },
    url: 'https://orchestra.lmu.de',
    email: null,
    instagramUrl: null,
    foundingYear: 1958,
    location: 'Geschwister-Scholl-Platz 1',
  },
];

describe('ClubsPanel', () => {
  beforeEach(() => {
    render(<ClubsPanel clubs={CLUBS} />);
  });

  it('renders every club with badges, descriptions, and links', () => {
    expect(screen.getByRole('heading', { name: 'Fachschaft Informatik' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'LMU Rocketry' })).toBeInTheDocument();
    expect(screen.getByText('Computer science student council')).toBeInTheDocument();
    expect(screen.getByText('Symphony orchestra for all faculties')).toBeInTheDocument();
    expect(screen.getByText('Est. 1958')).toBeInTheDocument();
    expect(screen.getByText('Oettingenstr. 67')).toBeInTheDocument();

    const websiteLinks = screen.getAllByRole('link', { name: 'Website' });
    expect(websiteLinks).toHaveLength(3);
    expect(websiteLinks[0]).toHaveAttribute('href', 'https://fsinfo.lmu.de');
    expect(screen.getByRole('link', { name: 'Email' }).getAttribute('href')).toBe('mailto:info@fsinfo.lmu.de');
  });

  it("filters by category in the app's own select", () => {
    chooseCategory('Tech');
    expect(screen.getByRole('heading', { name: 'LMU Rocketry' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Fachschaft Informatik' })).toBeNull();

    chooseCategory('Student council');
    expect(screen.getByRole('heading', { name: 'Fachschaft Informatik' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'LMU Rocketry' })).toBeNull();
  });

  it('searches across name, description, and location', () => {
    fireEvent.change(screen.getByLabelText('Search student clubs'), { target: { value: 'rocket' } });
    expect(screen.getByRole('heading', { name: 'LMU Rocketry' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Academic Orchestra Munich' })).toBeNull();

    fireEvent.change(screen.getByLabelText('Search student clubs'), { target: { value: 'oettingen' } });
    expect(screen.getByRole('heading', { name: 'Fachschaft Informatik' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'LMU Rocketry' })).toBeNull();
  });

  it('shows the empty state with a reset action when nothing matches', () => {
    fireEvent.change(screen.getByLabelText('Search student clubs'), { target: { value: 'xyzzy-none' } });
    expect(screen.getByText('No student clubs match your current filter.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show all clubs' }));
    expect(screen.getByRole('heading', { name: 'Fachschaft Informatik' })).toBeInTheDocument();
  });
});
