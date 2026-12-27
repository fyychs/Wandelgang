/**
 * S34 for Wandelgang's own accent (ADR 0002 decision 5): the green override in lmu-theme.css reaches the contrast AMSY
 * requires of its own main colors, on AMSY's surfaces in Light, Dark and Pure black, measured as AMSY 1.6.0 measures it
 * (APCA-W3 0.0.98G-4g lightness contrast Lc, absolute value; scripts/amsy_check.py in the design system). The app
 * icon's white glyph reaches Lc 45 on its tile.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const STYLES = path.resolve(import.meta.dirname, '../../packages/web/src/styles');
const LC_TEXT = 60;
const LC_UI = 30;
const LC_ICON_GLYPH = 45;
const SURFACES = ['bg', 'surface', 'surface-raised'] as const;

type Theme = 'light' | 'dark' | 'black';
type Tokens = Record<string, string>;

/** A #rgb or #rrggbb color spelled out as lower-case #rrggbb. */
function normalize(color: string): string {
  const c = color.trim().toLowerCase();
  return /^#[0-9a-f]{3}$/.test(c) ? `#${[...c.slice(1)].map((ch) => ch + ch).join('')}` : c;
}

/** APCA luminance Ys: sRGB read as a plain 2.4 power, soft-clamped near black. */
function screenLuminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  const y = 0.2126729 * r ** 2.4 + 0.7151522 * g ** 2.4 + 0.072175 * b ** 2.4;
  return y >= 0.022 ? y : y + (0.022 - y) ** 1.414;
}

/** APCA lightness contrast of text on a background, as an absolute value. */
function lc(text: string, background: string): number {
  const yText = screenLuminance(normalize(text));
  const yBack = screenLuminance(normalize(background));
  if (Math.abs(yBack - yText) < 0.0005) return 0;
  if (yBack > yText) {
    const sapc = (yBack ** 0.56 - yText ** 0.57) * 1.14;
    return sapc < 0.1 ? 0 : (sapc - 0.027) * 100;
  }
  const sapc = (yBack ** 0.65 - yText ** 0.62) * 1.14;
  return sapc > -0.1 ? 0 : Math.abs((sapc + 0.027) * 100);
}

/** The custom properties of every top-level or @media-nested block, keyed by selector (media query prefixed). */
function cssBlocks(css: string): Map<string, Tokens> {
  const source = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const blocks = new Map<string, Tokens>();
  let pos = 0;
  for (let open = source.indexOf('{', pos); open !== -1; open = source.indexOf('{', pos)) {
    const selector = source.slice(pos, open).trim().replace(/\s+/g, ' ');
    let depth = 1;
    let i = open + 1;
    while (depth > 0) {
      if (source[i] === '{') depth += 1;
      if (source[i] === '}') depth -= 1;
      i += 1;
    }
    const body = source.slice(open + 1, i - 1);
    if (selector.startsWith('@media')) {
      for (const [inner, vars] of cssBlocks(body)) blocks.set(`${selector} ${inner}`, vars);
    } else {
      const vars: Tokens = {};
      for (const m of body.matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/g)) vars[m[1]!] = m[2]!.trim();
      blocks.set(selector, { ...blocks.get(selector), ...vars });
    }
    pos = i;
  }
  return blocks;
}

function block(blocks: Map<string, Tokens>, selector: string): Tokens {
  const found = blocks.get(selector);
  if (!found) throw new Error(`no block ${selector}`);
  return found;
}

/** Follows var(--name) references to a literal color within one theme's scope. */
function resolve(scope: Tokens, name: string): string {
  const value = scope[name];
  if (value === undefined) throw new Error(`--${name} is not defined`);
  const ref = /^var\(--([a-z0-9-]+)\)$/.exec(value);
  return ref ? resolve(scope, ref[1]!) : normalize(value);
}

const amsy = cssBlocks(fs.readFileSync(path.join(STYLES, 'amsy.css'), 'utf8'));
const lmu = cssBlocks(fs.readFileSync(path.join(STYLES, 'lmu-theme.css'), 'utf8'));
const root = block(amsy, ':root');
const amsyLight = { ...root, ...block(amsy, ':root, [data-theme="light"]') };
const amsyDark = { ...amsyLight, ...block(amsy, '[data-theme="dark"]') };
const lmuDark = block(lmu, "[data-app='lmu'][data-theme='dark']");
const scopes: Record<Theme, Tokens> = {
  light: { ...amsyLight, ...block(lmu, "[data-app='lmu']") },
  dark: { ...amsyDark, ...block(lmu, "[data-app='lmu']"), ...lmuDark },
  black: { ...amsyDark, ...block(amsy, '[data-theme="dark"][data-black]'), ...block(lmu, "[data-app='lmu']"), ...lmuDark },
};

const PAIRS: [number, string, string][] = [
  ...['accent', 'accent-hover', 'accent-active'].map((bg): [number, string, string] => [LC_TEXT, 'on-accent', bg]),
  ...[...SURFACES, 'accent-subtle'].map((bg): [number, string, string] => [LC_TEXT, 'accent-text', bg]),
  ...SURFACES.map((bg): [number, string, string] => [LC_UI, 'accent-ui', bg]),
];

describe('accent contrast (S34, APCA)', () => {
  it.each(['light', 'dark', 'black'] as const)('every accent pair reaches its Lc in %s', (theme) => {
    const scope = scopes[theme];
    const low = PAIRS.flatMap(([need, fg, bg]) => {
      const value = lc(resolve(scope, fg), resolve(scope, bg));
      return value >= need ? [] : [`${fg} on ${bg}: Lc ${value.toFixed(1)} < ${need}`];
    });
    expect(low).toEqual([]);
  });

  it('follows the system dark mode with the same values as the chosen one', () => {
    expect(block(lmu, "@media (prefers-color-scheme: dark) [data-app='lmu']:not([data-theme='light'])")).toEqual(lmuDark);
  });

  it("the icon's white glyph reaches Lc 45 on the green tile", () => {
    expect(lc('#ffffff', resolve(scopes.light, 'lmu'))).toBeGreaterThanOrEqual(LC_ICON_GLYPH);
  });

  it('measures like AMSY: known reference values', () => {
    expect(lc('#000000', '#ffffff')).toBeCloseTo(106.04, 1);
    expect(lc('#ffffff', '#000000')).toBeCloseTo(107.88, 1);
    expect(lc('#888888', '#ffffff')).toBeCloseTo(63.06, 1);
  });
});
