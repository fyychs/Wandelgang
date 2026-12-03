import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { runDesignAudit, amsyCopyFindings } = require('../../scripts/design-audit.cjs') as {
  runDesignAudit: () => { filesChecked: number; canonicalIconCount: number; findings: string[] };
  amsyCopyFindings: (content: string, name?: string) => string[];
};

describe('design system audit (S28)', () => {
  it('passes all AMSY Moss token, typography, icon, and dialog checks with zero violations', () => {
    const result = runDesignAudit();
    expect(result.filesChecked).toBeGreaterThan(15);
    expect(result.canonicalIconCount).toBeGreaterThan(20);
    expect(result.findings).toEqual([]);
  });

  it('refuses an AMSY copy that differs from the pinned export', () => {
    expect(amsyCopyFindings(':root { --accent: #ff0000; }')).toEqual([
      'packages/web/src/styles/amsy.css: not the unchanged AMSY 1.5.0 export (copy export/amsy.css again and update the pin).',
    ]);
    expect(amsyCopyFindings('.legal h1 { font-size: 24px; }', 'legal.css')).toEqual([
      'packages/web/src/styles/legal.css: not the unchanged AMSY 1.5.0 export (copy export/legal.css again and update the pin).',
    ]);
  });
});
