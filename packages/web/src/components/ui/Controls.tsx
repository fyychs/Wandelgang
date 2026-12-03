/**
 * Core controls built on AMSY's semantic tokens with the app's green accent:
 * Button (sm 28px / md 36px, disabled:opacity-40), IconButton (square, always labeled),
 * Segmented (36px track holding 28px segments, arrow-key navigation, calm e1 active surface),
 * Switch (36x20px track + 16px thumb), and TogglePill.
 */
import { useRef, type ButtonHTMLAttributes, type KeyboardEvent, type ReactNode } from 'react';
import { SCROLL_FADE_X, useScrollFade } from '../../lib/useScrollFade.ts';
import { useHorizontalWheel } from '../../lib/useHorizontalWheel.ts';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'active' | 'destructive' | 'danger' | 'accent';
export type ButtonSize = 'sm' | 'md';

const BUTTON_VARIANTS: Readonly<Record<ButtonVariant, string>> = {
  primary: 'bg-[var(--accent)] hover:bg-[var(--accent-hover)] active:bg-[var(--accent-active)] text-[var(--on-accent)] border-transparent',
  secondary:
    'bg-[var(--surface-raised)] hover:bg-[var(--hover)] active:bg-[var(--selected)] text-[var(--text-strong)] border-[var(--border-control)]',
  ghost:
    'bg-transparent hover:bg-[var(--hover)] active:bg-[var(--selected)] text-[var(--text)] hover:text-[var(--text-strong)] border-transparent',
  active: 'bg-[var(--accent-subtle)] hover:bg-[var(--accent-muted)] text-[var(--accent-text)] border-[var(--accent-border)]',
  destructive: 'bg-[var(--danger)] hover:opacity-90 text-[var(--on-danger)] border-transparent',
  danger: 'bg-transparent hover:bg-[var(--danger-subtle)] text-[var(--danger-text)] border-transparent',
  accent: 'bg-transparent hover:bg-[var(--accent-subtle)] text-[var(--accent-text)] border-transparent',
};

const BUTTON_SIZES: Readonly<Record<ButtonSize, string>> = {
  sm: 'min-h-7 px-2.5 py-1 type-label',
  md: 'min-h-9 px-3 py-1.5 type-body-medium',
};

/** Standard button on the shared control scale (28 px `min-h-7` / 36 px `min-h-9`, `disabled:opacity-40`). */
export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  children,
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
}) {
  return (
    <button
      type="button"
      {...rest}
      className={`motion-press inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md border disabled:cursor-not-allowed disabled:opacity-40 ${BUTTON_SIZES[size]} ${BUTTON_VARIANTS[variant]} ${className}`}
    >
      {icon}
      {children}
    </button>
  );
}

/** Square icon-only button requiring an accessible label (S9, S28). */
export function IconButton({
  label,
  size = 'md',
  active = false,
  className = '',
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  size?: 'sm' | 'md' | 'lg';
  active?: boolean;
}) {
  const dim = size === 'sm' ? 'h-7 w-7' : size === 'lg' ? 'h-11 w-11' : 'h-9 w-9';
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...rest}
      className={`motion-press inline-flex shrink-0 items-center justify-center rounded-md disabled:cursor-not-allowed disabled:opacity-40 ${dim} ${
        active
          ? 'bg-[var(--accent-subtle)] text-[var(--accent-text)]'
          : 'text-[var(--text-muted)] hover:bg-[var(--hover)] hover:text-[var(--text-strong)]'
      } ${className}`}
    >
      {children}
    </button>
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
}

