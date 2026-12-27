import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { runDesignAudit, amsyCopyFindings, nativePickerFindings, amsyCheckFindings, endlessMotionFindings } =
  require('../../scripts/design-audit.cjs') as {
    runDesignAudit: () => { filesChecked: number; canonicalIconCount: number; findings: string[] };
    amsyCopyFindings: (content: string, name?: string) => string[];
    nativePickerFindings: (relPath: string, source: string) => string[];
    amsyCheckFindings: (relPath: string, source: string) => string[];
    endlessMotionFindings: (relPath: string, source: string) => string[];
  };
const ENDLESS = 'endless animation (nothing pulses: only a spinner turns without end, AMSY "Bewegung", S26)';

const SCREEN = 'packages/web/src/features/mensa/Example.tsx';

describe('design system audit (S28)', () => {
  it('passes all AMSY Moss token, typography, icon, and dialog checks with zero violations', () => {
    const result = runDesignAudit();
    expect(result.filesChecked).toBeGreaterThan(15);
    expect(result.canonicalIconCount).toBeGreaterThan(20);
    expect(result.findings).toEqual([]);
  });

  it('refuses a native select and the inputs the system fills from a picker of its own (AMSY 5a)', () => {
    const select = '<select aria-label="Size"><option>Small</option></select>';
    expect(nativePickerFindings('a.tsx', select)).toEqual(['a.tsx: native <select> (use components/ui/Select.tsx, AMSY 5a).']);
    for (const type of ['time', 'date', 'datetime-local', 'month', 'week', 'color']) {
      for (const attribute of [`type="${type}"`, `type='${type}'`, `type={'${type}'}`]) {
        expect(nativePickerFindings('a.tsx', `<input\n  value={v}\n  ${attribute}\n/>`)).toEqual([
          `a.tsx: native picker type="${type}" (use a typed field or the app's own select, AMSY 5a).`,
        ]);
      }
    }
  });

  it("lets the app's own select and typed fields pass", () => {
    const own = '<Select label="Size" value={v} options={o} onChange={set} />\n<input type="text" />\n<input type="search" />';
    expect(nativePickerFindings('a.tsx', `${own}\nif (input.type === 'date') return;\nconst entry = { type: 'date' };`)).toEqual([]);
  });

  it('keeps what the AMSY check corrected from coming back', () => {
    expect(amsyCheckFindings(SCREEN, '<p className="mt-1 type-caption">Updated</p>')).toEqual([
      `${SCREEN}: type-caption outside badges, counters and hints (descriptions use type-description).`,
    ]);
    expect(amsyCheckFindings(SCREEN, '<div className="flex gap-1.5 -mt-0.5 lg:px-2.5" />')).toEqual([
      `${SCREEN}: half step "gap-1.5" outside a control (4 px grid).`,
      `${SCREEN}: half step "-mt-0.5" outside a control (4 px grid).`,
      `${SCREEN}: half step "px-2.5" outside a control (4 px grid).`,
    ]);
    expect(amsyCheckFindings(SCREEN, '<h1 className="type-heading">Mensa</h1>')).toEqual([
      `${SCREEN}: a screen title outside ScreenHeader.`,
    ]);
    expect(amsyCheckFindings(SCREEN, '<li className="border-b border-[var(--border-subtle)] bg-[var(--surface-raised)]" />')).toEqual([
      `${SCREEN}: a border-subtle line on surface-raised, invisible in Dark (use border).`,
    ]);
  });

  it('lets descriptions, the grid, the shared header and lines in `border` pass', () => {
    const fine =
      '<p className="mt-1 type-description">a</p>\n<ul className="divide-y divide-[var(--border)] bg-[var(--surface-raised)] gap-1 w-1.5" />';
    expect(amsyCheckFindings(SCREEN, fine)).toEqual([]);
    expect(amsyCheckFindings(SCREEN, '<aside className="border-r border-[var(--border-subtle)] bg-[var(--surface)]" />')).toEqual([]);
    expect(amsyCheckFindings('packages/web/src/components/ui/Controls.tsx', "md: 'min-h-9 px-3 py-1.5'")).toEqual([]);
    expect(amsyCheckFindings('packages/web/src/components/ui/Primitives.tsx', '<span className="type-caption" />')).toEqual([]);
  });

  it('refuses motion without end other than a spinner: the placeholder that breathed is caught (AMSY "Bewegung")', () => {
    const breathing =
      '.motion-skeleton { animation: breathe 450ms ease infinite alternate; }\n@keyframes breathe { from { opacity: 0.55; } to { opacity: 1; } }';
    expect(endlessMotionFindings('a.css', breathing)).toEqual([`a.css: ${ENDLESS}: "animation: breathe 450ms ease infinite alternate".`]);
    expect(
      endlessMotionFindings(
        'a.css',
        '.a { animation-name: grow; animation-iteration-count: infinite; }\n@keyframes grow { to { transform: scale(1.1); } }'
      )
    ).toEqual([`a.css: ${ENDLESS}: "animation-iteration-count: infinite".`]);
    expect(endlessMotionFindings('a.css', '@theme { --animate-blink: blink 1s infinite; }')).toEqual([
      `a.css: ${ENDLESS}: "--animate-blink: blink 1s infinite".`,
    ]);
    const markup =
      '<span className="animate-pulse" />\n<i className="animate-[blink_1s_infinite]" />\nel.animate(frames, { iterations: Infinity });';
    expect(endlessMotionFindings(SCREEN, markup)).toEqual([
      `${SCREEN}: ${ENDLESS}: "animate-pulse".`,
      `${SCREEN}: ${ENDLESS}: "animate-[blink_1s_infinite]".`,
      `${SCREEN}: ${ENDLESS}: "iterations: Infinity".`,
    ]);
  });

  it('lets a spinner turn and motion that ends pass', () => {
    const spinner =
      '.spin { animation: turn 1s linear infinite; }\n@keyframes turn { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }';
    expect(endlessMotionFindings('a.css', spinner)).toEqual([]);
    expect(endlessMotionFindings('a.css', '.in { animation: rise 180ms ease both; }\n@keyframes rise { from { opacity: 0; } }')).toEqual(
      []
    );
    expect(endlessMotionFindings(SCREEN, '<RefreshCw className="animate-spin motion-reduce:animate-none" />')).toEqual([]);
    expect(
      endlessMotionFindings(SCREEN, "<b style={{ animationIterationCount: 2 }} />\n<i style={{ animationIterationCount: 'infinite' }} />")
    ).toEqual([`${SCREEN}: ${ENDLESS}: "animationIterationCount: 'infinite".`]);
  });

  it('refuses an AMSY copy that differs from the pinned export', () => {
    expect(amsyCopyFindings(':root { --accent: #ff0000; }')).toEqual([
      'packages/web/src/styles/amsy.css: not the unchanged AMSY 1.6.0 export (copy export/amsy.css again and update the pin).',
    ]);
    expect(amsyCopyFindings('.legal h1 { font-size: 24px; }', 'legal.css')).toEqual([
      'packages/web/src/styles/legal.css: not the unchanged AMSY 1.6.0 export (copy export/legal.css again and update the pin).',
    ]);
  });
});
