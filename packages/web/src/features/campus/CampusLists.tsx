/**
 * Sub-panels for the Campus screen: Cinema (U-Kino, TU-Film, HM Kino with posters),
 * ZHS Sports (real spot counts, categories, locations, localized summaries), LMU News (with thumbnails),
 * and searchable Official Portals + Student Benefits (with faculty relevance & category filter).
 */
import { useMemo, useState } from 'react';
import { plural, t } from '@lingui/core/macro';
import { Dumbbell, ExternalLink, Film, Link2, Newspaper } from 'lucide-react';
import {
  isUpcomingScreening,
  normalizeSearchText,
  type BenefitCategory,
  type CinemaHost,
  type CinemaScreening,
  type NewsArticle,
  type ResourceLink,
  type SportCourse,
  type StudentBenefit,
} from '@wandelgang/shared';
import { Segmented, Switch, type SegmentedOption } from '../../components/ui/Controls.tsx';
import { ICON_SIZE } from '../../components/ui/iconSizes.ts';
import { EmptyState, SearchField, SectionHeading, StatusBadge } from '../../components/ui/Primitives.tsx';
import { formatIsoDate, pickLocalized, useActiveLanguage } from '../../i18n/index.ts';
import { usePreferencesStore } from '../../store/preferencesStore.ts';

function SafeThumbnail({ src, aspectClass }: { src: string; aspectClass: string }) {
  const [hidden, setHidden] = useState<boolean>(false);
  if (hidden) return null;
  return (
    <div className={`overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] ${aspectClass}`}>
      <img src={src} alt="" loading="lazy" onError={() => setHidden(true)} className="h-full w-full object-cover" />
    </div>
  );
}

