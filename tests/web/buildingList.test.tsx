/**
 * Roomfinder building presentation (S2): the pinned map-mode card keeps the full name and location
 * above its two actions instead of truncating them to an ellipsis, and a selected row is announced.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { BuildingSummary } from '@wandelgang/shared';
import { BuildingRow, PinnedBuildingCard } from '../../packages/web/src/features/rooms/BuildingList.tsx';

const BUILDING: BuildingSummary = {
  id: 'bt0203',
  buildingCode: 'bw0200',
  streetId: 'st-schelling',
  streetName: 'Schellingstraße',
  title: 'Schellingstr. 12 (K)',
  aliases: [],
  address: 'Schellingstr. 12, 80799 München',
  coordinates: { latitude: 48.1502, longitude: 11.5796 },
  floorCount: 2,
  roomCount: 251,
  roomfinderUrl: 'https://www.lmu.de/raumfinder/index.html#/building/bw0200/map',
};

describe('PinnedBuildingCard', () => {
  it('shows the full name and location above both actions and keeps the favorite star', () => {
    const onShowFloors = vi.fn();
    const onToggleFav = vi.fn();
    render(<PinnedBuildingCard building={BUILDING} isFav={false} onToggleFav={onToggleFav} onShowFloors={onShowFloors} />);

    const title = screen.getByText('Schellingstr. 12 (K)');
    expect(title).toBeInTheDocument();
    expect(title.className).not.toContain('truncate');
    expect(screen.getByText('Schellingstr. 12, 80799 München · 251 rooms')).toBeInTheDocument();

    const showFloors = screen.getByRole('button', { name: 'Show floors' });
    expect(showFloors).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Official Roomfinder' })).toHaveAttribute('href', BUILDING.roomfinderUrl);

    fireEvent.click(showFloors);
    expect(onShowFloors).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole('button', { name: 'Save Schellingstr. 12 (K) as favorite' }));
    expect(onToggleFav).toHaveBeenCalledOnce();
  });
});

describe('BuildingRow', () => {
  it('announces the selected building and keeps the favorite action', () => {
    const onSelect = vi.fn();
    const onToggleFav = vi.fn();
    render(<BuildingRow building={BUILDING} selected isFav={false} onSelect={onSelect} onToggleFav={onToggleFav} />);

    const row = screen.getByRole('button', { name: /^Schellingstr\. 12 \(K\)/ });
    expect(row).toHaveAttribute('aria-current', 'true');

    fireEvent.click(row);
    fireEvent.click(screen.getByRole('button', { name: 'Save Schellingstr. 12 (K) as favorite' }));
    expect(onSelect).toHaveBeenCalledOnce();
    expect(onToggleFav).toHaveBeenCalledOnce();
  });
});
