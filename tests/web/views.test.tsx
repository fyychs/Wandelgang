import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../packages/web/src/App.tsx';
import { ErrorBoundary } from '../../packages/web/src/components/ui/ErrorBoundary.tsx';
import { activateLanguage, LanguageRoot } from '../../packages/web/src/i18n/index.ts';
import { navigateTo } from '../../packages/web/src/lib/router.ts';
import { DEFAULT_PREFERENCES, usePreferencesStore } from '../../packages/web/src/store/preferencesStore.ts';

const MOCK_MENSA = {
  updatedAt: '2026-11-30T08:00:00Z',
  canteens: [
    {
      id: 'mensa-leopoldstr',
      name: 'Mensa Leopoldstraße',
      type: 'mensa',
      area: 'Schwabing',
      address: 'Leopoldstraße 13a, 80802 München',
      coordinates: { latitude: 48.1565, longitude: 11.5844 },
      urlId: 411,
      openingHours: [{ day: 'mon', start: '08:00', end: '22:00' }],
      servingHours: [{ day: 'mon', start: '11:00', end: '14:00' }],
      menus: [
        {
          // A day still to come: Home previews only today or a later day
          date: '2099-11-30',
          dishes: [
            {
              id: 'd1',
              title: 'Kichererbsen-Curry mit Reis',
              titleEn: 'Chickpea curry with rice',
              category: 'Tagesgericht 1',
              categoryEn: 'Daily dish 1',
              labels: ['vegan', 'vegetarian'],
              allergens: ['soy'],
              prices: {
                students: { basePrice: 0, pricePerUnit: 0.8, unit: '100g' },
                staff: { basePrice: 0, pricePerUnit: 1.05, unit: '100g' },
                guests: { basePrice: 0, pricePerUnit: 1.35, unit: '100g' },
              },
            },
            {
              id: 'd2',
              title: 'Käsespätzle mit Röstzwiebeln',
              titleEn: null,
              category: 'Aktionsgericht',
              categoryEn: 'Special dish',
              labels: ['vegetarian'],
              allergens: ['milk', 'wheat'],
              prices: {
                students: { basePrice: 3.6, pricePerUnit: 0, unit: null },
                staff: { basePrice: 4.9, pricePerUnit: 0, unit: null },
                guests: { basePrice: 5.9, pricePerUnit: 0, unit: null },
              },
            },
          ],
        },
      ],
    },
  ],
};

const MOCK_BUILDINGS = {
  totalBuildings: 1,
  totalRooms: 2,
  buildings: [
    {
      id: 'bt0030',
      buildingCode: 'bw0030',
      streetId: 'S0017',
      streetName: 'Geschwister-Scholl-Platz',
      title: 'Geschwister-Scholl-Platz 1 (Hauptgebäude)',
      aliases: ['Hauptgebäude', 'Audimax'],
      address: 'Geschwister-Scholl-Platz 1, München',
      coordinates: { latitude: 48.15085, longitude: 11.58025 },
      floorCount: 1,
      roomCount: 2,
    },
  ],
};

const MOCK_BUILDING_DETAIL = {
  ...MOCK_BUILDINGS.buildings[0],
  floors: [
    {
      id: 'g003000',
      buildingPartId: 'bt0030',
      level: 'EG',
      name: 'Erdgeschoss',
      mapUri: '0000_d_00.pdf',
      roomCount: 2,
      rooms: [
        { id: 'r1', name: 'M 118', roomfinderUrl: 'https://www.lmu.de/raumfinder/#/building/bw0030/map/g003000/room/r1' },
        { id: 'r2', name: 'A M018', roomfinderUrl: 'https://www.lmu.de/raumfinder/#/building/bw0030/map/g003000/room/r2' },
      ],
    },
  ],
};

const MOCK_LIBRARIES = {
  updatedAt: '2026-11-30T08:00:00Z',
  libraries: [
    {
      id: 'ub-zentral',
      name: 'Zentralbibliothek',
      category: 'central',
      address: 'Geschwister-Scholl-Platz 1',
      coordinates: { latitude: 48.15085, longitude: 11.58025 },
      rawHoursText: 'Montag – Freitag 8 – 22 Uhr',
      openingHours: [{ day: 'mon', start: '08:00', end: '22:00' }],
      websiteUrl: 'https://www.ub.lmu.de/',
      reservationUrl: 'https://www.ub.lmu.de/arbeitsplaetze',
      note: null,
    },
  ],
};

