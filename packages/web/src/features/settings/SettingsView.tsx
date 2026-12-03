/**
 * Single tabbed Settings screen: a 2-column desktop rail with SettingsSection cards (S13):
 * 1. Appearance: Language (System / English / Deutsch, S17), App theme (System / Light / Dark), Pure black switch (S33).
 * 2. Dining and study: Mensa price tier, default dietary filter, allergen exclusions, LMU faculty.
 * 3. Data and about: delegated to SettingsDataTab.tsx to stay well within the 400-LOC limit (S29).
 */
import { useState } from 'react';
import { t } from '@lingui/core/macro';
import { Eclipse, GraduationCap, Info, Languages, Leaf, Monitor, Moon, Sun, Tag, UtensilsCrossed } from 'lucide-react';
import { FACULTIES, type DietFilter, type PriceGroup } from '@wandelgang/shared';
import { Segmented, Switch, TogglePill, type SegmentedOption } from '../../components/ui/Controls.tsx';
import { ICON_SIZE } from '../../components/ui/iconSizes.ts';
import { ScrollFadeList } from '../../components/ui/ScrollFadeList.tsx';
import {
  LANGUAGES,
  pickLocalized,
  setLanguageSetting,
  useActiveLanguage,
  useLanguageSetting,
  type LanguageSetting,
} from '../../i18n/index.ts';
import type { ThemeMode } from '../../lib/theme.ts';
import { usePreferencesStore } from '../../store/preferencesStore.ts';
import { ALL_ALLERGEN_CODES, allergenLabel, dietFilterLabel, priceGroupLabel } from '../mensa/mensaLabels.ts';
import { DataAndAboutTab } from './SettingsDataTab.tsx';
import { SettingRow, SettingsHeader, SettingsSection } from './SettingsLayout.tsx';

type SettingsTab = 'appearance' | 'dining' | 'data';

function AppearanceTab() {
  const theme = usePreferencesStore((s) => s.theme);
  const pureBlack = usePreferencesStore((s) => s.pureBlack);
  const setTheme = usePreferencesStore((s) => s.setTheme);
  const setPureBlack = usePreferencesStore((s) => s.setPureBlack);
  const langSetting = useLanguageSetting();

  const themeOptions: SegmentedOption<ThemeMode>[] = [
    { value: 'system', label: t`System`, icon: <Monitor size={ICON_SIZE.xs} aria-hidden="true" /> },
    { value: 'light', label: t`Light`, icon: <Sun size={ICON_SIZE.xs} aria-hidden="true" /> },
    { value: 'dark', label: t`Dark`, icon: <Moon size={ICON_SIZE.xs} aria-hidden="true" /> },
  ];

  const languageOptions: SegmentedOption<LanguageSetting>[] = [
    { value: 'system', label: t`System` },
    ...LANGUAGES.map((lang) => ({ value: lang.value, label: lang.name })),
  ];

  const normalizedLang: LanguageSetting = langSetting === 'pseudo' ? 'en' : langSetting;

  return (
    <div className="flex flex-col gap-6">
      <SettingsHeader title={t`Appearance`} description={t`Language, app theme, and OLED pure black surfaces.`} />

      <SettingsSection title={t`Language and theme`} scope="device">
        <SettingRow
          icon={Languages}
          title={t`Language`}
          description={t`System uses your browser language when available and falls back to English.`}
          control={
            <Segmented
              options={languageOptions}
              value={normalizedLang}
              onChange={(next) => {
                void setLanguageSetting(next);
              }}
              ariaLabel={t`Language`}
            />
          }
        />
        <SettingRow
          icon={Sun}
          title={t`App theme`}
          description={t`System follows your device appearance and switches automatically between Light and Dark.`}
          control={<Segmented options={themeOptions} value={theme} onChange={setTheme} ariaLabel={t`App theme`} />}
        />
        <SettingRow
          icon={Eclipse}
          title={t`Pure black`}
          description={
            pureBlack
              ? t`On. Dark surfaces use pure black while keeping dark borders and text contrast.`
              : t`Off. Dark mode uses warm charcoal surfaces.`
          }
          control={<Switch id="pure-black-switch" ariaLabel={t`Pure black`} checked={pureBlack} onChange={setPureBlack} />}
        />
      </SettingsSection>
    </div>
  );
}

