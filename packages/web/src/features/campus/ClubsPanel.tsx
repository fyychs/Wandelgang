/**
 * LMU student clubs, initiatives, and student councils (Fachschaften) directory powered by
 * the editable clubs.json catalog (ADR 0004), with category filtering and search.
 */
import { useMemo, useState } from 'react';
import { t } from '@lingui/core/macro';
import { ExternalLink, MapPin, Users } from 'lucide-react';
import { normalizeSearchText, type ClubCategory, type StudentClub } from '@wandelgang/shared';
import { Segmented, type SegmentedOption } from '../../components/ui/Controls.tsx';
import { ICON_SIZE } from '../../components/ui/iconSizes.ts';
import { EmptyState, SearchField, StatusBadge } from '../../components/ui/Primitives.tsx';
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

  const filterOptions: SegmentedOption<ClubFilter>[] = [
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
        <Segmented options={filterOptions} value={category} onChange={setCategory} ariaLabel={t`Filter student clubs`} />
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
            <article
              key={club.id}
              className="motion-row flex flex-col justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-4 shadow-sm"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge tone="accent" label={clubCategoryLabel(club.category)} />
                  {club.foundingYear && <StatusBadge tone="info" label={t`Est. ${club.foundingYear}`} />}
                </div>
                <h2 className="mt-2 type-title text-[var(--text-strong)]">{club.name}</h2>
                <p className="mt-1 type-body text-[var(--text)]">{pickLocalized(club.description, locale)}</p>
                {club.location && (
                  <p className="mt-1 flex items-center gap-1 type-caption text-[var(--text-muted)]">
                    <MapPin size={ICON_SIZE.xs} aria-hidden="true" className="shrink-0" />
                    <span>{club.location}</span>
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-2 border-t border-[var(--border-subtle)] pt-3">
                <a
                  href={club.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="motion-press inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--border-control)] bg-[var(--surface-raised)] px-3 type-body-medium text-[var(--accent-text)] hover:bg-[var(--hover)]"
                >
                  <ExternalLink size={ICON_SIZE.xs} aria-hidden="true" />
                  <span>{t`Website`}</span>
                </a>
                {club.email && (
                  <a
                    href={`mailto:${club.email}`}
                    className="motion-press inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--border-control)] bg-[var(--surface-raised)] px-3 type-body-medium text-[var(--text)] hover:bg-[var(--hover)]"
                  >
                    <span>{t`Email`}</span>
                  </a>
                )}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<Users size={ICON_SIZE.md} aria-hidden="true" />}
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