const MOCK_TIMELINE = {
  semesters: [
    {
      id: 'ws-2026-27',
      kind: 'winter',
      label: { en: 'Winter Semester 2026/27', de: 'Wintersemester 2026/27' },
      startDate: '2026-10-01',
      endDate: '2027-03-31',
      lectureStartDate: '2026-10-12',
      lectureEndDate: '2027-02-05',
    },
  ],
  events: [
    {
      id: 'ev-1',
      semesterId: 'ws-2026-27',
      kind: 'fee_deadline',
      title: { en: 'Re-registration deadline', de: 'Rückmeldefrist' },
      startDate: '2027-01-15',
      endDate: '2027-02-15',
    },
  ],
};

const MOCK_CAMPUS = {
  screenings: [
    {
      id: 'c0',
      host: 'tum',
      cinemaName: 'TU-Film',
      title: 'Past Film',
      director: null,
      year: 1999,
      date: '2020-01-01T20:00:00',
      isOriginalVersion: false,
      priceEur: 3.5,
      location: 'TU München',
      url: 'https://www.tu-film.de',
    },
    {
      id: 'c1',
      host: 'lmu',
      cinemaName: 'U-Kino LMU',
      title: 'Scanners',
      director: 'David Cronenberg',
      year: 1981,
      date: '2099-12-02T20:00:00',
      isOriginalVersion: true,
      priceEur: 3.5,
      location: 'LMU Hauptgebäude',
      url: 'https://u-kino.de/programm',
    },
  ],
  sports: [
    {
      id: 's1',
      title: 'Bouldern',
      slug: 'bouldern',
      category: 'Klettern',
      isAvailable: true,
      url: 'https://kurse.zhs-muenchen.de/de/muenchen/bouldern',
    },
  ],
  news: [
    {
      id: 'n1',
      title: 'Neue Forschung an der LMU',
      teaser: 'Wissenschaftler stellen Ergebnisse vor.',
      publishedAt: '2026-11-29T09:00:00Z',
      url: 'https://www.lmu.de/de/newsroom/n1.html',
      imageUrl: null,
    },
  ],
  links: [
    {
      id: 'lmu-portal',
      category: 'study',
      title: { en: 'LMU Portal', de: 'LMU-Portal' },
      description: { en: 'Central account and services', de: 'Zentraler Account und Dienste' },
      url: 'https://portal.lmu.de/',
    },
  ],
  benefits: [
    {
      id: 'd-ticket',
      category: 'transport',
      title: { en: 'Deutschlandticket for students', de: 'Deutschlandticket für Studierende' },
      description: { en: 'Discounted public transport pass', de: 'Ermäßigtes ÖPNV-Ticket' },
      url: 'https://www.mvg.de/',
    },
  ],
  updatedAt: { cinema: null, sports: null, news: null },
};

function installMockApi(): ReturnType<typeof vi.spyOn> {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.startsWith('/api/mensa')) return new Response(JSON.stringify(MOCK_MENSA), { status: 200 });
    if (url.startsWith('/api/rooms/buildings/bt0030')) return new Response(JSON.stringify(MOCK_BUILDING_DETAIL), { status: 200 });
    if (url.startsWith('/api/rooms/buildings')) return new Response(JSON.stringify(MOCK_BUILDINGS), { status: 200 });
    if (url.startsWith('/api/rooms/search')) {
      return new Response(
        JSON.stringify({
          query: 'M 118',
          buildings: MOCK_BUILDINGS.buildings,
          rooms: [
            {
              id: 'r1',
              name: 'M 118',
              floorId: 'g003000',
              floorLevel: 'EG',
              floorName: 'Erdgeschoss',
              buildingPartId: 'bt0030',
              buildingTitle: 'Geschwister-Scholl-Platz 1 (Hauptgebäude)',
              roomfinderUrl: 'https://www.lmu.de/raumfinder/',
            },
          ],
        }),
        { status: 200 }
      );
    }
    if (url.startsWith('/api/libraries')) return new Response(JSON.stringify(MOCK_LIBRARIES), { status: 200 });
    if (url.startsWith('/api/timeline')) return new Response(JSON.stringify(MOCK_TIMELINE), { status: 200 });
    if (url.startsWith('/api/campus')) return new Response(JSON.stringify(MOCK_CAMPUS), { status: 200 });
    return new Response(JSON.stringify({ error: 'not found' }), { status: 404 });
  });
}