function DiningTab() {
  const locale = useActiveLanguage();
  const priceGroup = usePreferencesStore((s) => s.priceGroup);
  const setPriceGroup = usePreferencesStore((s) => s.setPriceGroup);
  const dietFilter = usePreferencesStore((s) => s.dietFilter);
  const setDietFilter = usePreferencesStore((s) => s.setDietFilter);
  const excludedAllergens = usePreferencesStore((s) => s.excludedAllergens);
  const toggleAllergen = usePreferencesStore((s) => s.toggleAllergen);
  const facultyId = usePreferencesStore((s) => s.facultyId);
  const setFacultyId = usePreferencesStore((s) => s.setFacultyId);

  const priceOptions: SegmentedOption<PriceGroup>[] = [
    { value: 'students', label: priceGroupLabel('students') },
    { value: 'staff', label: priceGroupLabel('staff') },
    { value: 'guests', label: priceGroupLabel('guests') },
  ];

  const dietOptions: SegmentedOption<DietFilter>[] = [
    { value: 'all', label: dietFilterLabel('all') },
    { value: 'vegetarian', label: dietFilterLabel('vegetarian') },
    { value: 'vegan', label: dietFilterLabel('vegan') },
  ];

  return (
    <div className="flex flex-col gap-6">
      <SettingsHeader title={t`Dining and study`} description={t`Mensa price tier, dietary filters, and your LMU faculty.`} />

      <SettingsSection title={t`Mensa preferences`} scope="device">
        <SettingRow
          icon={Tag}
          title={t`Mensa price tier`}
          description={t`Used for dish prices across all Studentenwerk canteens.`}
          control={<Segmented options={priceOptions} value={priceGroup} onChange={setPriceGroup} ariaLabel={t`Mensa price tier`} />}
        />
        <SettingRow
          icon={Leaf}
          title={t`Default dietary filter`}
          description={t`Applied automatically in Home previews and Mensa menus.`}
          control={<Segmented options={dietOptions} value={dietFilter} onChange={setDietFilter} ariaLabel={t`Default dietary filter`} />}
        />
        <SettingRow
          icon={UtensilsCrossed}
          title={t`Hide dishes with allergens`}
          description={t`Dishes marked with any selected allergen are filtered out.`}
          stacked
        >
          <div className="flex flex-wrap gap-2">
            {ALL_ALLERGEN_CODES.map((code) => (
              <TogglePill
                key={code}
                size="sm"
                pressed={excludedAllergens.includes(code)}
                onClick={() => toggleAllergen(code)}
                label={allergenLabel(code)}
              />
            ))}
          </div>
        </SettingRow>
      </SettingsSection>

      <SettingsSection title={t`Study profile`} scope="device">
        <SettingRow
          icon={GraduationCap}
          title={t`LMU faculty`}
          description={t`Stored on this device to personalize your campus workspace.`}
          control={
            <select
              aria-label={t`LMU faculty`}
              value={facultyId ?? ''}
              onChange={(e) => setFacultyId(e.target.value || null)}
              className="type-input h-11 w-full rounded-lg border border-[var(--border-control)] bg-[var(--surface-raised)] px-3 text-[var(--text-strong)] sm:h-9 sm:w-72 sm:type-body"
            >
              <option value="">{t`Not selected`}</option>
              {FACULTIES.map((faculty) => (
                <option key={faculty.id} value={faculty.id}>
                  {faculty.number} · {pickLocalized(faculty.name, locale)}
                </option>
              ))}
            </select>
          }
        />
      </SettingsSection>
    </div>
  );
}

export function SettingsView() {
  const [tab, setTab] = useState<SettingsTab>('appearance');

  const tabs: SegmentedOption<SettingsTab>[] = [
    { value: 'appearance', label: t`Appearance`, icon: <Sun size={ICON_SIZE.sm} aria-hidden="true" /> },
    { value: 'dining', label: t`Dining and study`, icon: <UtensilsCrossed size={ICON_SIZE.sm} aria-hidden="true" /> },
    { value: 'data', label: t`Data and about`, icon: <Info size={ICON_SIZE.sm} aria-hidden="true" /> },
  ];

  return (
    <div className="motion-panel flex min-h-0 flex-1 flex-col">
      <header className="flex h-11 shrink-0 items-center justify-between gap-4 border-b border-[var(--border-subtle)] bg-[var(--surface-raised)] px-4 md:px-6">
        <h1 className="type-heading truncate text-[var(--text-strong)]">{t`Settings`}</h1>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row lg:overflow-hidden">
        {/* Single responsive settings tab navigation: horizontal bar on mobile, left rail on desktop (S13) */}
        <div
          role="tablist"
          aria-label={t`Settings sections`}
          className="flex shrink-0 gap-1 overflow-x-auto border-b border-[var(--border-subtle)] bg-[var(--surface)] p-2 lg:w-56 lg:flex-col lg:border-b-0 lg:border-r"
        >
          {tabs.map((item) => {
            const active = tab === item.value;
            return (
              <button
                key={item.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.value)}
                className={`motion-press flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3 text-left type-body-medium lg:w-full ${
                  active
                    ? 'bg-[var(--accent-subtle)] text-[var(--accent-text)]'
                    : 'text-[var(--text)] hover:bg-[var(--hover-on-surface)] hover:text-[var(--text-strong)]'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Right settings content */}
        <ScrollFadeList key={tab} className="flex-1 overflow-y-auto p-4 md:p-6">
          <div className="max-w-3xl">
            <div key={tab} className="motion-tab">
              {tab === 'appearance' && <AppearanceTab />}
              {tab === 'dining' && <DiningTab />}
              {tab === 'data' && <DataAndAboutTab />}
            </div>
          </div>
        </ScrollFadeList>
      </div>
    </div>
  );
}
