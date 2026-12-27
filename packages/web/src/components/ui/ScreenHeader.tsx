/**
 * The 44 px title bar at the top of every screen (S9): the screen's name in `heading` and an optional quiet note on
 * the right (when the data was updated, which prices are shown). It sits on `surface-raised`, so its line is `border`:
 * in Dark `border-subtle` has the color of `surface-raised` and would not show (scribbl-practice.md 5a, "Lines").
 * The note gives way to the title: under 320 px of header (a phone at 130 % zoom and more) it is not shown, so the
 * screen's name stays readable (AMSY check 2026-12-23: at 200 % the note had pushed "Libraries" out entirely).
 */
import type { ReactNode } from 'react';

export function ScreenHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="@container flex h-11 shrink-0 items-center justify-between gap-4 border-b border-[var(--border)] bg-[var(--surface-raised)] px-4 md:px-6">
      <h1 className="min-w-0 truncate type-heading text-[var(--text-strong)]">{title}</h1>
      {children && (
        <div className="flex shrink-0 items-center gap-3 type-description text-[var(--text-muted)] @max-xs:hidden">{children}</div>
      )}
    </header>
  );
}
