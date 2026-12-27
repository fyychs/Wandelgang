# ADR 0002: A Green That Matches LMU's on Top of AMSY's Shared Layer

- **Status:** Accepted (2026-11-30; amended to use a green that matches LMU's, `#00883a`)

## Context

Shared rule S10 assigns each app one main color on top of AMSY's shared layer (warm gray, status colors, surfaces, borders, Light/Dark/Pure black, type scale, radii, and motion). While AMSY's default green is Moss (`#327b54`), Wandelgang deliberately deviates from Moss and uses **a green that matches LMU's (`#00883a`)**, keeping every other AMSY role unchanged.

## Decision

1. Import `packages/web/src/styles/amsy.css` verbatim from the AMSY design system for all shared neutrals, status colors, surfaces, borders, Light/Dark/Pure black modes, typography, spacing, and motion tokens.
2. Add `packages/web/src/styles/lmu-theme.css` right after `amsy.css` defining `<html data-app="lmu">`:
   - **Light:** `--accent: #00883a` (`--on-accent: #ffffff`, 4.58:1 WCAG AA), `--accent-hover: #007531`, `--accent-active: #006128`, `--accent-text: #006b2d` (5.6–6.4:1 across all light surfaces), `--accent-subtle: #ebf7ef`, `--accent-muted: #d1eedb`, `--accent-border: #7fd09e`.
   - **Dark & Pure black:** `--accent: #52d687` (`--on-accent: var(--gray-900)`, 9.8:1), `--accent-hover: #6de09b`, `--accent-active: #8ae8b0`, `--accent-text: #52d687` (8.0–11.7:1 across dark, subtle, and `#000` surfaces), `--accent-subtle: #0c2918`, `--accent-muted: #143d24`, `--accent-border: #256e43`.
3. Components continue to reference semantic roles (`var(--bg)`, `var(--surface)`, `var(--surface-raised)`, `var(--accent)`, `var(--accent-text)`, etc.) exclusively — never hex literals or color ladders. Pure black remains an opt-in switch in Settings (off by default, S33).
4. Public texts call the color a green that matches LMU's, never LMU's own color or brand: Wandelgang is an independent project, not affiliated with LMU (2026-12-03).
5. Since AMSY 1.6.0 (2026-12-17) contrast is measured as APCA Lc (S34), with the pairs AMSY checks for its own main colors: `on-accent` on the three accent states and `accent-text` on `bg`, `surface`, `surface-raised` and `accent-subtle` at least Lc 60, `accent-ui` on the surfaces at least Lc 30, the icon's white glyph on its tile at least Lc 45. The dark `--accent-text` moved from `#52d687` (Lc 59.9 on `surface-raised`) to `#58d98b` (Lc 61.7); every other value stays. `tests/quality/accentContrast.test.ts` measures the pairs. The ratios in decision 2 are the WCAG 2 values of 2026-11-30.

## Consequences

- A green that matches LMU's (`#00883a`), with verified WCAG 2.1 AA contrast (>= 4.5:1 text, >= 3:1 controls) across Light, Dark, and Pure black.
- Zero changes to AMSY's verbatim stylesheet; the deviation lives in one isolated file (`lmu-theme.css`) checked by the automated design audit (S28).
- Status badges always pair an icon with a text label so the green accent is never confused with success status.
