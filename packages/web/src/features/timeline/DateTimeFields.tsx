/**
 * Typed date and time fields (AMSY 5a: the browser's own pickers are never used). The form holds the stored value
 * ("HH:MM", "yyyy-mm-dd", '' when empty, null while the text cannot be read); the field keeps the typed text until it
 * can write it back normalized on leaving, and says under itself what it expects when it cannot (S12).
 */
import { useState, type KeyboardEvent } from 'react';
import { t } from '@lingui/core/macro';
import { FIELD } from '../../components/ui/field.ts';
import { useActiveLanguage } from '../../i18n/index.ts';
import { formatDate, parseDate, parseTime, stepTime } from './dateTimeText.ts';

/** How far ArrowUp and ArrowDown move a time. */
const STEP_MINUTES = 5;

interface FieldProps {
  id: string;
  value: string | null;
  onChange: (value: string | null) => void;
  /** Show the error although the field was not left, after a try to save. */
  showError: boolean;
}

interface TypedFieldProps extends FieldProps {
  parse: (text: string) => string | null;
  format: (value: string) => string;
  placeholder: string;
  error: string;
  /** The text one step up (1) or down (-1), where the arrow keys step. */
  step?: (text: string, direction: 1 | -1) => string | null;
}

function TypedField({ id, value, onChange, showError, parse, format, placeholder, error, step }: TypedFieldProps) {
  // What is being typed or cannot be read; null shows the value in its written form
  const [draft, setDraft] = useState<string | null>(null);
  const [left, setLeft] = useState(false);
  const shown = draft ?? format(value ?? '');
  const invalid = value === null && (left || showError);
  const errorId = `${id}-error`;

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    const vertical = event.key === 'ArrowUp' || event.key === 'ArrowDown';
    if (!step || !vertical || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const next = step(shown, event.key === 'ArrowUp' ? 1 : -1);
    if (next === null) return;
    setDraft(null);
    onChange(next);
  }

  return (
    <>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={shown}
        placeholder={placeholder}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? errorId : undefined}
        onChange={(event) => {
          setDraft(event.target.value);
          setLeft(false);
          onChange(parse(event.target.value));
        }}
        onBlur={() => {
          if (value !== null) setDraft(null);
          setLeft(true);
        }}
        onKeyDown={handleKeyDown}
        className={`${FIELD} tabular-nums`}
      />
      {invalid && (
        <p id={errorId} role="alert" className="type-label text-[var(--danger-text)]">
          {error}
        </p>
      )}
    </>
  );
}

/** A time as "HH:MM", 24-hour in both languages; ArrowUp and ArrowDown step five minutes. */
export function TimeField(props: FieldProps) {
  return (
    <TypedField
      {...props}
      parse={parseTime}
      format={(value) => value}
      placeholder={t`HH:MM`}
      error={t`Enter a time as HH:MM.`}
      step={(text, direction) => stepTime(text, direction * STEP_MINUTES)}
    />
  );
}

/** A date as "TT.MM.JJJJ" in German and "MM/DD/YYYY" in English. */
export function DateField(props: FieldProps) {
  const locale = useActiveLanguage();
  const pattern = t`MM/DD/YYYY`;
  return (
    <TypedField
      {...props}
      parse={(text) => parseDate(text, locale)}
      format={(value) => formatDate(value, locale)}
      placeholder={pattern}
      error={t`Enter a date as ${pattern}.`}
    />
  );
}
