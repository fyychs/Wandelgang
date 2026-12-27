/**
 * Root application component connecting the History router, AppShell, ErrorBoundary, and all seven feature views.
 */
import { useEffect } from 'react';
import { t } from '@lingui/core/macro';
import { AppShell } from './components/layout/AppShell.tsx';
import { AppUpdateNotice } from './components/layout/AppUpdateNotice.tsx';
import { ErrorBoundary } from './components/ui/ErrorBoundary.tsx';
import { CampusView } from './features/campus/CampusView.tsx';
import { HomeView } from './features/home/HomeView.tsx';
import { LibrariesView } from './features/libraries/LibrariesView.tsx';
import { MensaView } from './features/mensa/MensaView.tsx';
import { RoomfinderView } from './features/rooms/RoomfinderView.tsx';
import { SettingsView } from './features/settings/SettingsView.tsx';
import { TimelineView } from './features/timeline/TimelineView.tsx';
import { useActiveLanguage } from './i18n/index.ts';
import { useRouter, type RouteId } from './lib/router.ts';

function titleForRoute(route: RouteId): string {
  switch (route) {
    case 'home':
      return t`Wandelgang — Campus app for LMU Munich`;
    case 'mensa':
      return t`Mensa · Wandelgang`;
    case 'rooms':
      return t`Roomfinder · Wandelgang`;
    case 'libraries':
      return t`Libraries · Wandelgang`;
    case 'timeline':
      return t`Semester dates · Wandelgang`;
    case 'campus':
      return t`Campus · Wandelgang`;
    case 'settings':
      return t`Settings · Wandelgang`;
  }
}

function ActiveScreen({ route, query, onNavigate }: { route: RouteId; query: string; onNavigate: (next: RouteId, q?: string) => void }) {
  switch (route) {
    case 'home':
      return <HomeView onNavigate={onNavigate} />;
    case 'mensa':
      return <MensaView />;
    case 'rooms':
      return <RoomfinderView initialQuery={query} />;
    case 'libraries':
      return <LibrariesView />;
    case 'timeline':
      return <TimelineView onNavigate={onNavigate} />;
    case 'campus':
      return <CampusView />;
    case 'settings':
      return <SettingsView />;
  }
}

export function App() {
  const { route, query, navigate } = useRouter();
  const locale = useActiveLanguage();

  useEffect(() => {
    document.title = titleForRoute(route);
  }, [route, locale]);

  return (
    <>
      <AppShell route={route} onNavigate={(next) => navigate(next)}>
        <ErrorBoundary resetKey={route}>
          <ActiveScreen route={route} query={query} onNavigate={navigate} />
        </ErrorBoundary>
      </AppShell>
      <AppUpdateNotice />
    </>
  );
}