/**
 * Segmented control: `h-9` (36 px) outer track (`rounded-lg`) holding `h-7` (28 px) segments
 * (`rounded-md`, inner radius = outer minus padding), full arrow-key radio navigation, and calm `e1` active surface.
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = 'md',
  fullWidth = false,
  className = '',
}: {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  size?: 'sm' | 'md';
  fullWidth?: boolean;
  className?: string;
}) {
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const fade = useScrollFade<HTMLDivElement>('x');
  // A mouse wheel moves the row sideways on desktop, where an overflowing row cannot be reached otherwise
  useHorizontalWheel(fade.ref);

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next = -1;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % options.length;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + options.length) % options.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = options.length - 1;
    if (next < 0) return;
    const option = options[next];
    if (!option) return;
    event.preventDefault();
    onChange(option.value);
    buttonRefs.current[next]?.focus();
  };

  return (
    <div
      className={`relative h-9 shrink-0 overflow-hidden rounded-lg border border-[var(--border-control)] bg-[var(--surface-raised)] ${
        fullWidth ? 'flex w-full' : 'inline-flex max-w-full self-start'
      } ${className}`}
    >
      <div
        ref={fade.ref}
        role="radiogroup"
        aria-label={ariaLabel}
        {...fade.props}
        className={`flex h-full w-full items-center gap-0.5 overflow-x-auto scroll-px-2 px-2 py-1 ${SCROLL_FADE_X}`}
        style={{ scrollbarWidth: 'none' }}
      >
        {options.map((option, index) => {
          const active = option.value === value;
          return (
            <button
              key={option.value}
              ref={(el) => {
                buttonRefs.current[index] = el;
              }}
              type="button"
              role="radio"
              aria-checked={active}
              tabIndex={active ? 0 : -1}
              onClick={() => onChange(option.value)}
              onKeyDown={(e) => handleKeyDown(e, index)}
              className={`motion-press inline-flex h-7 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus)] ${
                size === 'sm' ? 'px-2.5 type-label' : 'px-3 type-body-medium'
              } ${fullWidth ? 'min-w-max flex-1' : ''} ${
                active
                  ? 'bg-[var(--accent-subtle)] text-[var(--accent-text)] ring-1 ring-inset ring-[var(--accent-border)]'
                  : 'text-[var(--text)] hover:text-[var(--text-strong)]'
              }`}
            >
              {option.icon && (
                <span className="inline-flex shrink-0" aria-hidden="true">
                  {option.icon}
                </span>
              )}
              <span>{option.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Compact switch: 20 x 36 px pill track (`h-5 w-9 rounded-full`), 16 px thumb, 150 ms toggle transition (S26). */
export function Switch({
  checked,
  onChange,
  ariaLabel,
  ariaDescribedBy,
  id,
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
  ariaDescribedBy?: string;
  id?: string;
  disabled?: boolean;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      aria-describedby={ariaDescribedBy}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`motion-toggle relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border disabled:cursor-not-allowed disabled:opacity-40 ${
        checked ? 'border-[var(--accent)] bg-[var(--accent)]' : 'border-[var(--border-control)] bg-[var(--surface)]'
      }`}
    >
      <span
        aria-hidden="true"
        className={`motion-toggle inline-block h-4 w-4 rounded-full shadow-sm ${
          checked ? 'translate-x-4 bg-[var(--on-accent)]' : 'translate-x-0.5 bg-[var(--text-muted)]'
        }`}
      />
    </button>
  );
}

/** Pill toggle (`aria-pressed`) for allergens and multi-select filters: a pill that marks its pressed state with the accent role. */
export function TogglePill({
  pressed,
  onClick,
  label,
  icon,
  size = 'md',
}: {
  pressed: boolean;
  onClick: () => void;
  label: string;
  icon?: ReactNode;
  size?: 'sm' | 'md';
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`motion-press inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border ${
        size === 'sm' ? 'h-7 px-2.5 type-label' : 'h-9 px-3 type-body-medium'
      } ${
        pressed
          ? 'border-[var(--accent-border)] bg-[var(--accent-subtle)] text-[var(--accent-text)]'
          : 'border-[var(--border-control)] bg-[var(--surface-raised)] text-[var(--text)] hover:bg-[var(--hover)] hover:text-[var(--text-strong)]'
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
