/**
 * Data and about settings tab: device-local storage explanation (S16), the non-affiliation note, imprint, privacy policy
 * source code and software license links,
 * inline-confirmed reset of the app's data on this device (S12), and single-source app version (S4).
 */
import { useEffect, useMemo, useState } from 'react';
import { t } from '@lingui/core/macro';
import { SOURCE_CODE_URL } from '@wandelgang/shared';
import { Code, FileText, Home, Info, Scale, Shield, Trash2 } from 'lucide-react';
import { Button, buttonClass } from '../../components/ui/Controls.tsx';
import { ICON_SIZE } from '../../components/ui/iconSizes.ts';
import { InlineConfirm } from '../../components/ui/InlineConfirm.tsx';
import { StatusBadge } from '../../components/ui/Primitives.tsx';
import { setLanguageSetting } from '../../i18n/index.ts';
import { clearLocalApiCache } from '../../lib/apiClient.ts';
import { isStandaloneApp, isStoragePersisted, requestPersistentStorage } from '../../lib/storagePersistence.ts';
import { usePreferencesStore } from '../../store/preferencesStore.ts';
import { useStudyStore } from '../../store/studyStore.ts';
import { LEGAL_LINKS_STORAGE_KEY, WELCOME_STORAGE_KEY } from '../home/onceNotices.ts';
import { SAFETY_NOTICE_STORAGE_KEY } from '../timeline/StorageSafetyNotice.tsx';
import { SettingRow, SettingsHeader, SettingsSection } from './SettingsLayout.tsx';

/**
 * Forgets which one-time notes this device has dismissed, so that they show again. The privacy policy counts these flags
 * among the device data that stays until Reset clears it (section 2).
 */
function clearNoticeFlags(): void {
  for (const key of [WELCOME_STORAGE_KEY, LEGAL_LINKS_STORAGE_KEY, SAFETY_NOTICE_STORAGE_KEY]) {
    try {
      localStorage.removeItem(key);
    } catch {
      // Best effort: where storage cannot be written, no flag could have been stored either.
    }
  }
}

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

  function handleReset(): void {
    resetPreferences();
    resetStudyData();
    clearLocalApiCache();
    clearNoticeFlags();
    void setLanguageSetting('system');
    setConfirmReset(false);
    setResetDone(true);
  }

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
              <span className="flex flex-col gap-1">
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
              className={buttonClass('link', 'sm')}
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
              className={buttonClass('link', 'sm')}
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
              className={buttonClass('link', 'sm')}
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
              className={buttonClass('link', 'sm')}
            >
              {t`Open`}
            </a>
          }
        />
      </SettingsSection>

      <SettingsSection title={t`Reset`} scope="device" tone="danger">
        <SettingRow
          icon={Trash2}
          title={t`Reset app data`}
          description={t`Clears saved favorites, dining filters, theme settings, personal schedule, grades, and saved data on this device.`}
          control={
            <InlineConfirm
              open={confirmReset}
              trigger={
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
              }
              className="sm:items-end sm:text-right"
              message={t`This deletes your preferences, schedule and grades.`}
              confirmLabel={t`Confirm reset`}
              onConfirm={handleReset}
              onCancel={() => setConfirmReset(false)}
            />
          }
        >
          {resetDone && <StatusBadge tone="success" label={t`App data reset on this device`} />}
        </SettingRow>
      </SettingsSection>

      <footer className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-3 type-description text-[var(--text-muted)]">
        <span>Wandelgang</span>
        <span className="type-code">v{__APP_VERSION__}</span>
      </footer>
    </div>
  );
}
