#!/usr/bin/env node
/**
 * Automated design-system audit for AMSY with the app's green accent (S9, S10, S12, S27, S28, S33, S34).
 * Enforces:
 * - Semantic CSS roles only (no raw hex, raw Tailwind palettes, or AMSY color ladders in components).
 * - Five interface type sizes via `.type-*` classes (no `text-xs`, `text-2xl`, etc.).
 * - Uppercase strictly from `SECTION_LABEL` (`components/ui/labels.ts`).
 * - Canonical Lucide icon map (`docs/DESIGN_SYSTEM.md`) and `ICON_SIZE.*` constants (no numeric `size={N}` literals).
 * - Retired shadows (`shadow-md`, `shadow-lg`), ad-hoc `z-*` classes, press scale (`active:scale-*`),
 *   non-40% disabled opacities, removed focus outlines, raw motion durations/easings, keyframe animations
 *   without `motion-reduce:animate-none`, and blocking browser dialogs (`alert`/`confirm`/`prompt`) are rejected.
 * - Nothing pulses (AMSY "Bewegung", S26): no animation without end other than a spinner, in markup or in a stylesheet.
 * - No native pickers, which the system draws outside AMSY and the themes (AMSY 5a): no `<select>`, no input of type
 *   time, date, datetime-local, month, week or color.
 * - Verbatim `amsy.css` + the green `#00883a` override (`lmu-theme.css`, ADR 0002) + `data-app="lmu"`.
 */
'use strict';

const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '..');
const WEB_SRC = path.join(REPO_ROOT, 'packages/web/src');
const DESIGN_DOC = path.join(REPO_ROOT, 'docs/DESIGN_SYSTEM.md');
const STYLES = path.join(WEB_SRC, 'styles');
const PRIVACY_PAGE = path.join(REPO_ROOT, 'packages/web/public/privacy.html');

// amsy.css and legal.css (the legal page form, S47) are the design system's exports, copied unchanged (ADR 0002). The
// pins name the version that was copied; when AMSY_REPO points at a checkout of the design system, its own sync check
// also confirms the copies are the current exports.
const AMSY_VERSION = '1.6.0';
const AMSY_COPIES = {
  'amsy.css': 'f1991335ce5f4b7978ff6bc76571a50010bcde91aed9394ea51729b9aec0464a',
  'legal.css': '41a7e86b6351b22f336860d73da06f375f98d832430f4001013bebb4b2e49d10',
};
// The legal pages load the AMSY copy with the app's green roles first, then the legal page form (S47)
const LEGAL_STYLESHEETS_RE = /<link rel="stylesheet" href="\/amsy\.css" \/>\s*<link rel="stylesheet" href="\/legal\.css" \/>/;

const RAW_TAILWIND_COLOR_RE =
  /\b(?:bg|text|border|ring|fill|stroke|divide|decoration|accent|caret|from|via|to|outline|ring-offset)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:\d{2,3})\b|\b(?:bg|text|border|fill|stroke|divide|accent|caret|from|via|to|outline|ring-offset)-(?:white|black)\b/g;
