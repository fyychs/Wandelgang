/**
 * CampusMap tests (S2): basemap.de tiles and attribution, pin rendering, zoom bounds and presets,
 * selection, and the touch-pannable region.
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { BuildingSummary } from '@wandelgang/shared';
import { CampusMap } from '../../packages/web/src/features/rooms/CampusMap.tsx';

/** The map's areas are the app's own select (AMSY check: eight do not fit a segmented row on a phone). */
function areaNames(): (string | null)[] {
  fireEvent.click(screen.getByRole('combobox', { name: 'Map area' }));
  const names = within(screen.getByRole('listbox', { name: 'Map area' }))
    .getAllByRole('option')
    .map((option) => option.textContent);
  fireEvent.keyDown(screen.getByRole('listbox', { name: 'Map area' }), { key: 'Escape' });
  return names;
}

function chooseArea(name: string): void {
  fireEvent.click(screen.getByRole('combobox', { name: 'Map area' }));
  fireEvent.click(within(screen.getByRole('listbox', { name: 'Map area' })).getByRole('option', { name }));
}

const BUILDINGS: BuildingSummary[] = [
  {
    id: 'bt0030',
    buildingCode: 'bw0000',
    streetId: 'st-gsp',
    streetName: 'Geschwister-Scholl-Platz',
    title: 'Geschwister-Scholl-Platz 1',
    aliases: ['Hauptgebäude'],
    address: 'Geschwister-Scholl-Platz 1, 80799 München',
    coordinates: { latitude: 48.15085, longitude: 11.58025 },
    floorCount: 6,
    roomCount: 1260,
    roomfinderUrl: 'https://www.lmu.de/raumfinder/index.html#/building/bw0000/map',
  },
  {
    id: 'bt0203',
    buildingCode: 'bw0200',
    streetId: 'st-schelling',
    streetName: 'Schellingstraße',
    title: 'Schellingstr. 03 (S)',
    aliases: [],
    address: 'Schellingstr. 3, 80799 München',
    coordinates: { latitude: 48.1502, longitude: 11.5796 },
    floorCount: 2,
    roomCount: 40,
    roomfinderUrl: 'https://www.lmu.de/raumfinder/index.html#/building/bw0200/map',
  },
];

function renderMap(overrides: Partial<Parameters<typeof CampusMap>[0]> = {}) {
  const onSelectBuilding = vi.fn();
  const { container } = render(
    <CampusMap buildings={BUILDINGS} selectedBuildingId={null} onSelectBuilding={onSelectBuilding} {...overrides} />
  );
  return { onSelectBuilding, container };
}

describe('CampusMap', () => {
  it('renders the map region, nearby pins, basemap.de tiles, and the required attribution', () => {
    const { container } = renderMap();

    expect(screen.getByRole('region', { name: 'Interactive LMU campus map' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Geschwister-Scholl-Platz 1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Schellingstr. 03 (S)' })).toBeInTheDocument();

    const sources = [...container.querySelectorAll('img')].map((image) => image.getAttribute('src') ?? '');
    expect(sources.length).toBeGreaterThan(0);
    expect(sources.every((src) => src.startsWith('https://sgx.geodatenzentrum.de/wmts_basemapde/'))).toBe(true);
    expect(sources.some((src) => src.includes('openstreetmap.org'))).toBe(false);

    expect(screen.getByRole('link', { name: '© GeoBasis-DE / BKG' })).toHaveAttribute('href', 'https://www.bkg.bund.de');
    expect(screen.getByRole('link', { name: '(2026) CC BY 4.0' })).toHaveAttribute('href', 'https://creativecommons.org/licenses/by/4.0/');
  });

  it('keeps the map pannable on touch screens instead of scrolling the page', () => {
    renderMap();
    expect(screen.getByRole('region', { name: 'Interactive LMU campus map' })).toHaveClass('touch-none');
  });

  it('marks the selected pin as pressed without building a detached action card', () => {
    renderMap({ selectedBuildingId: 'bt0203' });

    expect(screen.getByRole('button', { name: 'Schellingstr. 03 (S)' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('button', { name: 'Show floors' })).not.toBeInTheDocument();
  });

  it('zooms in and out within bounds and offers only the areas that have buildings', () => {
    renderMap();

    expect(screen.getByText('15x')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(screen.getByText('16x')).toBeInTheDocument();

    // Both test buildings are in the city center: no other area is offered, and "All buildings" fits them closely
    expect(areaNames()).toEqual(['City center', 'All buildings']);
    chooseArea('All buildings');
    expect(screen.getByRole('combobox', { name: 'Map area' })).toHaveTextContent('All buildings');
    expect(screen.getByText('17x')).toBeInTheDocument();
  });

  it('adds the outlying areas when buildings are there and zooms out far enough to show them all', () => {
    const outlying: BuildingSummary[] = [
      { ...BUILDINGS[0]!, id: 'bt-gross', title: 'Großhaderner Str. 4', coordinates: { latitude: 48.10926, longitude: 11.45949 } },
      { ...BUILDINGS[0]!, id: 'bt-schleiss', title: 'Sonnenstr. 1', coordinates: { latitude: 48.2462, longitude: 11.5515 } },
    ];
    renderMap({ buildings: [...BUILDINGS, ...outlying] });

    expect(areaNames()).toEqual(['City center', 'Großhadern / Martinsried', 'Oberschleißheim', 'All buildings']);
    chooseArea('All buildings');
    expect(screen.getByText('11x')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Zoom out' })).toBeDisabled();
  });

  it('selects a building when its pin is clicked', () => {
    const { onSelectBuilding } = renderMap();
    // Selection is owned by the screen; the map must not preselect the first building on its own.
    expect(screen.getByRole('button', { name: 'Geschwister-Scholl-Platz 1' })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'Geschwister-Scholl-Platz 1' }));
    expect(onSelectBuilding).toHaveBeenCalledWith('bt0030');
  });
});
