/**
 * Campus life hub uniting Munich student cinemas (U-Kino, TU-Film, HM Kino), ZHS Munich university
 * sports, LMU Newsroom articles, student clubs & Fachschaften, official LMU portals, and benefits.
 */
import { useState } from 'react';
import { t } from '@lingui/core/macro';
import { Dumbbell, Film, Link2, Newspaper, Users } from 'lucide-react';
import { Segmented, type SegmentedOption } from '../../components/ui/Controls.tsx';
import { ICON_SIZE } from '../../components/ui/iconSizes.ts';
import { InlineError, LoadingSkeleton, ScreenToolbar } from '../../components/ui/Primitives.tsx';
import { ScrollFadeList } from '../../components/ui/ScrollFadeList.tsx';
import { fetchCampus } from '../../lib/apiClient.ts';
import { useApiQuery } from '../../lib/useApiQuery.ts';
import { CinemaPanel, LinksAndBenefitsPanel, NewsPanel, SportsPanel } from './CampusLists.tsx';
import { ClubsPanel } from './ClubsPanel.tsx';

type CampusTab = 'cinema' | 'sports' | 'news' | 'clubs' | 'links';

export function CampusView() {
  const query = useApiQuery(fetchCampus, 'campus');
  const [tab, setTab] = useState<CampusTab>('cinema');

  const options: SegmentedOption<CampusTab>[] = [
    { value: 'cinema', label: t`Campus cinema`, icon: <Film size={ICON_SIZE.xs} aria-hidden="true" /> },
    { value: 'sports', label: t`University sports`, icon: <Dumbbell size={ICON_SIZE.xs} aria-hidden="true" /> },
    { value: 'news', label: t`News`, icon: <Newspaper size={ICON_SIZE.xs} aria-hidden="true" /> },
    { value: 'clubs', label: t`Clubs`, icon: <Users size={ICON_SIZE.xs} aria-hidden="true" /> },
    { value: 'links', label: t`Links`, icon: <Link2 size={ICON_SIZE.xs} aria-hidden="true" /> },
  ];

  return (
    <div className="motion-panel flex min-h-0 flex-1 flex-col">
      <header className="flex h-11 shrink-0 items-center justify-between gap-4 border-b border-[var(--border-subtle)] bg-[var(--surface-raised)] px-4 md:px-6">
        <h1 className="type-heading truncate text-[var(--text-strong)]">{t`Campus`}</h1>
      </header>

      <ScreenToolbar>
        <Segmented options={options} value={tab} onChange={setTab} ariaLabel={t`Campus sections`} />
      </ScreenToolbar>

      <ScrollFadeList key={tab} className="flex-1 overflow-y-auto p-4 md:p-6">
        <div key={tab} className="motion-tab flex flex-col gap-5">
          {query.error && <InlineError message={t`Campus feeds could not be loaded.`} onRetry={query.reload} />}
          {query.showSpinner && !query.data && <LoadingSkeleton rows={6} />}

          {query.data && (
            <>
              {tab === 'cinema' && <CinemaPanel screenings={query.data.screenings} />}
              {tab === 'sports' && <SportsPanel courses={query.data.sports} />}
              {tab === 'news' && <NewsPanel articles={query.data.news} />}
              {tab === 'clubs' && <ClubsPanel clubs={query.data.clubs} />}
              {tab === 'links' && <LinksAndBenefitsPanel links={query.data.links} benefits={query.data.benefits} />}
            </>
          )}
        </div>
      </ScrollFadeList>
    </div>
  );
}