const RAW_HEX_COLOR_RE = /#[0-9a-fA-F]{3,8}\b/g;
const RAW_AMSY_LADDER_RE = /var\(--(?:gray|moss|spinel|amber|yew|sapphire|amethyst|danger|warning|success|info)-\d{2,3}\)/g;
const NON_AMSY_TYPE_RE = /\btext-(?:xs|sm|base|lg|xl|[2-9]xl)\b/g;
const ARBITRARY_TEXT_SIZE_RE = /\btext-\[\d+(?:\.\d+)?(?:px|rem)\]/g;
const RETIRED_SHADOW_RE = /\bshadow-(?:md|lg)\b/g;
const BARE_SHADOW_RE = /\bshadow(?![\w-])/g;
const NON_TOKEN_RADIUS_RE = /\brounded-(?:xs|sm|2xl|3xl|\[[^\]]+\])/g;
const TRANSITION_ALL_RE = /\btransition-all\b/g;
const ADHOC_Z_INDEX_RE = /\bz-(?:10|20|30|40|50|\[[^\]]+\])\b/g;
const PRESS_SCALE_RE = /\bactive:scale-\d+\b/g;
const BAD_DISABLED_OPACITY_RE = /\bdisabled:opacity-(?!40\b)\d+\b/g;
const BLOCKING_DIALOG_RE = /\b(?:window\.)?(?:alert|confirm|prompt)\s*\(/g;
const OUTLINE_NONE_RE = /\boutline-(?:none|hidden)\b/g;
const RAW_DURATION_RE = /\bduration-(?:\[[^\]]+\]|\d+)\b/g;
const RAW_EASING_RE = /\bease-\[[^\]]+\]/g;
const ANIMATE_RE = /\banimate-(?!none\b)[a-z0-9-]+\b/g;
const NATIVE_SELECT_RE = /<select(?![\w-])/g;
const NATIVE_PICKER_TYPE_RE = /\btype=\{?\s*["'`](time|date|datetime-local|month|week|color)["'`]/g;

// What the AMSY check of 2026-12-23 corrected, kept from coming back (the AMSY check list, step 3).
// The 11 px caption is for badges, counters and hints: the files that draw those (the nav labels and the map's own labels
// included). Descriptions use type-description.
const CAPTION_FILES = new Set([
  'packages/web/src/components/ui/Primitives.tsx',
  'packages/web/src/components/layout/AppShell.tsx',
  'packages/web/src/features/rooms/CampusMap.tsx',
]);
// Half steps (2, 6, 10, 14 px) belong inside a control, such as a button's padding; between parts the 4 px grid holds
const HALF_STEP_RE = /(?<![\w-])-?(?:gap|gap-[xy]|m[trblxy]?|p[trblxy]?|space-[xy])-(?:0\.5|1\.5|2\.5|3\.5)\b/g;
const SUBTLE_LINE_RE = /\b(?:border|divide)(?:-[trblxy])?-\[var\(--border-subtle\)\]/;
const CLASS_STRING_RE = /(["'`])((?:(?!\1)[^\\\n]|\\.)*)\1/g;

function walkFiles(dir, exts) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'locales' || entry.name === 'sw' || entry.name === 'node_modules') continue;
      results.push(...walkFiles(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

function readCanonicalIcons() {
  const md = fs.readFileSync(DESIGN_DOC, 'utf8');
  const icons = new Set();
  for (const line of md.split('\n')) {
    const match = /^\|\s*[^|]+\|\s*`([A-Z][A-Za-z0-9]*)`\s*\|/.exec(line);
    if (match && match[1]) icons.add(match[1]);
  }
  return icons;
}

function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

/** Findings for the native pickers in one source file (without its comments). */
function nativePickerFindings(relPath, source) {
  const selects = [...source.matchAll(NATIVE_SELECT_RE)].map(() => `${relPath}: native <select> (use components/ui/Select.tsx, AMSY 5a).`);
  const inputs = [...source.matchAll(NATIVE_PICKER_TYPE_RE)].map(
    (match) => `${relPath}: native picker type="${match[1]}" (use a typed field or the app's own select, AMSY 5a).`
  );
  return [...selects, ...inputs];
}

/** Findings for the rules the AMSY check added: caption only for badges, the 4 px grid, one screen title, visible lines. */
function amsyCheckFindings(relPath, source) {
  const findings = [];
  const inControls = relPath.startsWith('packages/web/src/components/ui/');
  if (!CAPTION_FILES.has(relPath) && /\btype-caption\b/.test(source)) {
    findings.push(`${relPath}: type-caption outside badges, counters and hints (descriptions use type-description).`);
  }
  if (!inControls) {
    for (const match of source.matchAll(HALF_STEP_RE)) {
      findings.push(`${relPath}: half step "${match[0]}" outside a control (4 px grid).`);
    }
  }
  if (!relPath.endsWith('components/ui/ScreenHeader.tsx') && /<h1(?![\w-])/.test(source)) {
    findings.push(`${relPath}: a screen title outside ScreenHeader.`);
  }
  for (const match of source.matchAll(CLASS_STRING_RE)) {
    if (SUBTLE_LINE_RE.test(match[2]) && match[2].includes('bg-[var(--surface-raised)]')) {
      findings.push(`${relPath}: a border-subtle line on surface-raised, invisible in Dark (use border).`);
    }
  }
  return findings;
}

// Nothing pulses (AMSY "Bewegung", S26): a sign moves only while what it stands for happens, and a placeholder stands
// still. The one motion without end is a spinner, which only turns: Tailwind's animate-spin, or keyframes that only rotate.
// Inside an arbitrary class the words are joined with underscores, so "infinite" has no word boundary before it there
const ENDLESS_CLASS_RE = /\banimate-(?:pulse|ping|bounce)\b|\banimate-\[[^\]]*infinite[^\]]*\]|\[animation:[^\]]*infinite[^\]]*\]/g;
const ENDLESS_SCRIPT_RE =
  /\banimationIterationCount\s*:\s*(?:["'`]infinite\b|Infinity\b)|\banimation\s*:\s*["'`][^"'`]*\binfinite\b|\b(?:iterations|repeat)\s*:\s*Infinity\b/g;
const CSS_ANIMATION_RE = /(animation(?:-iteration-count)?|--animate-[\w-]+)\s*:\s*([^;}]+)/g;
const ENDLESS_MESSAGE = 'endless animation (nothing pulses: only a spinner turns without end, AMSY "Bewegung", S26)';

/** Keyframes of one stylesheet by name, each marked whether it only rotates, as a spinner does. */
function rotatingKeyframes(css) {
  const keyframes = new Map();
  for (const match of css.matchAll(/@keyframes\s+([\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})*[^{}]*)\}/g)) {
    const declarations = [...match[2].matchAll(/([\w-]+)\s*:\s*([^;}]+)/g)];
    const rotates =
      declarations.length > 0 &&
      declarations.every(([, property, value]) => property === 'transform' && /^rotate\([^)]*\)$/.test(value.trim()));
    keyframes.set(match[1], rotates);
  }
  return keyframes;
}

/** Findings for motion that never ends in one file without its comments: markup classes and styles, or a stylesheet. */
function endlessMotionFindings(relPath, source) {
  if (!relPath.endsWith('.css')) {
    return [...source.matchAll(ENDLESS_CLASS_RE), ...source.matchAll(ENDLESS_SCRIPT_RE)].map(
      (match) => `${relPath}: ${ENDLESS_MESSAGE}: "${match[0]}".`
    );
  }
  const keyframes = rotatingKeyframes(source);
  const findings = [];
  for (const match of source.matchAll(CSS_ANIMATION_RE)) {
    if (!/\binfinite\b/.test(match[2])) continue;
    // The names come from the declaration itself, or for a bare iteration count from the animation-name of the same rule
    const rule = source.slice(source.lastIndexOf('{', match.index) + 1, source.indexOf('}', match.index));
    const names = `${match[2]} ${/animation-name\s*:\s*([^;}]+)/.exec(rule)?.[1] ?? ''}`
      .split(/[\s,]+/)
      .filter((name) => keyframes.has(name));
    if (names.length === 0 || !names.every((name) => keyframes.get(name))) {
      findings.push(`${relPath}: ${ENDLESS_MESSAGE}: "${match[0].trim()}".`);
    }
  }
  return findings;
}

function checkFile(relPath, content, canonicalIcons, findings) {
  const isCss = relPath.endsWith('.css');
  const isLabelsFile = relPath.endsWith('components/ui/labels.ts');

  if (relPath.endsWith('styles/amsy.css')) {
    if (!content.includes('[data-theme="dark"]')) findings.push(`${relPath}: missing AMSY dark theme block.`);
    if (!content.includes('[data-theme="dark"][data-black]')) findings.push(`${relPath}: missing AMSY pure-black block (S33).`);
    return;
  }

  if (relPath.endsWith('styles/lmu-theme.css')) {
    if (!content.includes("[data-app='lmu']") && !content.includes('[data-app="lmu"]')) {
      findings.push(`${relPath}: missing [data-app="lmu"] override block (ADR 0002).`);
    }
    if (!content.toLowerCase().includes('#00883a')) {
      findings.push(`${relPath}: missing the app's green #00883a token (ADR 0002).`);
    }
    return;
  }

  const codeOnly = stripComments(content);

  for (const match of codeOnly.matchAll(RAW_HEX_COLOR_RE)) {
    findings.push(`${relPath}: raw hex color "${match[0]}" (use semantic CSS variables, S10).`);
  }
  for (const match of codeOnly.matchAll(RAW_AMSY_LADDER_RE)) {
    findings.push(`${relPath}: raw AMSY ladder "${match[0]}" (use semantic role tokens, S10).`);
  }
  findings.push(...endlessMotionFindings(relPath, codeOnly));

  if (isCss) return;

  findings.push(...nativePickerFindings(relPath, codeOnly));
  findings.push(...amsyCheckFindings(relPath, codeOnly));

  for (const match of codeOnly.matchAll(RAW_TAILWIND_COLOR_RE)) {
    findings.push(`${relPath}: raw Tailwind palette class "${match[0]}" (use semantic CSS variables, S10).`);
  }
  for (const match of codeOnly.matchAll(NON_AMSY_TYPE_RE)) {
    findings.push(`${relPath}: non-AMSY typography utility "${match[0]}" (use .type-* scale, S27).`);
  }
  for (const match of codeOnly.matchAll(ARBITRARY_TEXT_SIZE_RE)) {
    findings.push(`${relPath}: arbitrary text size "${match[0]}" (use .type-* scale, S27).`);
  }
  for (const match of codeOnly.matchAll(RETIRED_SHADOW_RE)) {
    findings.push(`${relPath}: retired shadow "${match[0]}" (use shadow-sm/xl/2xl, the shared shadow scale).`);
  }
  for (const match of codeOnly.matchAll(BARE_SHADOW_RE)) {
    findings.push(`${relPath}: bare shadow "${match[0]}" (use shadow-sm/xl/2xl, the shared shadow scale).`);
  }
  for (const match of codeOnly.matchAll(NON_TOKEN_RADIUS_RE)) {
    findings.push(`${relPath}: non-token radius "${match[0]}" (radii 6/8/12/pill, S9).`);
  }
  for (const match of codeOnly.matchAll(TRANSITION_ALL_RE)) {
    findings.push(`${relPath}: "transition-all" animates layout; name the properties instead (S26).`);
  }
  for (const match of codeOnly.matchAll(ADHOC_Z_INDEX_RE)) {
    findings.push(`${relPath}: ad-hoc z-index "${match[0]}" (use LAYER constants from lib/layers.ts, S9).`);
  }
  for (const match of codeOnly.matchAll(PRESS_SCALE_RE)) {
    findings.push(`${relPath}: press scale "${match[0]}" disallowed (stable geometry, S10).`);
  }
  for (const match of codeOnly.matchAll(BAD_DISABLED_OPACITY_RE)) {
    findings.push(`${relPath}: disabled opacity "${match[0]}" must be disabled:opacity-40 (the shared disabled state).`);
  }
  for (const match of codeOnly.matchAll(OUTLINE_NONE_RE)) {
    findings.push(`${relPath}: "${match[0]}" removes the shared focus outline (S9, S26).`);
  }
  for (const match of codeOnly.matchAll(RAW_DURATION_RE)) {
    findings.push(`${relPath}: raw duration "${match[0]}" (use the AMSY --duration-* tokens, S26).`);
  }
  for (const match of codeOnly.matchAll(RAW_EASING_RE)) {
    findings.push(`${relPath}: raw easing "${match[0]}" (use --ease-enter/--ease-exit, S26).`);
  }
  for (const line of codeOnly.split('\n')) {
    ANIMATE_RE.lastIndex = 0;
    if (ANIMATE_RE.test(line) && !line.includes('motion-reduce:animate-none')) {
      findings.push(`${relPath}: keyframe animation without motion-reduce:animate-none on "${line.trim().slice(0, 80)}" (S26).`);
    }
  }
  if (!isLabelsFile && /\buppercase\b/.test(codeOnly)) {
    findings.push(`${relPath}: direct "uppercase" class outside SECTION_LABEL (S27).`);
  }
  for (const match of codeOnly.matchAll(BLOCKING_DIALOG_RE)) {
    findings.push(`${relPath}: blocking browser dialog "${match[0].trim()}" disallowed (S12).`);
  }

  for (const importMatch of codeOnly.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"]lucide-react['"]/g)) {
    const names = importMatch[1]
      .split(',')
      .map((item) =>
        item
          .trim()
          .split(/\s+as\s+/)[0]
          .trim()
      )
      .filter(Boolean);
    for (const iconName of names) {
      if (!canonicalIcons.has(iconName)) {
        findings.push(`${relPath}: Lucide icon "${iconName}" is not registered in docs/DESIGN_SYSTEM.md.`);
      }
    }
  }

  // Enforce ICON_SIZE constants instead of inline numeric size={16} literals (S9).
  for (const sizeMatch of codeOnly.matchAll(/<[A-Z][A-Za-z0-9]+\b[^>]*\bsize=\{(\d+)\}/g)) {
    findings.push(`${relPath}: literal icon size={${sizeMatch[1]}} — use ICON_SIZE.* from components/ui/iconSizes.ts.`);
  }
}

