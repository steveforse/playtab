# Appearance settings: fonts, size, colour mode

Status: planned 2026-10-07 for the branch `feature/appearance-settings`. Roadmap item 33.
Mirrors the BookStack design page for this feature; the repo copy is authoritative.

---

## A. What exists today (measured, not assumed)

| Fact | Evidence |
| --- | --- |
| Three font stacks are declared and **none of them loads** | `app/frontend/styles/base.css:4-6` names `'IBM Plex Sans'`, `'IBM Plex Mono'`, `'Newsreader'`; there is no `@font-face` in any stylesheet and no font link in `app/views/layouts/application.html.erb`. The browser falls back to `system-ui`, `ui-monospace` and `Georgia`. |
| Only one bundled font is a real file | `app/frontend/public/font/` holds Bravura (alphaTab notation) only. |
| One hard-coded light palette | `base.css:2-38` defines ~30 colour custom properties plus literal `color: #2a3834` / `background: #f4f7f6`. Other stylesheets add literals (e.g. `styles/playback.css:113` `border: 1px solid #d1dbc8`). |
| No colour mode of any kind | No `prefers-color-scheme`, `color-scheme`, `data-theme` or `data-color-mode` anywhere in `app/frontend` or `app/views`. |
| One root font size | `base.css:34` `font-size: 14px`; `styles/workspace.css:554` repeats `14px`. |
| Player preferences are **not persisted** | `app/frontend/App.tsx:259` keeps them in `useState(defaultPlayerPreferences)`; the only stored preference in the app is `playtab:properties-hidden` (`App.tsx:202,205`). |
| Attribution is stale | `THIRD_PARTY.md:16` claims DM Sans / Libre Baskerville "served through Google Fonts"; nothing in the app references them. |

Consequence for this feature: a serif/sans choice is not a toggle — the fonts have to be shipped first, and a colour mode has to be built from scratch.

---

## B. Design

### Principles

1. **One place for appearance.** A real page, not a dialog inside the score. Score settings stays about the music.
2. **Tokens, not literals.** Every colour and size the user can change must already be a custom property; the page only flips tokens.
3. **Applies everywhere in one pass.** Library, practice, edit, print, and the alphaTab surface.
4. **No flash.** The stored choice is applied before first paint.
5. **Serif and sans are both real.** Each is a shipped, licensed webfont, not a stack name.

### The page

```
┌ Title bar 48 ─────────────────────────────────────────────────────────────┐
│ ← Library   Appearance                                        Sign out      │
├───────────────────────────────────────────────────────────────────────────┤
│  TYPEFACE                                                                   │
│    Interface     ○ Sans (IBM Plex Sans)   ● Serif (Newsreader)             │
│    Numbers & technical   ○ Mono (IBM Plex Mono)  ○ Follow interface       │
│    Score text (notation + TAB)  ○ Follow interface  ○ Serif  ○ Sans       │
│  SIZE            [ A-  ─────●─────  A+ ]   16 px  (12 … 22)               │
│    Score text scale        [ 90% ──●── 130% ]                             │
│  COLOUR MODE     ○ Light   ○ Dark   ● Match system   (system: Dark)      │
│  PREVIEW  ─ a live score fragment + a lyric block, re-rendered on change  │
│  [ Reset to defaults ]                                                    │
└───────────────────────────────────────────────────────────────────────────┘
```

- Typeface and colour mode apply on change (no Save button); size applies on slider release.
- The preview is the real player component at reduced height, so what you see is what the score does.
- Keyboard, labels and axe-clean at every step, matching the a11y pass in item 24.

### Mechanism

