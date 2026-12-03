/**
 * Data and about settings tab: device-local storage explanation (S16), the non-affiliation note, imprint, privacy policy
 * source code and software license links,
 * inline-confirmed device reset (S12), and single-source app version (S4).
 */
import { useEffect, useMemo, useState } from 'react';
import { t } from '@lingui/core/macro';
import { SOURCE_CODE_URL } from '@wandelgang/shared';
import { Code, FileText, Home, Info, Scale, Shield, Trash2 } from 'lucide-react';
import { Button } from '../../components/ui/Controls.tsx';
import { ICON_SIZE } from '../../components/ui/iconSizes.ts';
import { StatusBadge } from '../../components/ui/Primitives.tsx';
import { setLanguageSetting } from '../../i18n/index.ts';
import { clearLocalApiCache } from '../../lib/apiClient.ts';
import { isStandaloneApp, isStoragePersisted, requestPersistentStorage } from '../../lib/storagePersistence.ts';
import { usePreferencesStore } from '../../store/preferencesStore.ts';
import { useStudyStore } from '../../store/studyStore.ts';
import { SettingRow, SettingsHeader, SettingsSection } from './SettingsLayout.tsx';

export function DataAndAboutTab() {
  const resetPreferences = usePreferencesStore((s) => s.resetPreferences);
  const resetStudyData = useStudyStore((s) => s.resetStudyData);

  const [confirmReset, setConfirmReset] = useState<boolean>(false);
  const [resetDone, setResetDone] = useState<boolean>(false);
  const [storagePersisted, setStoragePersisted] = useState<boolean | null>(null);

  const standaloneApp = useMemo(() => isStandaloneApp(), []);

  useEffect(() => {
    void isStoragePersisted().then((persisted) => setStoragePersisted(persisted));
  }, []);

  async function handleRequestPersistence(): Promise<void> {
    const granted = await requestPersistentStorage();
    setStoragePersisted(granted);
  }

  return (
    <div className="flex flex-col gap-6">
      <SettingsHeader title={t`Data and about`} description={t`Storage location, privacy, and app version.`} />

      <SettingsSection title={t`Privacy and storage`} scope="device">
        <SettingRow
          icon={Shield}
          title={t`Stored on this device`}
          description={t`Your theme, language, favorites, dining filters, personal schedule, and grades are stored on this device only. No account or tracking is used.`}
        />
        {storagePersisted !== null && (
          <SettingRow
            icon={Home}
            title={t`Keeping data stored`}
            description={
              <span className="flex flex-col gap-0.5">
                <span>
                  {storagePersisted
                    ? t`On. Your data stays on this device even when the browser runs low on space.`
                    : t`Off. The browser can clear stored data when it runs low on space.`}
                </span>
                <span>
                  {standaloneApp
                    ? t`Installed as an app. Your data is kept even when you do not use it for a while.`
                    : t`Browsers can also delete the data of websites you do not use for seven days. Installing this app keeps your data.`}
                </span>
              </span>
            }
            control={
              storagePersisted ? undefined : (
                <Button variant="secondary" size="md" onClick={() => void handleRequestPersistence()}>
                  {t`Keep data stored`}
                </Button>
              )
            }
          />
        )}
      </SettingsSection>

      <SettingsSection title={t`Legal`}>
        <SettingRow
          icon={Info}
          title={t`Independent project`}
          description={t`Wandelgang is not affiliated with LMU Munich or LMU Students.`}
        />
        <SettingRow
          icon={Scale}
          title={t`Imprint`}
          description={t`Who runs this installation and how to reach them.`}
          control={
            <a
              href="/imprint.html"
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t`Open imprint`}
              className="motion-press inline-flex h-7 items-center rounded-md border border-[var(--border-control)] bg-[var(--surface)] px-2.5 type-label text-[var(--accent-text)] hover:bg-[var(--hover)]"
            >
              {t`Open`}
            </a>
          }
        />
        <SettingRow
          icon={Shield}
          title={t`Privacy policy`}
          description={t`What stays on your device, what the server stores, and which third parties are contacted.`}
          control={
            <a
              href="/privacy.html"
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t`Open privacy policy`}
              className="motion-press inline-flex h-7 items-center rounded-md border border-[var(--border-control)] bg-[var(--surface)] px-2.5 type-label text-[var(--accent-text)] hover:bg-[var(--hover)]"
            >
              {t`Open`}
            </a>
          }
        />
        <SettingRow
          icon={Code}
          title={t`Source code`}
          description={t`Wandelgang is free software under the GNU AGPL, version 3 or later. Its source code is public.`}
          control={
            <a
              href={SOURCE_CODE_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t`Open source code`}
              className="motion-press inline-flex h-7 items-center rounded-md border border-[var(--border-control)] bg-[var(--surface)] px-2.5 type-label text-[var(--accent-text)] hover:bg-[var(--hover)]"
            >
              {t`Open`}
            </a>
          }
        />
        <SettingRow
          icon={FileText}
          title={t`Software licenses`}
          description={t`License notices of the open-source packages this app includes.`}
          control={
            <a
              href="/licenses.txt"
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t`Open software licenses`}
              className="motion-press inline-flex h-7 items-center rounded-md border border-[var(--border-control)] bg-[var(--surface)] px-2.5 type-label text-[var(--accent-text)] hover:bg-[var(--hover)]"
            >
              {t`Open`}
            </a>
          }
        />
      </SettingsSection>

      <SettingsSection title={t`Reset`} scope="device" tone="danger">
        <SettingRow
          icon={Trash2}
          title={t`Reset preferences`}
          description={t`Clears saved favorites, dining filters, theme settings, personal schedule, grades, and saved data on this device.`}
          control={
            !confirmReset ? (
              <Button
                variant="danger"
                size="md"
                icon={<Trash2 size={ICON_SIZE.xs} aria-hidden="true" />}
                onClick={() => {
                  setConfirmReset(true);
                  setResetDone(false);
                }}
              >
                {t`Reset`}
              </Button>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="destructive"
                  size="md"
                  onClick={() => {
                    resetPreferences();
                    resetStudyData();
                    clearLocalApiCache();
                    void setLanguageSetting('system');
                    setConfirmReset(false);
                    setResetDone(true);
                  }}
                >
                  {t`Confirm reset`}
                </Button>
                <Button variant="secondary" size="md" onClick={() => setConfirmReset(false)}>
                  {t`Cancel`}
                </Button>
              </div>
            )
          }
        >
          {resetDone && <StatusBadge tone="success" label={t`Preferences reset on this device`} />}
        </SettingRow>
      </SettingsSection>

      <footer className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-3 type-caption text-[var(--text-muted)]">
        <span>Wandelgang</span>
        <span className="type-code">v{__APP_VERSION__}</span>
      </footer>
    </div>
  );
}