export function CinemaPanel({ screenings }: { screenings: readonly CinemaScreening[] }) {
  const locale = useActiveLanguage();
  const [host, setHost] = useState<'all' | CinemaHost>('all');
  const [period, setPeriod] = useState<'upcoming' | 'all'>('upcoming');

  const filtered = useMemo(() => {
    const base = period === 'upcoming' ? screenings.filter((item) => isUpcomingScreening(item)) : screenings;
    return host === 'all' ? base : base.filter((item) => item.host === host);
  }, [screenings, host, period]);

  const periodOptions: SegmentedOption<'upcoming' | 'all'>[] = [
    { value: 'upcoming', label: t`Upcoming` },
    { value: 'all', label: t`All` },
  ];

  const hostOptions: SegmentedOption<'all' | CinemaHost>[] = [
    { value: 'all', label: t`All cinemas` },
    { value: 'lmu', label: 'U-Kino (LMU)' },
    { value: 'tum', label: 'TU-Film (TUM)' },
    { value: 'hm', label: 'HM Kino (HM)' },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented options={periodOptions} value={period} onChange={setPeriod} ariaLabel={t`Filter cinema dates`} />
        <Segmented options={hostOptions} value={host} onChange={setHost} ariaLabel={t`Filter cinema host`} />
      </div>
      {filtered.length > 0 ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((screening) => (
            <article
              key={screening.id}
              className="motion-row flex flex-col justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-4 shadow-sm"
            >
              <div className="flex gap-3">
                {screening.posterUrl && (
                  <div className="w-20 shrink-0">
                    <SafeThumbnail src={screening.posterUrl} aspectClass="aspect-[2/3]" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge tone="accent" label={screening.cinemaName} />
                    {screening.isOriginalVersion && <StatusBadge tone="info" label="OV" />}
                  </div>
                  <h2 className="mt-2 type-title text-[var(--text-strong)]">{screening.title}</h2>
                  <p className="mt-1 type-body text-[var(--text-muted)]">
                    {formatIsoDate(screening.date, locale)} · {screening.location}
                    {screening.director ? ` · ${screening.director}` : ''}
                    {screening.year ? ` (${screening.year})` : ''}
                  </p>
                  {screening.description && <p className="mt-1 line-clamp-3 type-caption text-[var(--text)]">{screening.description}</p>}
                </div>
              </div>
              <div>
                <a
                  href={screening.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="motion-press inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--border-control)] bg-[var(--surface-raised)] px-3 type-body-medium text-[var(--accent-text)] hover:bg-[var(--hover)]"
                >
                  <ExternalLink size={ICON_SIZE.xs} aria-hidden="true" />
                  <span>{t`Details`}</span>
                </a>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<Film size={ICON_SIZE.md} aria-hidden="true" />}
          message={
            period === 'upcoming'
              ? t`No upcoming campus cinema screenings are available right now.`
              : t`No campus cinema screenings are available right now.`
          }
        />
      )}
    </div>
  );
}

function sportBadgeLabel(course: SportCourse): string {
  if (typeof course.availableSpots === 'number') {
    if (course.availableSpots === 0) return t`Booked out`;
    return plural(course.availableSpots, { one: '# spot free', other: '# spots free' });
  }
  return course.isAvailable ? t`Available` : t`Check ZHS`;
}

export function SportsPanel({ courses }: { courses: readonly SportCourse[] }) {
  const locale = useActiveLanguage();
  const isEnglish = !locale.startsWith('de');
  const [search, setSearch] = useState<string>('');
  const [onlyAvailable, setOnlyAvailable] = useState<boolean>(false);

  const filtered = useMemo(() => {
    const norm = normalizeSearchText(search);
    return courses.filter((course) => {
      if (onlyAvailable && !course.isAvailable) return false;
      if (norm.length > 0) {
        const hay = normalizeSearchText(
          `${course.title} ${course.titleEn ?? ''} ${course.category ?? ''} ${course.location ?? ''} ${course.summary ?? ''}`
        );
        if (!hay.includes(norm)) return false;
      }
      return true;
    });
  }, [courses, search, onlyAvailable]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="w-full lg:max-w-md">
          <SearchField
            value={search}
            onChange={setSearch}
            placeholder={t`Search ZHS sports, categories, or locations`}
            ariaLabel={t`Search ZHS sports courses`}
          />
        </div>
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] px-4 py-3">
          <div className="flex items-center gap-2">
            <Dumbbell size={ICON_SIZE.sm} aria-hidden="true" className="shrink-0 text-[var(--text-muted)]" />
            <div>
              <label htmlFor="sports-available-only" className="block type-body-medium text-[var(--text-strong)]">
                {t`Bookable courses only`}
              </label>
              <p id="sports-available-desc" className="type-caption text-[var(--text-muted)]">
                {onlyAvailable ? t`On. Only courses with open booking status are shown.` : t`Off. All listed ZHS Munich courses are shown.`}
              </p>
            </div>
          </div>
          <Switch
            id="sports-available-only"
            ariaLabel={t`Bookable courses only`}
            ariaDescribedBy="sports-available-desc"
            checked={onlyAvailable}
            onChange={setOnlyAvailable}
          />
        </div>
      </div>

      {filtered.length > 0 ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.slice(0, 120).map((course) => {
            const title = isEnglish && course.titleEn ? course.titleEn : course.title;
            const summary = isEnglish && course.summaryEn ? course.summaryEn : course.summary;
            return (
              <a
                key={course.id}
                href={course.url}
                target="_blank"
                rel="noopener noreferrer"
                className="motion-row motion-press flex flex-col justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-4 shadow-sm hover:border-[var(--accent-border)]"
              >
                <div className="min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <p className="type-body-medium text-[var(--text-strong)]">{title}</p>
                    <ExternalLink size={ICON_SIZE.xs} aria-hidden="true" className="mt-1 shrink-0 text-[var(--accent-text)]" />
                  </div>
                  {(course.category ?? course.location) && (
                    <p className="mt-0.5 truncate type-caption text-[var(--text-muted)]">
                      {[course.category, course.location].filter(Boolean).join(' · ')}
                    </p>
                  )}
                  {summary && <p className="mt-1 line-clamp-2 type-caption text-[var(--text)]">{summary}</p>}
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <StatusBadge tone={course.isAvailable ? 'success' : 'warning'} label={sportBadgeLabel(course)} />
                </div>
              </a>
            );
          })}
        </div>
      ) : (
        <EmptyState
          icon={<Dumbbell size={ICON_SIZE.md} aria-hidden="true" />}
          message={t`No ZHS sports courses match your current search.`}
          actionLabel={search || onlyAvailable ? t`Clear filters` : undefined}
          onAction={
            search || onlyAvailable
              ? () => {
                  setSearch('');
                  setOnlyAvailable(false);
                }
              : undefined
          }
        />
      )}
    </div>
  );
}

