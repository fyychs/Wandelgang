/**
 * The room search switch in the web app (ROOMFINDER_ENABLED, S40): the server's <meta name="wandelgang-roomfinder"
 * content="off"> removes the Roomfinder entry, the Home room search and the schedule's room links, and /rooms shows
 * Home; without the tag everything stays as it was.
 */
import { fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '../../packages/web/src/components/layout/AppShell.tsx';
import { HomeView } from '../../packages/web/src/features/home/HomeView.tsx';
import { PersonalSchedulePanel } from '../../packages/web/src/features/timeline/PersonalSchedulePanel.tsx';
import { isRoomfinderEnabled } from '../../packages/web/src/lib/features.ts';
import { navigateTo, useRouter } from '../../packages/web/src/lib/router.ts';
import { useStudyStore } from '../../packages/web/src/store/studyStore.ts';

function switchRoomfinderOff() {
  const meta = document.createElement('meta');
  meta.name = 'wandelgang-roomfinder';
  meta.content = 'off';
  document.head.append(meta);
}

function addScheduleEntry() {
  fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Linear Algebra II' } });
  fireEvent.change(screen.getByLabelText('Room or building'), { target: { value: 'M 118' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add to schedule' }));
}

describe.each([
  { state: 'on', off: false },
  { state: 'off', off: true },
])('the room search switched $state', ({ off }) => {
  beforeEach(() => {
    if (off) switchRoomfinderOff();
    useStudyStore.getState().resetStudyData();
    // Home loads its cards in the background; an unavailable API keeps this test about the room search alone
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 503 }));
  });

  afterEach(() => {
    document.head.querySelectorAll('meta[name="wandelgang-roomfinder"]').forEach((meta) => meta.remove());
    vi.restoreAllMocks();
    navigateTo('home');
  });

  it('reads the server tag', () => {
    expect(isRoomfinderEnabled()).toBe(!off);
  });

  it('shows or hides the Roomfinder entry in the navigation', () => {
    render(
      <AppShell route="home" onNavigate={() => undefined}>
        <p>Tab content</p>
      </AppShell>
    );
    const sidebar = screen.getByRole('complementary', { name: 'Primary navigation' });
    expect(within(sidebar).queryByRole('button', { name: 'Roomfinder' }) !== null).toBe(!off);
    expect(within(sidebar).getByRole('button', { name: 'Mensa' })).toBeInTheDocument();
    // The phone's bottom bar spreads its tabs over the full width, without an empty column
    const bottomBar = screen.getByRole('navigation', { name: 'Mobile navigation', hidden: true });
    expect(bottomBar).toHaveClass(off ? 'grid-cols-5' : 'grid-cols-6');
  });

  it('opens /rooms as the Roomfinder or, switched off, as Home', () => {
    navigateTo('rooms', 'M 118');
    const { result } = renderHook(() => useRouter());
    expect(result.current.route).toBe(off ? 'home' : 'rooms');
  });

  it('shows or hides the room search on Home', () => {
    render(<HomeView onNavigate={() => undefined} />);
    expect(screen.queryByRole('region', { name: 'Quick room search' }) !== null).toBe(!off);
  });

  it("shows or hides a schedule entry's room link", () => {
    render(<PersonalSchedulePanel onNavigate={() => undefined} />);
    addScheduleEntry();
    expect(useStudyStore.getState().events).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Find M 118' }) !== null).toBe(!off);
  });
});
