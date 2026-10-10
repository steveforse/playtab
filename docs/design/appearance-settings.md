# Appearance settings: score fonts, size, colour mode

Status: **complete** — AP-01 (faces), AP-01b (seven faces, Bravura out of the text stacks), AP-02 (the colour-token sweep), AP-03 (colour mode), AP-04 (the page), AP-05 (score text size) and AP-06 (the account store) landed 2026-10-07 on `feature/appearance-settings`. Roadmap item 33.
Scope, per the user (2026-10-07): **typeface and size are the score's, not the website's** — the interface keeps its current typography. The colour mode covers the **whole app** (decision D3).
Mirrors the BookStack page (book *Playtab*, page id 62); the repo copy is authoritative.

---

## A. What exists today (measured)

| Fact | Evidence |
| --- | --- |
| The design fonts ship through `@fontsource` | `app/frontend/styles.css` imports `@fontsource/ibm-plex-sans` (400/500/600/700 + 400 italic), `@fontsource/ibm-plex-mono` (400/500), `@fontsource/newsreader` (400/600 + 400 italic) and, for the score faces, `@fontsource/source-sans-3`, `@fontsource/source-serif-4`, `@fontsource/atkinson-hyperlegible`, `@fontsource/gentium-plus` (400/700 + 400 italic each). The production stylesheet contains **22 `@font-face` rules and 22 woff2 URLs** (measured in `public/vite/assets/application-*.css` after `npm run build`). Edwin is the one self-hosted face: three OTFs in `app/frontend/public/font/`, referenced by `styles/fonts-local.css` at `/notation/font/`, the directory the Vite copy plugin already ships. |
| Newsreader has no 700 weight bundled | `styles.css:10-12` imports 400, 600 and 400-italic only. A serif score face therefore has no bold; bold dynamics need 700, or 600 must stand in. |
| The score's typography is **untouched**, and it is not the app's fonts | alphaTab draws score text from `settings.display.resources`, and nothing in `app/frontend` sets it: `fingeringFont`/`inlineFingeringFont`/`effectFont` default to *italic 12px Georgia, serif*, `tablatureFont` to *14px Arial*, `numberedNotationFont` to *16px Arial*, `graceFont` to *12px Arial*. The only `fontFamily` in `app/frontend` is `ui/icons.tsx:19` (an SVG glyph). |
| Bravura is the notation glyph font, and **must not be in a text stack** | `app/frontend/public/font/` holds Bravura only; alphaTab loads it from its font directory. Its ASCII letterforms are serif engraving forms (`Bravura-FONTLOG.txt:46` speaks of "letterforms with serifs"), so naming it first in the score text stacks made the "sans" option render serifs — the user's report, reproduced. |
| No colour mode of any kind | Zero matches for `prefers-color-scheme`, `color-scheme`, `data-theme`, `data-color-mode` in `app/frontend` and `app/views`. |
| Colour literals, not tokens | **222 hex colour literals** (145 distinct values) across `app/frontend/styles/*.css` + `styles.css`, plus 45 `white` keywords. The score surface was `background: white` in `styles/score.css:63,68,78` and `transparent` at `:54`. Swept 2026-10-07 (AP-02): every literal is now a custom property, 120 new tokens in `base.css` grouped `--surface-*`, `--ink-*`, `--rule-*`, `--accent-*`, `--shadow-*`, reusing the ~28 tokens `base.css` already had. |
| Player preferences are not persisted | `App.tsx:259` keeps them in `useState(defaultPlayerPreferences)`; the only stored preference in the app is `playtab:properties-hidden` (`App.tsx:202,205`). |
| Attribution was stale | `THIRD_PARTY.md:16` claimed DM Sans / Libre Baskerville "served through Google Fonts"; nothing referenced them. Fixed 2026-10-07: the row now lists the seven bundled families with their OFL licence locations. |

**Corrections (2026-10-07).** The first version claimed the three font stacks never load — the check grepped `app/frontend/styles/*.css` and the layout and missed the aggregator `app/frontend/styles.css`. The fonts do load. The second version put Bravura first in the score text stacks "so notation glyphs resolve"; that was wrong and it is what made the sans option show serifs. Notation glyphs come from `core.fontDirectory` and the SMuFL family, not from the text stacks. A third finding, from the live page: **Chromium fires no `open` event on `showModal()`**, so the panel's preview (mounted on that event) never appeared in the browser even though the jsdom test passed — the jsdom test dispatched the event by hand. The panel now sets its open state where it opens the dialog, and the test opens the panel through its handle.