export function NewsPanel({ articles }: { articles: readonly NewsArticle[] }) {
  const locale = useActiveLanguage();
  const isEnglish = !locale.startsWith('de');

  if (articles.length === 0) {
    return (
      <EmptyState
        icon={<Newspaper size={ICON_SIZE.md} aria-hidden="true" />}
        message={t`No LMU newsroom articles are available right now.`}
      />
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      {articles.map((article) => {
        const title = isEnglish && article.titleEn ? article.titleEn : article.title;
        const teaser = isEnglish && article.teaserEn ? article.teaserEn : article.teaser;
        return (
          <article
            key={article.id}
            className="motion-row flex flex-col justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-4 shadow-sm"
          >
            <div className="flex flex-col gap-2">
              {article.imageUrl && <SafeThumbnail src={article.imageUrl} aspectClass="aspect-[16/9]" />}
              <div>
                <p className="type-caption text-[var(--text-muted)]">{formatIsoDate(article.publishedAt, locale)}</p>
                <h2 className="mt-1 type-title text-[var(--text-strong)]">{title}</h2>
                {teaser && <p className="mt-1 type-body text-[var(--text)]">{teaser}</p>}
              </div>
            </div>
            <div>
              <a
                href={article.url}
                target="_blank"
                rel="noopener noreferrer"
                className="motion-press inline-flex min-h-9 items-center gap-1.5 type-body-medium text-[var(--accent-text)] hover:underline"
              >
                <span>{t`Read on lmu.de`}</span>
                <ExternalLink size={ICON_SIZE.xs} aria-hidden="true" />
              </a>
            </div>
          </article>
        );
      })}
    </div>
  );
}

type BenefitFilter = 'all' | BenefitCategory;

export function LinksAndBenefitsPanel({ links, benefits }: { links: readonly ResourceLink[]; benefits: readonly StudentBenefit[] }) {
  const locale = useActiveLanguage();
  const facultyId = usePreferencesStore((s) => s.facultyId);
  const [search, setSearch] = useState<string>('');
  const [benefitCat, setBenefitCat] = useState<BenefitFilter>('all');

  const norm = normalizeSearchText(search);
  const filteredLinks = useMemo(() => {
    const matches = links.filter((item) => {
      if (!norm) return true;
      return normalizeSearchText(`${item.title.en} ${item.title.de} ${item.description.en} ${item.description.de}`).includes(norm);
    });
    if (!facultyId) return matches;
    return [...matches].sort((a, b) => {
      const aHit = a.facultyIds.includes(facultyId) ? 0 : 1;
      const bHit = b.facultyIds.includes(facultyId) ? 0 : 1;
      return aHit - bHit;
    });
  }, [links, norm, facultyId]);

  const filteredBenefits = useMemo(
    () =>
      benefits.filter((item) => {
        if (benefitCat !== 'all' && item.category !== benefitCat) return false;
        if (!norm) return true;
        return normalizeSearchText(`${item.title.en} ${item.title.de} ${item.description.en} ${item.description.de}`).includes(norm);
      }),
    [benefits, benefitCat, norm]
  );

  const benefitOptions: SegmentedOption<BenefitFilter>[] = [
    { value: 'all', label: t`All` },
    { value: 'transport', label: t`Transport` },
    { value: 'software', label: t`Software` },
    { value: 'culture', label: t`Culture` },
    { value: 'media', label: t`Media` },
    { value: 'sports', label: t`Sports` },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="w-full sm:max-w-md">
        <SearchField
          value={search}
          onChange={setSearch}
          placeholder={t`Search portals and student benefits`}
          ariaLabel={t`Search portals and student benefits`}
        />
      </div>

      <section className="flex flex-col gap-3">
        <SectionHeading>{t`Official LMU portals`}</SectionHeading>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filteredLinks.map((item) => {
            const isFacultyMatch = Boolean(facultyId && item.facultyIds.includes(facultyId));
            return (
              <a
                key={item.id}
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="motion-row motion-press flex items-start justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-4 shadow-sm hover:border-[var(--accent-border)]"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h2 className="type-title text-[var(--text-strong)]">{pickLocalized(item.title, locale)}</h2>
                    {isFacultyMatch && <StatusBadge tone="accent" label={t`Your faculty`} />}
                  </div>
                  <p className="mt-1 type-body text-[var(--text-muted)]">{pickLocalized(item.description, locale)}</p>
                </div>
                <Link2 size={ICON_SIZE.sm} aria-hidden="true" className="mt-0.5 shrink-0 text-[var(--accent-text)]" />
              </a>
            );
          })}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SectionHeading>{t`Student benefits`}</SectionHeading>
          <Segmented
            options={benefitOptions}
            value={benefitCat}
            onChange={setBenefitCat}
            size="sm"
            ariaLabel={t`Filter student benefits`}
          />
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filteredBenefits.map((item) => (
            <a
              key={item.id}
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="motion-row motion-press flex items-start justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-4 shadow-sm hover:border-[var(--accent-border)]"
            >
              <div>
                <h2 className="type-title text-[var(--text-strong)]">{pickLocalized(item.title, locale)}</h2>
                <p className="mt-1 type-body text-[var(--text-muted)]">{pickLocalized(item.description, locale)}</p>
              </div>
              <ExternalLink size={ICON_SIZE.sm} aria-hidden="true" className="mt-0.5 shrink-0 text-[var(--accent-text)]" />
            </a>
          ))}
        </div>
      </section>
    </div>
  );
}
