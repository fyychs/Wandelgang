/**
 * The active semester's phase today, on Home's semester card and on Semester dates: lecture period, the lecture-free
 * days inside it under their own name from timeline.json, or the semester break.
 */
import { t } from '@lingui/core/macro';
import type { SemesterOverview } from '@wandelgang/shared';
import { StatusBadge } from '../../components/ui/Primitives.tsx';
import { pickLocalized, useActiveLanguage } from '../../i18n/index.ts';

export function SemesterPhaseBadge({ overview }: { overview: SemesterOverview }) {
  const locale = useActiveLanguage();
  if (overview.lectureFreeDays) return <StatusBadge tone="info" label={pickLocalized(overview.lectureFreeDays.title, locale)} />;
  return overview.isLecturePeriod ? (
    <StatusBadge tone="success" label={t`Lecture period`} />
  ) : (
    <StatusBadge tone="info" label={t`Semester break`} />
  );
}
