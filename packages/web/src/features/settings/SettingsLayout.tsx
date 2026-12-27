/**
 * Settings layout primitives on AMSY's roles with the app's green accent:
 * SettingsHeader, ScopeBadge ("This device"), SettingsSection (the card: `border` frame and row dividers, as the
 * lines on `surface-raised` are in scribbl-practice.md 5a), and SettingRow (a 16px icon centered on the title's line,
 * title 14/20 500, description 12/16 400 4px below, the control beside it from `sm` and across the row below it).
 */
import { isValidElement, useId, type ComponentType, type ReactNode } from 'react';
import { t } from '@lingui/core/macro';
import { Switch } from '../../components/ui/Controls.tsx';
import { ICON_SIZE } from '../../components/ui/iconSizes.ts';
import { SECTION_LABEL } from '../../components/ui/labels.ts';
import { TagBadge } from '../../components/ui/Primitives.tsx';

export type SettingsScope = 'device' | 'server';

export function ScopeBadge({ scope }: { scope: SettingsScope }) {
  const label = scope === 'device' ? t`This device` : t`Server`;
  return <TagBadge tone="muted">{label}</TagBadge>;
}

export function SettingsHeader({ title, description }: { title: string; description?: string }) {
  return (
    <div>
      <h2 className="type-title text-[var(--text-strong)]">{title}</h2>
      {description && <p className="mt-1 type-description text-[var(--text-muted)]">{description}</p>}
    </div>
  );
}

export function SettingsSection({
  title,
  description,
  scope,
  tone = 'default',
  headerAction,
  children,
}: {
  title: string;
  description?: string;
  scope?: SettingsScope;
  tone?: 'default' | 'danger';
  headerAction?: ReactNode;
  children: ReactNode;
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end justify-between gap-2 px-1">
        <div className="min-w-0">
          <h3 id={headingId} className={SECTION_LABEL}>
            {title}
          </h3>
          {description && <p className="mt-1 type-description text-[var(--text-muted)]">{description}</p>}
        </div>
        {(scope !== undefined || headerAction !== undefined) && (
          <div className="flex shrink-0 items-center gap-2">
            {scope && <ScopeBadge scope={scope} />}
            {headerAction}
          </div>
        )}
      </div>

      <div
        className={`overflow-hidden rounded-xl border bg-[var(--surface-raised)] shadow-sm ${
          tone === 'danger' ? 'border-[var(--danger-border)]' : 'border-[var(--border)]'
        }`}
      >
        <div className="divide-y divide-[var(--border)]">{children}</div>
      </div>
    </section>
  );
}

export function SettingRow({
  icon: Icon,
  title,
  description,
  control,
  stacked = false,
  children,
}: {
  icon: ComponentType<{ size?: number; className?: string }>;
  title: string;
  description?: ReactNode;
  control?: ReactNode;
  stacked?: boolean;
  children?: ReactNode;
}) {
  const beside = !stacked && isValidElement(control) && control.type === Switch;
  return (
    <div className="px-4 py-3">
      <div
        className={`flex gap-3 ${
          stacked
            ? 'flex-col'
            : `${beside ? 'items-center justify-between' : 'flex-col'} sm:flex-row sm:items-center sm:justify-between sm:gap-6`
        }`}
      >
        <div className="flex min-w-0 gap-3">
          <span className="flex h-5 shrink-0 items-center text-[var(--text-muted)]">
            <Icon size={ICON_SIZE.sm} />
          </span>
          <div className="min-w-0">
            <div className="type-body-medium text-[var(--text-strong)]">{title}</div>
            {description && <div className="mt-1 type-description text-[var(--text-muted)]">{description}</div>}
          </div>
        </div>
        {control && <div className={stacked ? 'w-full min-w-0' : beside ? 'shrink-0' : 'min-w-0 max-sm:w-full sm:shrink-0'}>{control}</div>}
      </div>
      {children && <div className="mt-3">{children}</div>}
    </div>
  );
}
