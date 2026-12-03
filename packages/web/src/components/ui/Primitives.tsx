/**
 * Domain-level UI primitives built on Controls.tsx and AMSY's tokens with the app's green accent:
 * StatusBadge (always icon + word, S10), SectionHeading (SECTION_LABEL, S27), EmptyState (S35),
 * InlineError (S12, S35), LoadingSkeleton (400 ms delayed, S35), and SearchField (16px touch input, S27).
 */
import type { ReactNode } from 'react';
import { t } from '@lingui/core/macro';
import { AlertCircle, CheckCircle2, Info, RefreshCw, Search, X } from 'lucide-react';
import { Button, IconButton } from './Controls.tsx';
import { ICON_SIZE } from './iconSizes.ts';
import { SECTION_LABEL } from './labels.ts';

export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'accent';

const TONE_CLASSES: Readonly<Record<StatusTone, string>> = {
  success: 'bg-[var(--success-subtle)] text-[var(--success-text)] border-[var(--success-border)]',
  warning: 'bg-[var(--warning-subtle)] text-[var(--warning-text)] border-[var(--warning-border)]',
  danger: 'bg-[var(--danger-subtle)] text-[var(--danger-text)] border-[var(--danger-border)]',
  info: 'bg-[var(--info-subtle)] text-[var(--info-text)] border-[var(--info-border)]',
  accent: 'bg-[var(--accent-subtle)] text-[var(--accent-text)] border-[var(--accent-border)]',
};

/** Status badge pairing an icon with a label (S10: never communicate status by color alone). */ export function StatusBadge({
  tone,
  label,
  icon,
}: {
  tone: StatusTone;
  label: string;
  icon?: ReactNode;
}) {
  const defaultIcon =
    tone === 'success' ? (
      <CheckCircle2 size={ICON_SIZE.xs} aria-hidden="true" />
    ) : tone === 'warning' ? (
      <AlertCircle size={ICON_SIZE.xs} aria-hidden="true" />
    ) : tone === 'danger' ? (
      <AlertCircle size={ICON_SIZE.xs} aria-hidden="true" />
    ) : (
      <Info size={ICON_SIZE.xs} aria-hidden="true" />
    );

  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 type-label ${TONE_CLASSES[tone]}`}>
      {icon ?? defaultIcon}
      <span>{label}</span>
    </span>
  );
}

/** Section header using the single shared SECTION_LABEL constant (S27). */
export function SectionHeading({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <h2 className={SECTION_LABEL}>{children}</h2>
      {action}
    </div>
  );
}

/** Quiet, factual empty state explaining what belongs in the list and offering an optional action (S35). */
export function EmptyState({
  icon,
  message,
  actionLabel,
  onAction,
}: {
  icon: ReactNode;
  message: string;
  actionLabel?: string | undefined;
  onAction?: (() => void) | undefined;
}) {
  return (
    <div className="motion-row flex flex-col items-start gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-4">
      <div className="flex items-center gap-2 text-[var(--text-muted)]">
        {icon}
        <p className="type-body text-[var(--text)]">{message}</p>
      </div>
      {actionLabel && onAction && (
        <Button variant="secondary" size="md" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </div>
  );
}

/** Inline error banner with retry action (S12, S35). Never opens a blocking dialog. */
export function InlineError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="motion-row flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-subtle)] p-3"
    >
      <div className="flex items-center gap-2 text-[var(--danger-text)]">
        <AlertCircle size={ICON_SIZE.md} className="shrink-0" aria-hidden="true" />
        <p className="type-body text-[var(--text-strong)]">{message}</p>
      </div>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry} icon={<RefreshCw size={ICON_SIZE.xs} aria-hidden="true" />}>
          {t`Retry`}
        </Button>
      )}
    </div>
  );
}

/** Compact neutral/accent tag for food labels, allergens, and additives (not a status, S10). */
export type TagTone = 'accent' | 'neutral' | 'muted' | 'warning';

const TAG_TONE_CLASSES: Readonly<Record<TagTone, string>> = {
  accent: 'bg-[var(--accent-subtle)] text-[var(--accent-text)] border-[var(--accent-border)]',
  neutral: 'bg-[var(--surface)] text-[var(--text)] border-[var(--border)]',
  muted: 'bg-[var(--surface)] text-[var(--text-muted)] border-[var(--border)]',
  warning: 'bg-[var(--warning-subtle)] text-[var(--warning-text)] border-[var(--warning-border)]',
};

export function TagBadge({ tone = 'neutral', icon, children }: { tone?: TagTone; icon?: ReactNode; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 type-caption ${TAG_TONE_CLASSES[tone]}`}>
      {icon}
      {children}
    </span>
  );
}

/** Loading skeleton shown only after 400 ms delay (S35). */
export function LoadingSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div aria-busy="true" aria-label={t`Loading`} className="motion-panel grid grid-cols-1 gap-3 md:grid-cols-2">
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="motion-skeleton h-24 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)]" />
      ))}
    </div>
  );
}

/**
 * White control strip directly below a screen header (search, filters, tabs), matching the 44px title bar (S9).
 * Keeping screen controls on `surface-raised` separates them from the scrolling content without a shadow.
 */
export function ScreenToolbar({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`flex shrink-0 flex-wrap items-center gap-3 border-b border-[var(--border-subtle)] bg-[var(--surface-raised)] px-4 py-2 md:px-6 ${className}`}
    >
      {children}
    </div>
  );
}

/** Search field meeting 16px touch font size (S27) and 3:1 control border contrast (S34). */
export function SearchField({
  value,
  onChange,
  placeholder,
  ariaLabel,
  onSubmit,
}: {
  value: string;
  onChange: (next: string) => void;
  placeholder: string;
  ariaLabel: string;
  onSubmit?: () => void;
}) {
  return (
    <div className="relative flex items-center">
      <Search size={ICON_SIZE.sm} aria-hidden="true" className="pointer-events-none absolute left-3 text-[var(--text-muted)]" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && onSubmit) onSubmit();
        }}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className="type-input h-11 w-full rounded-lg border border-[var(--border-control)] bg-[var(--surface-raised)] pl-9 pr-10 text-[var(--text-strong)] placeholder:text-[var(--text-muted)] md:h-9 md:type-body"
      />
      <div
        aria-hidden={value.length === 0}
        className={`motion-press absolute right-1 ${value.length > 0 ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
      >
        <IconButton label={t`Clear search`} size="sm" tabIndex={value.length > 0 ? undefined : -1} onClick={() => onChange('')}>
          <X size={ICON_SIZE.xs} aria-hidden="true" />
        </IconButton>
      </div>
    </div>
  );
}
