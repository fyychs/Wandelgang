/**
 * Device-local German university GPA (1.0–5.0 ECTS-weighted average) and ECTS progress tracker
 * with per-semester grouping and Zod-validated JSON backup/restore (S16, S38, S39).
 */
import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { t } from '@lingui/core/macro';
import { Award, Download, Plus, Trash2, Upload } from 'lucide-react';
import { computeGradeSummary } from '@wandelgang/shared';
import { Button, IconButton } from '../../components/ui/Controls.tsx';
import { ICON_SIZE } from '../../components/ui/iconSizes.ts';
import { EmptyState, InlineError, SectionHeading, StatusBadge } from '../../components/ui/Primitives.tsx';
import { useActiveLanguage } from '../../i18n/index.ts';
import { useStudyStore } from '../../store/studyStore.ts';
import { downloadTextFile } from './downloadFile.ts';

export function GradesPanel() {
  const locale = useActiveLanguage();
  const grades = useStudyStore((s) => s.grades);
  const targetEcts = useStudyStore((s) => s.targetEcts);
  const setTargetEcts = useStudyStore((s) => s.setTargetEcts);
  const addGrade = useStudyStore((s) => s.addGrade);
  const removeGrade = useStudyStore((s) => s.removeGrade);
  const exportBackupJson = useStudyStore((s) => s.exportBackupJson);
  const importBackupJson = useStudyStore((s) => s.importBackupJson);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [title, setTitle] = useState<string>('');
  const [semester, setSemester] = useState<string>('WS 2026/27');
  const [ectsInput, setEctsInput] = useState<string>('6');
  const [gradeInput, setGradeInput] = useState<string>('1.7');
  const [ungraded, setUngraded] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [backupMessage, setBackupMessage] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);

  const summary = useMemo(() => computeGradeSummary(grades, targetEcts), [grades, targetEcts]);
  const gradeFmt = useMemo(
    () => new Intl.NumberFormat(locale === 'pseudo' ? 'en' : locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    [locale]
  );

  function handleSubmit(event: FormEvent): void {
    event.preventDefault();
    const trimmedTitle = title.trim();
    const trimmedSemester = semester.trim();
    const ects = Number(ectsInput.replace(',', '.'));
    if (!trimmedTitle || !trimmedSemester) {
      setFormError(t`Enter a module title and semester.`);
      return;
    }
    if (!Number.isFinite(ects) || ects < 0.5 || ects > 60) {
      setFormError(t`ECTS credits must be between 0.5 and 60.`);
      return;
    }

    let gradeVal: number | null = null;
    if (!ungraded) {
      const parsedGrade = Number(gradeInput.replace(',', '.'));
      if (!Number.isFinite(parsedGrade) || parsedGrade < 1.0 || parsedGrade > 5.0) {
        setFormError(t`Grade must be between 1.0 and 5.0.`);
        return;
      }
      gradeVal = Math.round(parsedGrade * 10) / 10;
    }

    const result = addGrade({
      title: trimmedTitle,
      semester: trimmedSemester,
      ects,
      grade: gradeVal,
      passed: gradeVal === null || gradeVal <= 4.0,
    });
    if (!result.ok) {
      setFormError(t`This module could not be saved. Check the title and semester.`);
      return;
    }
    setTitle('');
    setFormError(null);
  }

  function handleExportBackup(): void {
    downloadTextFile('wandelgang-study-backup.json', exportBackupJson(), 'application/json;charset=utf-8');
    setBackupError(null);
    setBackupMessage(t`Backup exported as JSON.`);
  }

  function handleImportFile(event: ChangeEvent<HTMLInputElement>): void {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setBackupMessage(null);
      setBackupError(t`The selected file is too large.`);
      return;
    }
    void file.text().then((raw) => {
      const result = importBackupJson(raw);
      if (result.ok) {
        setBackupError(null);
        setBackupMessage(t`Imported ${result.gradeCount} modules and ${result.eventCount} schedule items.`);
      } else {
        setBackupMessage(null);
        setBackupError(t`The selected file is not a valid Wandelgang study backup.`);
      }
    });
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[380px_minmax(0,1fr)] xl:grid-cols-[420px_minmax(0,1fr)]">
      {/* Left column: GPA summary + add module form */}
      <div className="flex flex-col gap-5">
        <section className="flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-4 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="type-caption text-[var(--text-muted)]">{t`ECTS-weighted average`}</p>
              <p className="mt-0.5 type-heading tabular-nums text-[var(--text-strong)]">
                {summary.weightedAverage !== null ? gradeFmt.format(summary.weightedAverage) : '–'}
              </p>
            </div>
            <div className="text-right">
              <p className="type-caption text-[var(--text-muted)]">{t`Earned ECTS`}</p>
              <p className="mt-0.5 type-heading tabular-nums text-[var(--accent-text)]">
                {summary.earnedEcts} / {summary.targetEcts}
              </p>
            </div>
          </div>

          <div
            role="progressbar"
            aria-valuenow={summary.progressPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={t`ECTS progress`}
            className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface)]"
          >
            <div className="motion-progress h-full rounded-full bg-[var(--accent)]" style={{ width: `${summary.progressPercent}%` }} />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="type-caption tabular-nums text-[var(--text-muted)]">{t`${summary.progressPercent}% of target ECTS`}</span>
            <label className="flex items-center gap-1.5 type-caption text-[var(--text-muted)]">
              <span>{t`Target`}</span>
              <select
                aria-label={t`Target ECTS`}
                value={targetEcts}
                onChange={(e) => setTargetEcts(Number(e.target.value))}
                className="h-7 rounded-md border border-[var(--border-control)] bg-[var(--surface)] px-2 type-label text-[var(--text-strong)]"
              >
                <option value={120}>120 ECTS</option>
                <option value={180}>180 ECTS</option>
                <option value={240}>240 ECTS</option>
                <option value={300}>300 ECTS</option>
              </select>
            </label>
          </div>
        </section>

        <form
          onSubmit={handleSubmit}
          className="flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-4 shadow-sm"
        >
          <SectionHeading>{t`Add module`}</SectionHeading>
          <p className="type-caption text-[var(--text-muted)]">{t`Calculated and stored on this device only.`}</p>

          <div className="flex flex-col gap-1">
            <label htmlFor="grade-title" className="type-label text-[var(--text-strong)]">
              {t`Module title`}
            </label>
            <input
              id="grade-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={160}
              placeholder={t`For example Algorithms and Data Structures`}
              className="type-input h-11 rounded-lg border border-[var(--border-control)] bg-[var(--surface)] px-3 text-[var(--text-strong)] sm:h-9 sm:type-body"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor="grade-semester" className="type-label text-[var(--text-strong)]">
                {t`Semester`}
              </label>
              <input
                id="grade-semester"
                type="text"
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                maxLength={40}
                className="type-input h-11 rounded-lg border border-[var(--border-control)] bg-[var(--surface)] px-3 text-[var(--text-strong)] sm:h-9 sm:type-body"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="grade-ects" className="type-label text-[var(--text-strong)]">
                {t`ECTS`}
              </label>
              <input
                id="grade-ects"
                type="number"
                step="0.5"
                min="0.5"
                max="60"
                value={ectsInput}
                onChange={(e) => setEctsInput(e.target.value)}
                className="type-input h-11 rounded-lg border border-[var(--border-control)] bg-[var(--surface)] px-3 tabular-nums text-[var(--text-strong)] sm:h-9 sm:type-body"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-1 flex-col gap-1">
              <label htmlFor="grade-value" className="type-label text-[var(--text-strong)]">
                {t`Grade (1.0 – 5.0)`}
              </label>
              <input
                id="grade-value"
                type="number"
                step="0.1"
                min="1.0"
                max="5.0"
                disabled={ungraded}
                value={gradeInput}
                onChange={(e) => setGradeInput(e.target.value)}
                className="type-input h-11 rounded-lg border border-[var(--border-control)] bg-[var(--surface)] px-3 tabular-nums text-[var(--text-strong)] disabled:opacity-40 sm:h-9 sm:type-body"
              />
            </div>

            <label className="flex h-9 items-center gap-2 type-body text-[var(--text)]">
              <input type="checkbox" checked={ungraded} onChange={(e) => setUngraded(e.target.checked)} className="h-4 w-4" />
              <span>{t`Ungraded pass`}</span>
            </label>
          </div>

          {formError && (
            <p role="alert" className="type-caption text-[var(--danger-text)]">
              {formError}
            </p>
          )}

          <Button type="submit" variant="primary" size="md" icon={<Plus size={ICON_SIZE.sm} aria-hidden="true" />}>
            {t`Add module`}
          </Button>
        </form>
      </div>

      {/* Right column: per-semester modules + backup controls */}
      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SectionHeading>{t`Recorded modules`}</SectionHeading>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" icon={<Download size={ICON_SIZE.xs} aria-hidden="true" />} onClick={handleExportBackup}>
              {t`Export JSON`}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={<Upload size={ICON_SIZE.xs} aria-hidden="true" />}
              onClick={() => fileInputRef.current?.click()}
            >
              {t`Import JSON`}
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              aria-label={t`Import study backup JSON`}
              onChange={handleImportFile}
              className="hidden"
            />
          </div>
        </div>

        {backupError && <InlineError message={backupError} />}
        {backupMessage && (
          <span role="status">
            <StatusBadge tone="success" label={backupMessage} />
          </span>
        )}

        {summary.bySemester.length > 0 ? (
          <div className="flex flex-col gap-4">
            {summary.bySemester.map((group) => (
              <div
                key={group.semester}
                className="flex flex-col gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-4 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2">
                  <h3 className="type-title text-[var(--text-strong)]">{group.semester}</h3>
                  <div className="flex items-center gap-3 type-caption tabular-nums text-[var(--text-muted)]">
                    <span>{t`${group.earnedEcts} ECTS`}</span>
                    {group.weightedAverage !== null && <span>{t`Avg ${gradeFmt.format(group.weightedAverage)}`}</span>}
                  </div>
                </div>

                <ul className="divide-y divide-[var(--border-subtle)]">
                  {group.entries.map((entry) => {
                    const isFailed = !entry.passed || (entry.grade !== null && entry.grade > 4.0);
                    return (
                      <li key={entry.id} className="flex items-center justify-between gap-3 py-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate type-body-medium text-[var(--text-strong)]">{entry.title}</p>
                          <p className="type-caption tabular-nums text-[var(--text-muted)]">{t`${entry.ects} ECTS`}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          {entry.grade === null ? (
                            <StatusBadge tone="info" label={t`Passed`} />
                          ) : (
                            <StatusBadge tone={isFailed ? 'danger' : 'success'} label={entry.grade.toFixed(1)} />
                          )}
                          <IconButton label={t`Remove ${entry.title}`} size="sm" onClick={() => removeGrade(entry.id)}>
                            <Trash2 size={ICON_SIZE.sm} aria-hidden="true" />
                          </IconButton>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Award size={ICON_SIZE.md} aria-hidden="true" />}
            message={t`Add completed modules to calculate your ECTS progress and weighted average.`}
          />
        )}
      </section>
    </div>
  );
}
