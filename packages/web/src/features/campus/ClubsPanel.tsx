/**
 * LMU student clubs, initiatives, and student councils (Fachschaften) directory powered by
 * the editable clubs.json catalog (ADR 0004), with category filtering and search.
 */
import { useMemo, useState } from 'react';
import { t } from '@lingui/core/macro';
import { ExternalLink, MapPin, Users } from 'lucide-react';
import { normalizeSearchText, type ClubCategory, type StudentClub } from '@wandelgang/shared';
import { CARD } from '../../components/ui/card.ts';
import { buttonClass } from '../../components/ui/Controls.tsx';
import { ICON_SIZE } from '../../components/ui/iconSizes.ts';
import { EmptyState, SearchField, TagBadge } from '../../components/ui/Primitives.tsx';
import { Select, type SelectOption } from '../../components/ui/Select.tsx';
import { pickLocalized, useActiveLanguage } from '../../i18n/index.ts';

type ClubFilter = 'all' | ClubCategory;

function clubCategoryLabel(category: ClubCategory): string {
  switch (category) {
    case 'council':
      return t`Student council`;
    case 'tech':
      return t`Tech`;
    case 'culture':
      return t`Culture`;
    case 'music':
      return t`Music`;
    case 'debate':
      return t`Debate`;
    case 'entrepreneurship':
      return t`Startups`;
    case 'sustainability':
      return t`Sustainability`;
    case 'sports':
      return t`Sports`;
  }
}

export function ClubsPanel({ clubs }: { clubs: readonly StudentClub[] }) {
  const locale = useActiveLanguage();
  const [category, setCategory] = useState<ClubFilter>('all');
  const [search, setSearch] = useState<string>('');

  const filterOptions: SelectOption<ClubFilter>[] = [
    { value: 'all', label: t`All` },
    { value: 'council', label: t`Student council` },
    { value: 'tech', label: t`Tech` },
    { value: 'culture', label: t`Culture` },
    { value: 'music', label: t`Music` },
    { value: 'debate', label: t`Debate` },
    { value: 'entrepreneurship', label: t`Startups` },
    { value: 'sustainability', label: t`Sustainability` },
    { value: 'sports', label: t`Sports` },
  ];

  const filtered = useMemo(() => {
    const norm = normalizeSearchText(search);
    return clubs.filter((club) => {
      if (category !== 'all' && club.category !== category) return false;
      if (norm.length > 0) {
        const hay = normalizeSearchText(
          `${club.name} ${club.description.en} ${club.description.de} ${club.location ?? ''} ${club.category}`
        );
        if (!hay.includes(norm)) return false;
      }
      return true;
    });
  }, [clubs, category, search]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Select
          label={t`Filter student clubs`}
          value={category}
          options={filterOptions}
          onChange={setCategory}
          className="w-full lg:w-56"
        />
        <div className="w-full lg:max-w-xs">
          <SearchField
            value={search}
            onChange={setSearch}
            placeholder={t`Search student clubs or councils`}
            ariaLabel={t`Search student clubs`}
          />
        </div>
      </div>

      {filtered.length > 0 ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((club) => (
            <article key={club.id} className={`motion-row flex flex-col justify-between gap-3 ${CARD} p-4`}>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <TagBadge tone="neutral">{clubCategoryLabel(club.category)}</TagBadge>
                  {club.foundingYear && <TagBadge tone="neutral">{t`Est. ${club.foundingYear}`}</TagBadge>}
                </div>
                <h2 className="mt-2 type-title text-[var(--text-strong)]">{club.name}</h2>
                <p className="mt-1 type-body text-[var(--text)]">{pickLocalized(club.description, locale)}</p>
                {club.location && (
                  <p className="mt-1 flex items-center gap-1 type-description text-[var(--text-muted)]">
                    <MapPin size={ICON_SIZE.xs} aria-hidden="true" className="shrink-0" />
                    <span>{club.location}</span>
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-2 border-t border-[var(--border)] pt-3">
                <a href={club.url} target="_blank" rel="noopener noreferrer" className={buttonClass('link')}>
                  <ExternalLink size={ICON_SIZE.xs} aria-hidden="true" />
                  <span>{t`Website`}</span>
                </a>
                {club.email && (
                  <a href={`mailto:${club.email}`} className={buttonClass('secondary')}>
                    <span>{t`Email`}</span>
                  </a>
                )}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<Users size={ICON_SIZE.xl} aria-hidden="true" />}
          message={t`No student clubs match your current filter.`}
          actionLabel={t`Show all clubs`}
          onAction={() => {
            setCategory('all');
            setSearch('');
          }}
        />
      )}
    </div>
  );
}