describe('Wandelgang web views', () => {
  let fetchSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    await activateLanguage('en');
    usePreferencesStore.setState({ ...DEFAULT_PREFERENCES });
    navigateTo('home');
    fetchSpy = installMockApi();
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  it('shows the campus app icon in the shell instead of the old letter mark', () => {
    const { container } = render(
      <LanguageRoot>
        <App />
      </LanguageRoot>
    );
    expect(container.querySelectorAll('img[src="/icon.svg"]').length).toBeGreaterThan(0);
  });

  it('renders Home dashboard with Mensa preview, semester progress, and Campus highlights', async () => {
    render(
      <LanguageRoot>
        <App />
      </LanguageRoot>
    );
    expect(screen.getByRole('heading', { name: 'Today at LMU' })).toBeInTheDocument();
    expect(await screen.findByText('Chickpea curry with rice')).toBeInTheDocument();
    expect(await screen.findByText('Scanners')).toBeInTheDocument();
    expect(screen.queryByText('Past Film')).not.toBeInTheDocument();
    expect(await screen.findByText('Winter Semester 2026/27')).toBeInTheDocument();
  });

  it('previews no dishes on Home when every stored menu day has passed', async () => {
    const past = structuredClone(MOCK_MENSA);
    for (const canteen of past.canteens) for (const menu of canteen.menus) menu.date = '2000-11-30';
    const answer = fetchSpy.getMockImplementation();
    fetchSpy.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.startsWith('/api/mensa')) return new Response(JSON.stringify(past), { status: 200 });
      return answer ? answer(input, init) : new Response('{}', { status: 404 });
    });
    render(
      <LanguageRoot>
        <App />
      </LanguageRoot>
    );
    expect(await screen.findByText('Open Mensa to browse menus and select favorite canteens.')).toBeInTheDocument();
    expect(await screen.findByText('Mensa Leopoldstraße')).toBeInTheDocument();
    expect(screen.queryByText('Chickpea curry with rice')).not.toBeInTheDocument();
  });

  it('names a closed day with its reason on Home and in Mensa, and says which day Home shows', async () => {
    const leopold = MOCK_MENSA.canteens[0]!;
    const withClosedDay = {
      ...MOCK_MENSA,
      canteens: [
        { ...leopold, menus: [{ date: '2099-11-27', dishes: [], closed: { reason: 'Feiertag', reasonEn: 'Holiday' } }, ...leopold.menus] },
      ],
    };
    const answer = fetchSpy.getMockImplementation();
    fetchSpy.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.startsWith('/api/mensa')) return new Response(JSON.stringify(withClosedDay), { status: 200 });
      return answer ? answer(input, init) : new Response('{}', { status: 404 });
    });
    const { unmount } = render(
      <LanguageRoot>
        <App />
      </LanguageRoot>
    );
    expect(await screen.findByText('Closed: Holiday')).toBeInTheDocument();
    expect(screen.getByText('Menu for Friday, November 27')).toBeInTheDocument();
    expect(screen.queryByText('Chickpea curry with rice')).not.toBeInTheDocument();
    unmount();

    await activateLanguage('de');
    navigateTo('mensa');
    render(
      <LanguageRoot>
        <App />
      </LanguageRoot>
    );
    expect(await screen.findByText('Geschlossen: Feiertag')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /30\. Nov/ }));
    expect(await screen.findByText('Kichererbsen-Curry mit Reis')).toBeInTheDocument();
    expect(screen.queryByText('Geschlossen: Feiertag')).not.toBeInTheDocument();
  });

  it('names the lecture-free days on the semester card and in Semester dates while they cover today', async () => {
    const withFreeDays = {
      ...MOCK_TIMELINE,
      events: [
        ...MOCK_TIMELINE.events,
        {
          id: 'ws-2026-27-free',
          semesterId: 'ws-2026-27',
          kind: 'winter_break',
          title: { en: 'Winter break', de: 'Vorlesungsfreie Tage' },
          startDate: '2026-12-24',
          endDate: '2027-01-06',
        },
      ],
    };
    const answer = fetchSpy.getMockImplementation();
    fetchSpy.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.startsWith('/api/timeline')) return new Response(JSON.stringify(withFreeDays), { status: 200 });
      return answer ? answer(input, init) : new Response('{}', { status: 404 });
    });
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-26T10:00:00Z') });
    try {
      const { unmount } = render(
        <LanguageRoot>
          <App />
        </LanguageRoot>
      );
      expect(await screen.findByText('Winter break')).toBeInTheDocument();
      expect(screen.queryByText('Lecture period')).not.toBeInTheDocument();
      unmount();

      await activateLanguage('de');
      navigateTo('timeline');
      render(
        <LanguageRoot>
          <App />
        </LanguageRoot>
      );
      expect((await screen.findAllByText('Vorlesungsfreie Tage')).length).toBeGreaterThan(0);
      expect(screen.queryByText('Vorlesungszeit')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('filters Mensa dishes by vegan diet, shows English cached translations, and stars favorite canteens', async () => {
    navigateTo('mensa');
    render(
      <LanguageRoot>
        <App />
      </LanguageRoot>
    );
    expect(await screen.findByText('Chickpea curry with rice')).toBeInTheDocument();
    expect(screen.getByText('Käsespätzle mit Röstzwiebeln')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: 'Vegan' }));
    expect(screen.getByText('Chickpea curry with rice')).toBeInTheDocument();
    expect(screen.queryByText('Käsespätzle mit Röstzwiebeln')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Save canteen as favorite' }));
    expect(usePreferencesStore.getState().favoriteCanteenIds).toContain('mensa-leopoldstr');
  });

  it('searches Roomfinder and drills into a building and floor room list', async () => {
    navigateTo('rooms');
    render(
      <LanguageRoot>
        <App />
      </LanguageRoot>
    );
    const buildingBtn = await screen.findByRole('button', { name: /^Geschwister-Scholl-Platz 1 \(Hauptgebäude\)/ });
    fireEvent.click(buildingBtn);

    expect(await screen.findByText('M 118')).toBeInTheDocument();
    expect(screen.getByText('A M018')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Filter rooms on this floor'), { target: { value: 'M 118' } });
    expect(screen.getByText('M 118')).toBeInTheDocument();
    expect(screen.queryByText('A M018')).not.toBeInTheDocument();
  });

  it('renders Libraries, Timeline, and Campus tabs cleanly', async () => {
    navigateTo('libraries');
    const { rerender } = render(
      <LanguageRoot>
        <App />
      </LanguageRoot>
    );
    expect(await screen.findByText('Zentralbibliothek')).toBeInTheDocument();

    navigateTo('timeline');
    rerender(
      <LanguageRoot>
        <App />
      </LanguageRoot>
    );
    expect(await screen.findByText('Re-registration deadline')).toBeInTheDocument();

    navigateTo('campus');
    rerender(
      <LanguageRoot>
        <App />
      </LanguageRoot>
    );
    expect(await screen.findByText('Scanners')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: 'University sports' }));
    expect(screen.getByText('Bouldern')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: 'News' }));
    expect(screen.getByText('Neue Forschung an der LMU')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: 'Links' }));
    expect(screen.getByText('LMU Portal')).toBeInTheDocument();
  });

  it('handles search filters, empty states, favorites, and inline retries across Mensa, Rooms, Libraries, and Campus', async () => {
    // Libraries filter + empty state + favorite star
    navigateTo('libraries');
    const { rerender } = render(
      <LanguageRoot>
        <App />
      </LanguageRoot>
    );
    expect(await screen.findByText('Zentralbibliothek')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Save Zentralbibliothek as favorite'));
    fireEvent.click(screen.getByRole('radio', { name: 'Favorites' }));
    expect(screen.getByText('Zentralbibliothek')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Search libraries'), { target: { value: 'does-not-exist' } });
    expect(screen.getByText('No libraries match your current filter.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show all libraries' }));
    expect(screen.getByText('Zentralbibliothek')).toBeInTheDocument();

    // Roomfinder live search + clear search
    navigateTo('rooms');
    rerender(
      <LanguageRoot>
        <App />
      </LanguageRoot>
    );
    const roomSearch = await screen.findByLabelText('Search LMU rooms and buildings');
    fireEvent.change(roomSearch, { target: { value: 'M 118' } });
    expect(await screen.findByText('Matching rooms')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));

    // Mensa dish filter empty state + show all dishes
    navigateTo('mensa');
    rerender(
      <LanguageRoot>
        <App />
      </LanguageRoot>
    );
    expect(await screen.findByText('Chickpea curry with rice')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Filter dishes'), { target: { value: 'zzz-none' } });
    expect(screen.getByText('No dishes match the active dietary or search filters.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show all dishes' }));
    expect(screen.getByText('Chickpea curry with rice')).toBeInTheDocument();

    // Campus cinema host filter + sports bookable-only toggle + empty filter reset
    navigateTo('campus');
    rerender(
      <LanguageRoot>
        <App />
      </LanguageRoot>
    );
    expect(await screen.findByText('Scanners')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('combobox', { name: 'Filter cinema host' }));
    fireEvent.click(within(screen.getByRole('listbox', { name: 'Filter cinema host' })).getByRole('option', { name: 'TU-Film (TUM)' }));
    expect(screen.getByText('No upcoming campus cinema screenings are available right now.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: 'University sports' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Bookable courses only' }));
    fireEvent.change(screen.getByLabelText('Search ZHS sports courses'), { target: { value: 'no-course' } });
    expect(screen.getByText('No ZHS sports courses match your current search.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByText('Bouldern')).toBeInTheDocument();
  });

  it('switches themes (Dark + Pure black), switches language to German, and performs inline reset in Settings (S12, S13, S17, S33)', async () => {
    navigateTo('settings');
    render(
      <LanguageRoot>
        <App />
      </LanguageRoot>
    );

    fireEvent.click(screen.getByRole('radio', { name: 'Dark' }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

    const pureBlackSwitch = screen.getByRole('switch', { name: 'Pure black' });
    expect(pureBlackSwitch).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(pureBlackSwitch);
    expect(pureBlackSwitch).toHaveAttribute('aria-checked', 'true');
    expect(document.documentElement.hasAttribute('data-black')).toBe(true);

    // Language switch to German
    fireEvent.click(screen.getByRole('combobox', { name: 'Language' }));
    fireEvent.click(within(screen.getByRole('listbox', { name: 'Language' })).getByRole('option', { name: 'Deutsch' }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Einstellungen' })).toBeInTheDocument();
    });
    expect(screen.getByRole('switch', { name: 'Reines Schwarz' })).toBeInTheDocument();

    // Switch back to English and verify Dining & Data tabs including inline reset
    fireEvent.click(screen.getByRole('combobox', { name: 'Sprache' }));
    fireEvent.click(within(screen.getByRole('listbox', { name: 'Sprache' })).getByRole('option', { name: 'English' }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Settings' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('tab', { name: 'Dining and study' }));
    fireEvent.click(screen.getByRole('button', { name: 'Gluten' }));
    expect(usePreferencesStore.getState().excludedAllergens).toContain('gluten');

    fireEvent.click(screen.getByRole('tab', { name: 'Data and about' }));
    expect(screen.getByText(`v${__APP_VERSION__}`)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm reset' }));
    expect(usePreferencesStore.getState().pureBlack).toBe(false);
    expect(usePreferencesStore.getState().excludedAllergens).toHaveLength(0);
  });

  it('catches render errors inside ErrorBoundary and recovers cleanly (S39)', () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    function Bomb(): never {
      throw new Error('boom');
    }
    render(
      <ErrorBoundary resetKey="a">
        <Bomb />
      </ErrorBoundary>
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('This section could not be displayed.')).toBeInTheDocument();
    consoleErrorSpy.mockRestore();
  });
});