/** Findings for one AMSY copy (amsy.css or legal.css): its content must be the pinned export unchanged. */
function amsyCopyFindings(content, name = 'amsy.css') {
  const digest = crypto.createHash('sha256').update(content).digest('hex');
  if (digest === AMSY_COPIES[name]) return [];
  return [`packages/web/src/styles/${name}: not the unchanged AMSY ${AMSY_VERSION} export (copy export/${name} again and update the pin).`];
}

/** Asks the design system's own sync check, when a checkout is named in AMSY_REPO, whether the copies are current. */
function amsySyncFindings(repo) {
  if (!repo) return [];
  const copies = Object.keys(AMSY_COPIES).map((name) => path.join(STYLES, name));
  const result = spawnSync('python3', [path.join(repo, 'scripts/amsy_sync.py'), '--check', ...copies], { encoding: 'utf8' });
  if (result.status === 0) return [];
  return [`packages/web/src/styles: ${(result.stdout || result.stderr || 'AMSY sync check failed').trim()}`];
}

function runDesignAudit() {
  const findings = [
    ...Object.keys(AMSY_COPIES).flatMap((name) => amsyCopyFindings(fs.readFileSync(path.join(STYLES, name)), name)),
    ...amsySyncFindings(process.env.AMSY_REPO),
  ];
  const canonicalIcons = readCanonicalIcons();
  if (canonicalIcons.size === 0) {
    findings.push('docs/DESIGN_SYSTEM.md: canonical icon map is empty.');
  }

  const indexHtmlPath = path.join(REPO_ROOT, 'packages/web/index.html');
  const indexHtml = fs.readFileSync(indexHtmlPath, 'utf8');
  if (!indexHtml.includes('data-app="lmu"')) {
    findings.push('packages/web/index.html: missing data-app="lmu" on <html> (ADR 0002).');
  }
  const privacyPage = fs.readFileSync(PRIVACY_PAGE, 'utf8');
  if (!privacyPage.includes('data-app="lmu"') || !LEGAL_STYLESHEETS_RE.test(privacyPage)) {
    findings.push('packages/web/public/privacy.html: needs data-app="lmu" and /amsy.css before /legal.css (S47).');
  }

  const files = walkFiles(WEB_SRC, ['.ts', '.tsx', '.css']);
  for (const fullPath of files) {
    const relPath = path.relative(REPO_ROOT, fullPath);
    const content = fs.readFileSync(fullPath, 'utf8');
    checkFile(relPath, content, canonicalIcons, findings);
  }

  return { filesChecked: files.length, canonicalIconCount: canonicalIcons.size, findings };
}

if (require.main === module) {
  const result = runDesignAudit();
  if (result.findings.length > 0) {
    console.error(`Design audit failed (${result.findings.length} violation(s) across ${result.filesChecked} files):`);
    for (const finding of result.findings) {
      console.error(`  - ${finding}`);
    }
    process.exit(1);
  }
  console.log(`Design audit passed (${result.filesChecked} files, ${result.canonicalIconCount} registered icons, 0 violations).`);
}

module.exports = { runDesignAudit, amsyCopyFindings, nativePickerFindings, amsyCheckFindings, endlessMotionFindings };