---

## B. Design

### Principles

1. **The score is the thing being styled.** Typeface, size and colour mode change the rendered score (notation, TAB, lyrics, titles) and its paper. The library, transport and editor chrome keep today's look.
2. **Faces are OFL and self-hosted.** Seven faces ship in the repo: six through `@fontsource` (OFL, woff2 subsets) and Edwin as OTFs. No Google Fonts requests, no new licence class — every face is SIL OFL 1.1.
3. **Tokens for the score surface.** The score's paper, ink and rules become custom properties so a colour mode is a flip, not a rewrite.
4. **No flash.** The stored choice is applied before the score paints.
5. **Print parity.** What you choose on screen is what prints.

### The page

```
┌ Title bar 48 ─────────────────────────────────────────────────────────────┐
│ ← Library   Appearance                                                      │
├───────────────────────────────────────────────────────────────────────────┤
│  SCORE TYPEFACE   ○ Sans (IBM Plex Sans)   ● Serif (Newsreader)            │
│  SCORE TEXT SIZE  [ A-  ─────●─────  A+ ]   100%   (70% … 150%)           │
│  COLOUR MODE      ○ Light   ○ Dark   ● Match system   (system: Dark)      │
│  PREVIEW ─ the real player component on a short fragment, re-rendered     │
│            on every change: title, notation, TAB numbers, lyrics          │
│  [ Reset to defaults ]                                                    │
└───────────────────────────────────────────────────────────────────────────┘
```

- Changes apply on selection; no Save button. The preview is the real player, so a serif score is a serif score.
- Keyboard-operable, labelled, axe-clean at every step, matching the item 24 accessibility pass.

### Mechanism

| Concern | Decision |
| --- | --- |
| Typeface | `settings.display.resources` Font objects — `fingeringFont`, `inlineFingeringFont`, `effectFont`, `numberedNotationFont`, `numberedNotationGraceFont`, `tablatureFont`, `graceFont` — each exposing `families`/`size` setters. Those seven are **the complete set of score text fonts in this build**; there is no title/lyrics/chord font to set. Seven faces: three sans (IBM Plex Sans, Source Sans 3, Atkinson Hyperlegible) and four serif (Newsreader, Source Serif 4, Gentium Plus, Edwin), each quoted in its own stack with `system-ui`/`Georgia` fallbacks. **No Bravura in the text stacks** — its letterforms are serif. `settings.notation.fontFamily` and `settings.guitarTabScore` **do not exist** in this alphaTab build. |
| Size | The same Font objects' `size`, each scaled from the size alphaTab chose for it (TAB 14 → 21 at 150%, effect 12 → 18), so the relative sizes survive. **`engravingSettings.musicFontSize` (36) and `display.scale` (1.1) are deliberately untouched**: they size the staves and glyphs, which is the score's zoom, not its text size. Interface sizes are untouched. |
| Colour mode | `applyColorMode(mode)` in `app/frontend/appearance.ts` is the **only writer** of `document.documentElement.dataset.colorMode` and returns the resolved mode, so the interface and the score can never disagree. `light`, `dark` and `system`; `system` resolves through `matchMedia('(prefers-color-scheme: dark)')`, which `App.tsx` also listens to — a theme flip while in `system` re-applies the palette and bumps the `colorModeRevision` prop so the score's ink is re-rendered. The dark palette is **derived from the light tokens** (hue kept, lightness remapped by role: surfaces 0.06–0.16, tints 0.10–0.20, accent backgrounds 0.14–0.24, ink 0.62–0.86, rules 0.22–0.30, shadows near-black keeping alpha) and wrapped in `@media screen`, which is what keeps print on paper. Five tokens split out where one light value served two roles: `--accent-ink`, `--ink-on-accent`, `--green-ink` (text on accent), `--danger-surface`, `--pressed-surface` (accent-filled backgrounds). In alphaTab `applyScoreColours` writes the six `resources` colours — `staffLineColor`, `barSeparatorColor`, `barNumberColor`, `mainGlyphColor`, `secondaryGlyphColor`, `scoreInfoColor` — through `colour.raw` (an ARGB int) then `colour.updateRgba()`: `r`/`g`/`b`/`a` are **getter-only** views of `raw`, so assigning them throws (`Cannot set property r of #<_Color> which has only a getter`) and blanks the React tree. |
| No flash | Rails pins the mode: the layout renders `<html data-color-mode="…">` from the account's stored `colorMode` when it is `light` or `dark`, so a dark page never paints light and the page works with scripting off. The inline script in `app/views/layouts/application.html.erb` runs only when the server left the attribute unpinned — `system` and the signed-out pages — and resolves it from `localStorage` plus `matchMedia`. The typeface/size are read by the player before it renders. |
| Persistence | Decision D1, built in AP-06: `users.preferences` (jsonb, `null: false, default: {}`) plus `GET`/`PATCH /api/account`. The endpoint takes **no id** — it writes `current_user`, so a request cannot name another account — and `User` validates the stored shape (known keys, a face Playtab offers, a colour mode it offers, a scale within 70%…150%), so a bad write is refused with 422 and nothing is stored. The page carries the account's settings in `#playtab-root`'s `data-preferences`, which `readAppearance` prefers over `localStorage`; `localStorage` is the copy used before sign-in and on browsers where the account has stored nothing. `writeAppearance` writes `localStorage` immediately and `PATCH`es the account once the movement settles (400 ms), so a slider drag is one request. |
| Print | `styles/print.css` forces the light palette and the chosen typeface/size, as in item 24's print work. |

