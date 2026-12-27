# Design System

Wandelgang follows a shared design practice on top of **AMSY** 1.6.0 (`packages/web/src/styles/amsy.css`, copied verbatim from its export; the design audit pins the copy's SHA-256; since 1.5.0 it also gives native checkboxes, radios and sliders the accent through `accent-color`; since 1.6.0 contrast is measured as APCA Lc and the status texts in Dark and Pure black use step 300), with **a green that matches LMU's (`#00883a`)** as the accent override in `packages/web/src/styles/lmu-theme.css` (`data-app="lmu"`, ADR 0002).

## 1. Color roles and themes (S10, S11, S33, S34)

- Main color (a deviation from AMSY Moss, ADR 0002): **a green that matches LMU's** (`#00883a` light / `#52d687` dark, `--accent-text: #006b2d` light / `#58d98b` dark, APCA pairs in ADR 0002 decision 5).
- Shared AMSY layer unchanged: warm gray neutrals, semantic status colors (`success`, `warning`, `danger`, `info`), surfaces, borders, focus ring.
- Modes: **System** (default), **Light**, **Dark**, plus **Pure black** switch (off by default, replaces Dark surfaces `--bg`, `--surface`, `--surface-raised` with `#000` while preserving Dark borders and hover contrast).
- Components use semantic CSS variables exclusively. Never use hex literals, raw Tailwind color palettes, or AMSY ladder variables in components.
- Status always pairs an icon with a text label (never color alone).
- Anti-flash: `/theme-init.js` applies `data-theme` and `data-black` synchronously before the first paint.

## 2. Layout: Mobile-first AND Desktop-native

- **Full-viewport desktop shell (`>= 768px`)**: edge-to-edge fixed `17rem` (`272px`) left sidebar with `44px` (`h-11`) header bar, `ScrollFadeList` navigation, and bottom Settings entry; right workspace fills 100% of remaining viewport width with a matching `44px` top header bar — never boxed into a narrow centered mobile column on widescreen monitors.
- **Desktop multi-column & master-detail workspaces**:
  - **Home**: responsive 12-column bento grid across desktop viewports.
  - **Mensa**: desktop split-pane master-detail (`288px`/`320px` canteen list rail on left + independent scrolling menu pane with 2–3 column dish grid on right); compact horizontal canteen switcher on mobile.
  - **Roomfinder**: desktop split-pane master-detail (`384px`/`416px` search & buildings rail on left + live building/floor/room grid on right); drill-down with Back action on mobile.
  - **Libraries & Campus**: responsive 2–3 column grids on desktop, single column on mobile.
  - **Semester dates**: desktop 2-column split (active semester & term summaries on left, milestones timeline on right).
  - **Settings (S13)**: desktop 2-column layout (left tab navigation rail + right `SettingsSection` topic cards with `SettingRow` icon/title/ScopeBadge/description/control rows); on phones a strip of tabs at the top that scrolls sideways (`36px` tabs, a `16px` icon before the name, the open tab on `accent-subtle` with `accent-text`).
- **Screen header**: every screen starts with `ScreenHeader` (`components/ui/ScreenHeader.tsx`): `44px`, the title as the one `h1` in `heading` type, short facts on the right in `type-description`, a `border` line below.
- **Screen toolbars**: Search, filters, and tab selectors sit in a `ScreenToolbar` (`surface-raised`, `border` line below) directly below the header instead of floating on the scrolling content.
- **Cards**: one class, `CARD` (`components/ui/card.ts`): `surface-raised`, a `border` line, radius `12px`, `shadow-sm`. Lines on `surface-raised` are always `border`: in Dark `border-subtle` has the color of `surface-raised` and would not show (the design audit and `tests/e2e/amsyCheck.spec.ts` hold this).
- **Mobile (`< 768px`)**: `44px` sticky top header + `48px` bottom tab bar + narrow-screen (`< 360px`) German compound hyphenation.

## 3. Typography, controls, layers, and motion (S9, S26, S27)

- Font: system sans-serif (`var(--font-sans)`); monospace (`var(--font-mono)`) strictly for room codes, allergen codes, and versions.
- Five interface sizes: `11px` caption (`16px` line), `12px` label (`16px` line), `14px` body (`20px` line), `16px` title (`24px` line), `18px` heading (`24px` line). Touch text inputs are at least `16px`. The `.type-*` classes are Tailwind `@utility` definitions, so variants such as `pointer-coarse:type-input` compile.
- The caption is for badges, counters and hints only (the nav labels and the map's own labels included). A description below a title is `type-description`: the label size at body weight, 12/16 at 400, `4px` below its title.
- Text fields share one class, `FIELD` (`components/ui/field.ts`): `36px` with 14/20 text, `44px` with 16px text on touch.
- `Segmented` (`components/ui/Controls.tsx`), as in Scribbl: the track `36px`, `surface` with a `border` line, radius `8px`; segments `28px`, radius `6px`, `4px` apart; the chosen one `surface-raised` with a `border` ring, `shadow-sm`, weight 500 and `accent-text`. The chosen segment lies `4px` from the track's edge on all four sides (AMSY check 2a): the row's padding is `3px` inside the `1px` line. `fill="phone"` lets the segments share the row's width below `640px`. A control whose segments do not fit a `360px` phone in German is a `Select` at every width (cinema host, student clubs, student benefits, map area, language).
- Touch areas grow without taking room: the `touch-area` utility puts an invisible `::after` of at least `48px` around buttons, switches, pills and small links, never a minimum height or padding. The shade of a hover or press has the shape of the drawn part.
- Deleting asks in place (S12) with `InlineConfirm` (`components/ui/InlineConfirm.tsx`): a destructive confirm and a Cancel that fade in and, faster, out. The reset in Settings shows it where its button was; a schedule entry or a grade shows it on a line of its own in the entry's row (`features/timeline/DeleteEntry.tsx`), one row at a time, ended by Cancel, Escape or another row's trash button.
- Buttons and links drawn as buttons share `buttonClass(variant, size)`; a link to another site is a `link` button with `ExternalLink`, the one icon for leaving the app.
- Kinds of data (event kinds, schedule kinds, cinema and club categories) are category tags (`TagBadge` with `cat-*` tones), never status colors; status keeps its symbol and word.
- A border that merges with its fill (a switch that is on, the chosen map pin) is `border-transparent`, not a line in the fill's color.
- No native pickers (AMSY 5a, held by the design audit): a select is `components/ui/Select.tsx` (an anchored menu, a bottom sheet below `768px`); a date and a time are typed fields (`features/timeline/DateTimeFields.tsx`), the date as `TT.MM.JJJJ` or `MM/DD/YYYY`, the time as 24-hour `HH:MM`.
- Capitals only for section labels via `SECTION_LABEL` (`packages/web/src/components/ui/labels.ts`); sentence case everywhere else.
- Spacing grid: 4 px increments (`4, 8, 12, 16, 24`). Half steps (`2/6/10px`) are reserved for optical alignment inside one control (button padding, icon/label gaps, badge hairlines), never for card or section layout. Control heights: `28px` (`sm`, `h-7`), `36px` (`md`, `h-9`), `44px` (`lg`, `h-11`).
- Disabled controls always use `disabled:opacity-40` (40%). Never scale buttons on press.
- Icons use `ICON_SIZE` constants (`packages/web/src/components/ui/iconSizes.ts`: `14, 16, 18, 20, 24`) — never inline magic pixel literals.
- Z-index layers come from `packages/web/src/lib/layers.ts` (`0, 10, 20, 30, 40, 45, 50, 60`).
- Motion: `100ms` hover/press, `150ms` toggles & scroll-edge fades (`ScrollFadeList`), `180ms/140ms` rows, `200ms` panels, `300ms` drawers; entering `cubic-bezier(0.16, 1, 0.3, 1)`, leaving `cubic-bezier(0.4, 0, 1, 1)`; reduced motion disables transitions/animations.
- Tab content swaps use `.motion-tab` (180 ms fade plus 4 px lift) and reset the list to the top; the AMSY reduced-motion rule collapses both to 0 ms.
- Nothing pulses (AMSY "Bewegung"): the loading skeleton stands still, and the only motion without end is the spinner of the update notice while the page reloads. The design audit refuses any other endless animation, in markup or in a stylesheet.
- Food labels (`TagBadge`): accent for vegan/vegetarian, warning tone + `Wine` icon for alcohol, neutral for other diet and allergen labels, muted for additives; food labels are content, never status colors except the explicit alcohol warning marker. Facility tags on library cards and the Settings scope badge use the same pill.
- Border before shadow (`e0` border, `e1` `shadow-sm` cards & active segments, `e2` `shadow-xl` popovers, `e3` `shadow-2xl` modals; `shadow-md`/`shadow-lg` retired).
- The static privacy page at `/privacy.html` mirrors the AMSY light, dark, and Pure black surface roles and loads `/theme-init.js` before paint, so the stored theme applies there too.

## 4. Canonical Icon Map

Every Lucide icon used in the interface is registered here and verified by `scripts/design-audit.cjs`:

| Concept                 | Icon              | Notes                                 |
| ----------------------- | ----------------- | ------------------------------------- |
| Home / Today            | `Home`            | Primary navigation                    |
| Mensa / Dining          | `UtensilsCrossed` | Primary navigation and canteens       |
| Roomfinder / Buildings  | `Building2`       | Primary navigation and buildings      |
| Libraries               | `BookOpen`        | Primary navigation and UB locations   |
| Timeline / Semester     | `CalendarDays`    | Primary navigation and semester dates |
| Campus life / Explore   | `Compass`         | Cinema, sports, news, links           |
| Settings                | `Settings`        | Single tabbed settings screen (S13)   |
| Search                  | `Search`          | Filter inputs                         |
| Clear / Close           | `X`               | Clear search or dismiss inline panel  |
| Favorite                | `Star`            | Saved canteens, buildings, libraries  |
| Location / Map          | `MapPin`          | Addresses and map links               |
| External link           | `ExternalLink`    | Official LMU/UB/ZHS/OSM links         |
| Opening hours / Time    | `Clock`           | Open status and schedules             |
| Refresh / Sync          | `RefreshCw`       | Reload or refresh data                |
| App update available    | `RotateCw`        | Bottom update toast (S48)             |
| Theme: System           | `Monitor`         | Settings appearance                   |
| Theme: Light            | `Sun`             | Settings appearance                   |
| Theme: Dark             | `Moon`            | Settings appearance                   |
| Pure black              | `Contrast`        | Settings appearance switch (5a)       |
| Language                | `Languages`       | Settings language picker              |
| Globe / Web             | `Globe`           | Online / web source indicator         |
| Cinema                  | `Film`            | Campus cinema tab                     |
| Sports                  | `Dumbbell`        | ZHS sports tab                        |
| News                    | `Newspaper`       | LMU news tab                          |
| Links / Resources       | `Link2`           | Campus links tab                      |
| Status: Error / Warning | `AlertCircle`     | Inline error and status badge         |
| Status: Success / Open  | `CheckCircle2`    | Open now and synced indicator         |
| Status: Offline         | `WifiOff`         | Quiet offline notice (S35)            |
| Status: Info            | `Info`            | Informational notice                  |
| Chevron / Navigate      | `ChevronRight`    | List item drill-down                  |
| Select: open            | `ChevronDown`     | Field of the app's own select         |
| Select: chosen          | `Check`           | Chosen row in its list                |
| Back                    | `ArrowLeft`       | Detail back navigation                |
| Filter / Diet           | `Leaf`            | Vegan and vegetarian dietary filter   |
| Reset / Delete          | `Trash2`          | Inline-confirmed local reset          |
| Price / Wallet          | `Tag`             | Mensa price tier setting              |
| Faculty / Study         | `GraduationCap`   | LMU faculty selector                  |
| Privacy / Shield        | `Shield`          | Device-only storage section           |
| Source code             | `Code`            | AGPL source code link in Settings     |
| Imprint                 | `Scale`           | Operator imprint link in Settings     |
| Software licenses       | `FileText`        | Bundled package licenses in Settings  |
| Learning centers        | `LampDesk`        | Libraries screen group tab            |
| Database / Cache        | `Database`        | Server feeds & translation cache      |
| Interactive map         | `Map`             | Roomfinder map view toggle            |
| List view               | `List`            | Roomfinder list view toggle           |
| Zoom in                 | `ZoomIn`          | Interactive campus map zoom in        |
| Zoom out                | `ZoomOut`         | Interactive campus map zoom out       |
| Phone                   | `Phone`           | Library telephone contact links       |
| Add to calendar         | `CalendarPlus`    | Personal schedule & calendar actions  |
| Calendar date           | `Calendar`        | Upcoming Mensa dish date lookup       |
| Add item                | `Plus`            | Add schedule event or grade module    |
| Export / Download       | `Download`        | Export .ics calendar or JSON backup   |
| Import / Upload         | `Upload`          | Restore JSON backup                   |
| Clubs / Community       | `Users`           | Student clubs & initiatives tab       |
| Grades / ECTS           | `Award`           | Weighted GPA & ECTS progress tab      |
| Alcohol marker          | `Wine`            | Dietary warning badge on dishes       |

## 5. Legal pages

The privacy policy (`public/privacy.html`) and the imprint (`/imprint.html`, ADR 0007) use AMSY's legal page form (S47, AMSY 1.1.2 `components/Rechtstexte`; the copy of `legal.css` is 1.3.1's, whose comments name no app): `/amsy.css` (the AMSY copy with the app's green roles) and then `/legal.css` (AMSY's `export/legal.css`, copied unchanged into `src/styles/legal.css`), both served from `src/styles` by a Vite plugin. English first and German below, each in its own `surface-raised` frame, numbered sections, the version and its effective date, headings within the five interface sizes. The design audit pins both copies and checks that `privacy.html` loads them in that order.

The links stand where S47 puts them: "Imprint · Privacy" left-aligned directly below Settings in the desktop left sidebar (`SidebarLegalLinks`), and at the foot of every tab on phones where there is no sidebar (`LegalFooter`, `md:hidden`), both in `label` and `text-muted` (`components/layout/LegalLinks.tsx`). A device learns it once: a new one in the welcome card, one that dismissed the welcome before in a separate note on Home (`features/home/onceNotices.ts`, key `wandelgang_legal_links_v1`).

## 6. Update notice (S48)

When `/api/health` reports a strictly newer semantic version than the loaded client (`packages/shared/src/domain/version.ts`, `packages/web/src/lib/appUpdate.ts`), `AppUpdateNotice` (`packages/web/src/components/layout/AppUpdateNotice.tsx`) appears outside the routes and error boundaries at the bottom of the toast stack (`LAYER.toast`, `max-w-96`, `surface-raised`, 1 px `border`, `rounded-xl`, `shadow-2xl`, above the mobile bottom bar on phones): `RotateCw` (16 px) + wrapping `type-body-medium` sentence (`Update available (v1.2.3)` / `Update verfügbar (v1.2.3)`), primary `sm` button (`Reload` / `Neu laden`, keeping its label and width while disabled with a spinning icon per AMSY 1.2.2), and `sm` `X` dismiss icon button (`Dismiss` / `Schließen`). It checks at start, on reconnect, on tab visibility, every minute while open and visible, and on lazy chunk load errors (`vite:preloadError`, dynamic import rejections); it never reloads automatically. Reload unregisters service workers, clears Cache Storage, and navigates with a fresh query parameter. Dismissal stays for that version in `sessionStorage` until the next start or a newer version.

## 7. App icons (S49)

One full-bleed 512 × 512 square master in a green that matches LMU's (`#00883a`, ADR 0002) with the neoclassical portico glyph in `on-accent` white (`#ffffff`, 4.53:1 contrast) at 72 % of the edge, optically centered (`packages/web/public/icon.svg`). `scripts/generate-icons.py` renders all sizes and verifies glyph bounds (65–85 %, within 1 % of center) and safe zone:

- **Tile (25 % radius where no platform rounds it):** `favicon.svg`, `favicon.ico` (16/32/48), `icons/icon-192.png`, `icons/icon-512.png` (`"purpose": "any"`), and the shell brand mark (`rounded-md` = 6 px at 24 px).
- **Opaque full-bleed square for platform masks:** `apple-touch-icon.png` (180 × 180 RGB) and `icons/icon-maskable-{192,512}.png` (`"purpose": "maskable"`, glyph scaled into the 80 % central safe circle).

`tests/quality/appIcons.test.ts` checks the master, manifest entries, opaque corners, 25 % rounding, glyph bounds, optical centering, and maskable safe zone on the committed files.

## 8. Known deviations

- **Accent green (`lmu-theme.css`)**: Override of AMSY's Moss green with a green that matches LMU's (`#00883a` light / `#52d687` dark), recorded in ADR 0002. All other AMSY tokens remain verbatim.
- **PWA splash background:** the Web App Manifest supports one static `background_color` (`#faf9f7`); the app itself applies the stored theme before first paint and never flashes white.
- **Destructive hover:** the destructive button uses `hover:opacity-90` because AMSY defines no `--danger-hover` role; the fill stays `--danger` and the label stays `--on-danger`.
- **Campus sections on a phone** (AMSY check 2026-12-23): the five sections do not fit a `360px` row and scroll sideways inside the segmented track. A select would hide where one is; a tab strip like the settings one is proposed instead.
- **The segment row's `3px` padding** is off the 4 px grid so that the chosen segment lies `4px` from the track's edge on all four sides; the `1px` line makes up the rest.
- **`legal.css` as exported by AMSY 1.6.0** (copied unchanged): `strong` renders at weight 700, which the type scale does not have, and `.legal-note` has a radius of `4px` and a `3px` line on the left. Reported to the design system rather than changed in the copy.
- **The phone's text size and animation speed** are not followed yet: the app follows the browser's zoom, and its layout holds at `216` CSS px wide.