| Concern | Decision |
| --- | --- |
| Font files | Self-host under `app/frontend/public/font/`, `@font-face` with `font-display: swap`. No Google Fonts: no third-party request, works offline, keeps the CSP tight. |
| Typeface switch | `:root[data-typeface='serif']` / `'sans'` re-point `--font-ui`, `--font-title`, `--font-mono`. Components keep using `var(--font-*)`; the 17 `font-family` declarations in `styles/*.css` stay untouched. |
| Size | `:root { --ui-scale: 1 }` and `font-size: calc(14px * var(--ui-scale))`; every existing `px` size in the app is converted to `em`/`rem` so one number scales the app. Score text scale maps to alphaTab `settings.notation.fontFamily` / `guitarTabScore.fontFamily` and the display font sizes. |
| Colour mode | `:root[data-color-mode='dark']` overrides the palette; `match system` listens to `matchMedia('(prefers-color-scheme: dark)')`. All literal colours in `styles/*.css` are replaced by tokens first — that sweep is the bulk of the work. |
| No flash | A ~10-line inline script in `application.html.erb` reads the stored settings and sets the `data-*` attributes before the stylesheet paints. |
| Persistence | See decision D1 below. |
| Print | Print output stays light (`@media print` forces the light palette) as in item 24's print stylesheet. |

---

## C. Tickets

| ID | Work | Acceptance |
| --- | --- | --- |
| AP-01 | Ship the fonts: Newsreader (serif), IBM Plex Sans, IBM Plex Mono; `@font-face` + attribution; fix `THIRD_PARTY.md:16` | Each family renders its own glyphs in a browser check; OFL licences bundled; no third-party font request in the network log |
| AP-02 | Token sweep: every literal colour/size in `styles/*.css` becomes a custom property | `grep` finds no hex colour outside the palette block; visual diff of the app is unchanged in light mode |
| AP-03 | Dark palette + `data-color-mode` + system matching + apply-before-paint | Light/dark/system all work; axe reports no contrast failure in **either** mode (≥4.5:1); print stays light |
| AP-04 | Appearance page (route, controls, live preview, reset) | All controls change the live UI immediately; keyboard-operable; axe clean |
| AP-05 | Size scale across UI + score (`--ui-scale`, alphaTab font settings) | 12 px and 22 px both render without clipping, overflow or unreadable notation; score text scale follows its control |
| AP-06 | Account store: `preferences` column, `PATCH` endpoint scoped to the signed-in account, `localStorage` fallback, apply-before-paint | Choice survives reload, sign-out/sign-in and a second browser; the endpoint rejects writes to another account; unit tests cover the store, the browser test covers the page end to end |

---

## D. Decisions (2026-10-07)

- **D1 — persistence: on the account.** A `preferences` JSON column on the user, read at sign-in and written on change, with `localStorage` as the fallback for signed-out pages. Consequences: a migration, a `PATCH` endpoint scoped to the signed-in account (matching item 9's per-account APIs), and a read that must not block first paint.
- **D2 — score typography: in scope.** Serif/sans and the size scale apply to the alphaTab surface through `settings.notation` / `settings.guitarTabScore`, not CSS. Consequences: AP-05 carries the notation layout tests and print parity, and the page's live preview is the real player component.

---

## E. Risks

1. **The token sweep (AP-02) is the risk, not the settings page.** ~30 palette properties plus literals across 10 stylesheets; a missed literal shows up only in dark mode. Mitigation: a browser test that screenshots the library, practice, edit and print views in both modes.
2. **Font licensing.** Newsreader and IBM Plex are OFL — bundling is fine, subsetting is allowed, the licence file must ship with them.
3. **FOUC and layout shift** on first paint with `font-display: swap`; mitigate by keeping metric-similar fallbacks (`Georgia`, `ui-monospace`, `system-ui`) as today.
4. **alphaTab typography is not CSS.** Its fonts and sizes go through `settings.notation` / `settings.guitarTabScore`, so the score needs its own code path, not the CSS variables.
5. **Scale regressions in the editor.** The workbench uses fixed pixel heights (title bar 48, command bar 44); a 22 px UI needs those to grow, so the layout tests in item 24's suite must run at both ends of the scale.