---

## C. Tickets

| ID | Work | Acceptance |
| --- | --- | --- |
| AP-01 ✅ | Score typeface: the stored choice applied to the seven `settings.display.resources` fonts (`app/frontend/appearance.ts`, applied in `Player.tsx` before render, re-created on change) | Done 2026-10-07: serif and sans both set every score text font; unit tests cover the mapping, the apply step, storage and the Player wiring (56 tests in the two files, 417 in the suite) |
| AP-01b ✅ | More faces, and Bravura out of the text stacks | Done 2026-10-07: the user's report "our sans serif option appears to have serifs" traced to Bravura's serif engraving letterforms in the stacks; removed. Faces grew from 2 to 7 (3 sans, 4 serif incl. self-hosted Edwin, the MuseScore text face). Live-page check: the preview's score text computes to `Edwin, Georgia, serif` (39 text elements, 505.19 units of text) and to IBM Plex Sans (573.8 units) after switching — the face reaches the score |
| AP-02 ✅ | Token sweep: every literal colour in the 13 stylesheets becomes a custom property (222 literals), including the score's paper/ink/rule | Done 2026-10-07: 214 literal uses replaced by `var()` across 13 stylesheets; 120 new tokens in `base.css` (`--surface-*`, `--ink-*`, `--rule-*`, `--accent-*`, `--shadow-*`), each holding its original value, reusing existing tokens where a value already had one (`white` → `--wb-surface`). Built CSS: 572 `var(--` references, 148 hex — all of them token definitions, none in a declaration. Light-mode rendering proven unchanged: computed `color`/`background`/`border`/`outline`/`box-shadow`/`fill`/`stroke` for 31 selector groups on the library, the editor and the sign-in page are byte-identical before and after |
| AP-03 ✅ | Colour mode: `data-color-mode` with a dark palette for the whole app, `matchMedia('(prefers-color-scheme: dark)')` for system matching, apply-before-paint, and the alphaTab `resources` colours (`staffLineColor`, `barSeparatorColor`, `barNumberColor`, `mainGlyphColor`, `secondaryGlyphColor`, `scoreInfoColor`) so the score matches | Done 2026-10-07: 155 dark tokens derived from the light ones (hue kept, lightness remapped by role) inside `@media screen`, so print stays on paper; five role-split tokens (`--accent-ink`, `--ink-on-accent`, `--green-ink`, `--danger-surface`, `--pressed-surface`) where one light value served both text and background. Score ink: `mainGlyphColor #e8efec`, `secondaryGlyphColor rgba(232,239,236,.62)`, `scoreInfoColor #e8efec`, `staffLineColor #5f6f6a`, `barSeparatorColor #d8e7e2`, `barNumberColor #ff9c86`, written through `raw` + `updateRgba()`. Live page in dark: `data-color-mode="dark"`, `color-scheme: dark`, page background `rgb(34,40,38)`, score text fills `rgb(232,239,236)` / `rgb(255,156,134)` / `rgb(216,231,226)`, glyph paths `rgb(232,239,236)`. Light mode: 0 diffs against the AP-02 computed-style baseline (14 selector groups). Contrast: static audit of the 73 rules that pair a token background with a token colour — 0 below 4.5:1 in dark, light unchanged; axe in the browser reports 0 `color-contrast` violations on the library and in the editor in dark. `tests/browser/appearance-colour.spec.ts` (4 tests): apply-before-paint + axe, the control repaints interface and score ink, editor axe in dark, print stays light. 76 unit tests across the three appearance files; 437 in the suite |
| AP-04 ✅ | The appearance page: `AppearancePanel` opened from the topbar, the typeface control, the real player as a live preview, reset to defaults | Done 2026-10-07: the page opens from the practice topbar, the choice applies to the score immediately, and the preview is the real `Player` (mounted only while the page is open, so a closed page costs no renderer). Size and colour-mode controls join it in AP-05 and AP-03. 4 panel tests; 421 tests in the suite. Fixed 2026-10-07 in the browser: the preview never mounted in Chromium because `showModal()` fires no `open` event; the open state is now set where the dialog is opened |
| AP-05 ✅ | Size: the `resources` Font objects' `size` scaled 70%…150% from each font's own default, with the slider on the page | Done 2026-10-07: the slider (70–150%, 5% steps) scales TAB numbers, lyrics, fingering, dynamics and the numbered-notation fonts proportionally; clamped in code and on read; staves keep the score's zoom. 7 new unit tests plus the Player wiring test |
| AP-06 ✅ | Account store: `preferences` JSON column, per-account `PATCH`, `localStorage` fallback before sign-in, read before first score render. The local key `playtab:appearance` holds JSON `{"scoreFace","scoreScale","colorMode"}`; the reader also accepts the bare typeface string AP-01 wrote | Done 2026-10-07: `users.preferences` jsonb (`null: false, default: {}`), `GET`/`PATCH /api/account` writing `current_user` with no id in the route, `User` validating the stored shape, `#playtab-root`'s `data-preferences` read by `readAppearance` ahead of `localStorage`, and a 400 ms-debounced write so a slider drag is one request. Browser, end to end: the choice survives a reload (attribute `dark`, Edwin checked, slider 120); it survives **sign-out and sign-in** (on its own account, so the suite's shared session survives too); it follows the account into a **second browser context** whose `localStorage` is empty — the settings can only have come from the account; the score renders with the stored face, size and ink. Rails: 5 integration tests (anonymous → 401; the account reports its settings; a write lands on its own account and leaves the other user's row untouched; an unknown, oversized or unoffered value is refused with 422 and nothing stored). Frontend: 4 tests. **Two findings from running the whole suite:** (1) the specs share one account, so the appearance specs now write the state they need through the account and restore it — left in dark mode, the technique specs read glyph geometry from a score drawn with the dark ink and failed; (2) two of AP-03's split tokens carried the wrong light value (`--ink-on-accent` #0f0f0f where `--wb-surface` is #ffffff; `--pressed-surface` #d8dfdd where `--ink-30` is #336657), which put the edit-mode save button at 2.57:1 and failed axe's editor audit. Fixed: the token audit now reports 0 pairs below 4.5:1 in **both** modes, the light computed styles match the AP-02 baseline on all 14 selector groups, and `editor-a11y` is green. The local suite's other 9 failures (editor-audition ×3, editor-export, editor-resilience, editor-responsive, player ×2, techniques ×1) reproduce identically on `af1bfaf` (AP-02) with only the dev host-authorization change applied — they are this stack's pre-existing state, not item 33 |

---

## D. Decisions

- **D1 — persistence: on the account** (2026-10-07). A `preferences` JSON column on the user, read at sign-in, written on change, with `localStorage` as the signed-out fallback. Consequences: a migration, a `PATCH` endpoint scoped to the signed-in account (matching item 9's per-account APIs), and a read that must not block first paint.
- **D2 — score typography in scope** (2026-10-07). Serif/sans and size apply to the alphaTab surface through `settings.display.resources`, not CSS. Consequences: AP-01/AP-05 carry the notation layout tests and print parity, and the page's preview is the real player component.
- **D3 — scope of the colour mode: the whole app** (2026-10-07, the user's call). Not just the score surface: the full 222-literal token sweep across the 13 stylesheets plus the workbench's fixed-pixel chrome, so the library, transport and editor go dark with the score. AP-02 is therefore the whole-app sweep, and it is the largest ticket in the plan.

---

## E. Risks

1. **alphaTab typography is not CSS.** Family and size go through the `settings.display.resources` Font objects; the score needs its own code path. Line spacing, system width and TAB number width all move with the font, so the notation layout tests in item 24's suite are the gate.
2. **Newsreader has no 700.** Bold score text falls back to 600 (or synthetic bold, which `font-synthesis: none` in `base.css:35` suppresses). Decide per element: 600 for bold, or bundle 700.
3. **Font readiness.** alphaTab measures text to lay out systems; if the webfont arrives after layout, the score re-measures and shifts. Mitigation: `document.fonts.ready` before the first render, and `font-display: swap` already set by @fontsource.
4. **Dark score legibility.** Ties, slurs, hammer-on/pull-off lines, TAB numbers and the selection highlight all need contrast in dark mode; the item 24 axe pass must run in both modes.
5. **Print parity.** Item 24's print stylesheet forces light output; the chosen typeface and size must survive into print, which the print tests must assert.

---

## F. The alphaTab surface (measured in the pinned build)

`new Settings()` exposes `core, display, notation, importer, player, exporter`. `notation` has `notationMode, fingeringMode, elements, rhythmMode, rhythmHeight, transpositionPitches, displayTranspositionPitches, smallGraceTabNotes, extendBendArrowsOnTiedNotes, extendLineEffectsToBeatEnd, slurHeight` — **no font keys**, and there is no `guitarTabScore`. Fonts and score colours live in `display.resources` (16 keys):

| Key | Default |
| --- | --- |
| `fingeringFont`, `inlineFingeringFont`, `effectFont` | italic 12px Georgia, serif |
| `numberedNotationFont` / `numberedNotationGraceFont` / `graceFont` | 16px / 14px / 12px Arial, sans-serif |
| `tablatureFont` | 14px Arial, sans-serif |
| `elementFonts` | empty map (per-element overrides) |
| `engravingSettings` | `musicFontSize: 36`, `oneStaffSpace: 9`, `tabLineSpacing: 13` |
| `staffLineColor` / `barSeparatorColor` / `barNumberColor` | #A5A5A5 / #222211 / #C80000 |
| `mainGlyphColor` / `secondaryGlyphColor` / `scoreInfoColor` | #000000 / rgba(0,0,0,.39) / #000000 |

`Font` and `Color` are not exported from `@coderline/alphatab` (only `model.Color` is), so the code mutates the instances alphaTab already built — `resources.tablatureFont.families = [...]` — rather than constructing new ones.

---

## G. What the other notation apps set (field research, 2026-10-07)

| App | Music (glyph) font | Score text font |
| --- | --- | --- |
| MuseScore 3.6 → Studio | **Leland** (SMuFL, OFL) | **Edwin** — "a version of New Century Schoolbook" (OFL) |
| Sibelius | its own Sibelius font (Opus-derived) | **Times New Roman** for the standard text styles |
| TablEdit | **TEF265.ttf** (staff/notation), **Tef265_2.ttf** (musical symbols) | **Helvetica-Bold** for the tab numbers, plain Helvetica for technique letters and labels — measured on the user's banjo exports (460 of 460 digit runs in Helvetica-Bold; Windows files use Arial-BoldMT). `tef265` appears only as the time-signature glyphs, 2 per page. See `tef-symbol-font.md` §H |
| Guitar Pro 6/7/8 | **Leland** [INFERENCE] | per-stylesheet in `Texts & Styles`; Times-like default [INFERENCE] |

Every one of them sets score text in a Times/Schoolbook-style serif, which is why the serif group carries four faces and why Edwin — MuseScore's own text face — is in the list. Leland and Edwin are not on `@fontsource` (`npm view @fontsource/edwin` and `…/leland` → MISSING); Edwin ships as three OTFs (~120 KB each, fetched only when chosen), Leland is not needed because alphaTab brings its own SMuFL glyphs.

---

## H. Default face: Edwin (2026-10-08)

The goal the user set is a preview that looks like TablEdit's default output. Measured against the tab digits TablEdit actually prints (the Helvetica-Bold subset embedded in a corpus PDF), the bundled faces rank:

| Face | advance/em | ink width/em | ink height/em | distance from TablEdit |
| --- | --- | --- | --- | --- |
| **Helvetica-Bold (TablEdit)** | 0.556 | 0.460 | 0.717 | — |
| **Edwin** | 0.556 | 0.462 | 0.714 | **0.005** |
| Newsreader | 0.566 | 0.461 | 0.697 | 0.031 |
| Atkinson Hyperlegible | 0.569 | 0.466 | 0.681 | 0.055 |
| IBM Plex Sans | 0.600 | 0.475 | 0.710 | 0.066 |
| Source Serif 4 | 0.529 | 0.442 | 0.665 | 0.097 |
| Source Sans 3 | 0.497 | 0.412 | 0.652 | 0.171 |
| Gentium Plus | 0.469 | 0.375 | 0.614 | 0.275 |

Edwin — already self-hosted under OFL — is within 0.005 em, so `defaultAppearance.scoreFace` moves from `plex-sans` to **`edwin`**. Verified in Chromium on an imported banjo tab: 32 of 36 digit elements compute `font-family: Edwin, Georgia, serif`; the 4 in `Arial, sans-serif` are the bar numbers, which alphaTab draws with its own font and which match TablEdit's Helvetica bar numbers in kind. Accounts that already stored a face keep it; only the default changes.


## I. Density: matching TablEdit's spacing (2026-10-08)

Measured on the corpus PDFs (TablEdit's own print output, US Letter 612 x 792 pt) and on the rendered app in Chromium:

| Measure | TablEdit | Playtab before | Playtab now |
| --- | --- | --- | --- |
| tab digit font | 9.35 pt = 12.5 px | 15.4 px (+23%) | **13 px (+4%)** |
| tab staff line spacing | 8.6-10.0 pt, median 9.35 = 12.5 px | 14.3 px (+14%) | **13 px (+4%)** |
| digit height / staff spacing | 1.00 | 1.08 | 1.00 |
| tab staves on page 1 | 5-6 | continuous scroll, one system in view | unchanged |

Two knobs, both measured:

- `display.scale` 1.1 -> **1.0** (`Player.tsx`): the staff moves from 14.3 px to 13 px.
- `tablatureFont.size` alphaTab's 14 -> **12.5** (`appearance.ts`, `tablatureFontSize`), which renders at 13 px after the scale rounding.

Verified in Chromium on an imported banjo tab: the tab staff lines sit 13 px apart and 125 digit elements compute `font-size: 13px` in Edwin.

TablEdit fits 5-6 tab staves on a page; Playtab's default view is a continuous scroll showing one system. The page layout mode (`scoreView` = page, `barsPerRow`) is the setting that closes that gap, and it is a user-facing choice, not a metric.

Technique letters, measured the same way: TablEdit prints `H`, `T`, `Sl`, `Po` in plain Helvetica at 7.92-8.64 pt, i.e. **0.85 of its 9.35 pt tab digits** (the `X` ghost-note marker is Helvetica-Bold at the digit size). alphaTab's `effectFont` default is 12 against its 14, a ratio of 0.86, so only the base needed moving: `effectFontSize = 10.5` alongside `tablatureFontSize`, rendering at 11 px against the 13 px digits - the same 0.85 ratio. Verified in Chromium: 41 label elements at `font-size: 11px` in Edwin, 125 digit elements at 13 px.

## J. Default face: Arimo (2026-10-09)

Section H chose Edwin on a measured digit match. Re-measured with one method in Chromium (canvas `measureText` on the bold digits 0–9, em units), Edwin is not as close as H claimed, and Arimo is closer on all three values:

| Face | advance/em | ink width/em | ink height/em |
| --- | --- | --- | --- |
| Helvetica-Bold (TablEdit, from section H's corpus measurement) | 0.556 | 0.460 | 0.717 |
| **Arimo Bold** | **0.556** | 0.504 | **0.714** |
| Edwin Bold | 0.574 | 0.518 | 0.732 |

Arimo (`@fontsource/arimo`, SIL OFL 1.1) is designed on Arial's metrics, and Arial is metric-compatible with Helvetica, so its advance widths match. The ink width differs by 0.044 em. The two measurements may not use the same glyph set, so the width gap is not yet confirmed. Section H's table was measured on a different sample, so these figures are not directly comparable to it.

Arimo is now the default score face, and Edwin stays as the serif option. Arimo's weights are imported in `styles.css`.

## K. Tinos (2026-10-09)

Tinos (`@fontsource/tinos`, SIL OFL 1.1) is metric-compatible with Times New Roman, which Sibelius sets its standard text styles in (section G). It is added as a serif option, labelled "most similar to Sibelius text font". The metric match comes from its design; it has not been measured in this repo.

## L. Music font: deferred (2026-10-09)

Notation glyphs stay on alphaTab's default music font, Bravura, for now. The Appearance page changes score text only. Changing the music font is tracked as roadmap item 35. Before offering alternatives, check SMuFL coverage against alphaTab.

## M. C059 and Academico (2026-10-09)

- **C059** (URW base-35, AGPL-3.0 with a document exception) is LilyPond's default serif, labelled "LilyPond’s default serif". Its licence needs review before release (see `THIRD_PARTY.md`).
- **Academico** (Steinberg, SIL OFL 1.1, Reserved Font Name "Academico") is Dorico's default text font, labelled "Dorico’s default text font". The copy is from fontesk.com, since Steinberg has no official download.

Measured against Edwin in Chromium (section J's method, Regular weights): Academico's digits match Edwin's advance widths exactly and its ink to within 0.006 em; C059's digits differ from Edwin's by about 0.017 em. Both are included so the difference can be judged by eye.

C059 has since been removed from the score faces, its font files, licence notice and stylesheet rules at the user's request.

## N. Face list: Lato, EB Garamond, Libre Caslon Text added; Source Sans 3 and Source Serif 4 removed (2026-10-10)

Added from `@fontsource` (SIL OFL 1.1): Lato (sans), EB Garamond and Libre Caslon Text (serif). They carry no app-match note, since no measurement or source ties them to a notation app. Source Sans 3 and Source Serif 4 were removed at the user's request; they were not chosen for a measured or app-specific reason.

## O. Open Sans and Fira Sans added (2026-10-10)

Both are `@fontsource` packages under SIL OFL 1.1, with no app-match note. Open Sans is a neutral humanist sans; Fira Sans is a more distinctive humanist sans.

## P. Creative faces and an OCR-style face (2026-10-10)

Added from `@fontsource` (SIL OFL 1.1), without app-match notes: Alegreya and Lora (serif), Josefin Sans and Space Grotesk (sans). Share Tech Mono (sans group, monospace) is the OCR-style option. It is a technical monospace, not a true OCR-A or OCR-B, which are not on npm under OFL. Space Grotesk has regular and bold weights only; it has no italic.

## Q. Typeface and text size belong to each score (2026-10-10)

The colour mode stays an app setting, in the browser and on the account. The score typeface and text size are a score's own display settings. They are set in Score settings (Display) and saved with the score as `display: { scoreFace, scoreScale }`, which is validated by `ScoreDocument.validate_display!`. A score without `display` opens with the defaults (Arimo, 100
## Q. Typeface and text size belong to each score (2026-10-10)

The colour mode stays an app setting, in the browser and on the account. The score typeface and text size are a score's own display settings. They are set in Score settings (Display) and saved with the score as `display: { scoreFace, scoreScale }`, which `ScoreDocument.validate_display!` checks. A score without `display` opens with the defaults (Arimo, 100%), and a score at the defaults is saved without the key.

The Appearance button moved to the title bar. The user's preferences no longer hold the typeface or size; migration 20261010000100 removes them from existing accounts. The same change also repaired the APPEARANCE_FACES list, which had lost the space between Open Sans and Gentium.

Limit: the Score settings Apply is one undo entry for the score's source; the typeface and size are not part of undo.
