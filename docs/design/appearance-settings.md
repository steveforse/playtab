# Appearance settings: score fonts, size, colour mode

Status: AP-01 (typeface), AP-04 (the page) and AP-05 (score text size) landed 2026-10-07 on `feature/appearance-settings`; AP-02, AP-03, AP-06 to build. Roadmap item 33.
Scope, per the user (2026-10-07): **typeface and size are the score's, not the website's** — the interface keeps its current typography. The colour mode covers the **whole app** (decision D3).
Mirrors the BookStack page (book *Playtab*, page id 62); the repo copy is authoritative.

---

## A. What exists today (measured)

| Fact | Evidence |
| --- | --- |
| The three design fonts **already ship** | `app/frontend/styles.css:3-12` imports `@fontsource/ibm-plex-sans` (400/500/600/700 + 400 italic), `@fontsource/ibm-plex-mono` (400/500) and `@fontsource/newsreader` (400/600 + 400 italic); `package.json:16-18` carries the packages. The production stylesheet contains **10 `@font-face` rules and 10 woff2 URLs** (measured in `public/vite/assets/application-*.css` after `npm run build`). |
| Newsreader has no 700 weight bundled | `styles.css:10-12` imports 400, 600 and 400-italic only. A serif score face therefore has no bold; bold dynamics need 700, or 600 must stand in. |
| The score's typography is **untouched**, and it is not the app's fonts | alphaTab draws score text from `settings.display.resources`, and nothing in `app/frontend` sets it: `fingeringFont`/`inlineFingeringFont`/`effectFont` default to *italic 12px Georgia, serif*, `tablatureFont` to *14px Arial*, `numberedNotationFont` to *16px Arial*, `graceFont` to *12px Arial*. The only `fontFamily` in `app/frontend` is `ui/icons.tsx:19` (an SVG glyph). |
| Bravura is the notation glyph font | `app/frontend/public/font/` holds Bravura only; alphaTab loads it from its font directory. Glyphs (stems, flags, TAB numbers) are Bravura, not a text face. |
| No colour mode of any kind | Zero matches for `prefers-color-scheme`, `color-scheme`, `data-theme`, `data-color-mode` in `app/frontend` and `app/views`. |
| Colour literals, not tokens | **222 hex colour literals** across `app/frontend/styles/*.css` + `styles.css`. The score surface is `background: white` in `styles/score.css:63,68,78` and `transparent` at `:54`. |
| Player preferences are not persisted | `App.tsx:259` keeps them in `useState(defaultPlayerPreferences)`; the only stored preference in the app is `playtab:properties-hidden` (`App.tsx:202,205`). |
| Attribution is stale | `THIRD_PARTY.md:16` claims DM Sans / Libre Baskerville "served through Google Fonts". That row is the only reference to them anywhere. |

**Correction (2026-10-07).** The first version of this document claimed the three font stacks never load, because the check grepped `app/frontend/styles/*.css` and the layout, and missed the aggregator `app/frontend/styles.css` at the frontend root. It was published to BookStack and to `main` in `de38c6c`. The fonts do load. The rest of the table was re-checked and stands.

---

## B. Design

### Principles

1. **The score is the thing being styled.** Typeface, size and colour mode change the rendered score (notation, TAB, lyrics, titles) and its paper. The library, transport and editor chrome keep today's look.
2. **Ship no new fonts.** Newsreader (serif) and IBM Plex Sans (sans) are already bundled; the work is plumbing, not licensing.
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
| Typeface | `settings.display.resources` Font objects — `fingeringFont`, `inlineFingeringFont`, `effectFont`, `numberedNotationFont`, `numberedNotationGraceFont`, `tablatureFont`, `graceFont` — each exposing `families`/`size` setters. The stored choice sets all seven to `Bravura, Newsreader, Georgia, serif` or `Bravura, IBM Plex Sans, system-ui, sans-serif`; Bravura stays first so notation glyphs resolve. `settings.notation.fontFamily` and `settings.guitarTabScore` **do not exist** in this alphaTab build. |
| Size | The same Font objects' `size`, each scaled from the size alphaTab chose for it (TAB 14 → 21 at 150%, effect 12 → 18), so the relative sizes survive. **`engravingSettings.musicFontSize` (36) and `display.scale` (1.1) are deliberately untouched**: they size the staves and glyphs, which is the score's zoom, not its text size. Interface sizes are untouched. |
| Colour mode | Score paper/ink/rules move from literals to tokens (`--score-paper`, `--score-ink`, `--score-rule`), then `:root[data-color-mode='dark']` overrides them; `matchMedia('(prefers-color-scheme: dark)')` drives `match system`. In alphaTab the matching surface is `resources.staffLineColor` (#A5A5A5), `barSeparatorColor` (#222211), `barNumberColor` (#C80000), `mainGlyphColor` (#000000), `secondaryGlyphColor` (rgba(0,0,0,.39)) and `scoreInfoColor` (#000000). |
| No flash | A short inline script in `app/views/layouts/application.html.erb` reads the stored settings and sets `data-color-mode` before paint; the typeface/size are read by the player before it renders. |
| Persistence | Decision D1: on the account. |
| Print | `styles/print.css` forces the light palette and the chosen typeface/size, as in item 24's print work. |

---

## C. Tickets

| ID | Work | Acceptance |
| --- | --- | --- |
| AP-01 ✅ | Score typeface: the stored choice applied to the seven `settings.display.resources` fonts, Bravura first (`app/frontend/appearance.ts`, applied in `Player.tsx` before render, re-created on change) | Done 2026-10-07: serif and sans both set every score text font; unit tests cover the mapping, the apply step, storage and the Player wiring (56 tests in the two files, 417 in the suite) |
| AP-02 | Token sweep: every literal colour in the 13 stylesheets becomes a custom property (222 literals), including the score's paper/ink/rule | Light-mode rendering is unchanged; no hex literal remains outside the palette block |
| AP-03 | Colour mode: `data-color-mode` with a dark palette for the whole app, `matchMedia('(prefers-color-scheme: dark)')` for system matching, apply-before-paint, and the alphaTab `resources` colours (`staffLineColor`, `barSeparatorColor`, `barNumberColor`, `mainGlyphColor`, `secondaryGlyphColor`, `scoreInfoColor`) so the score matches | Light, dark and system all render; contrast ≥4.5:1 in both modes; print stays light |
| AP-04 ✅ | The appearance page: `AppearancePanel` opened from the topbar, the typeface control, the real player as a live preview, reset to defaults | Done 2026-10-07: the page opens from the practice topbar, the choice applies to the score immediately, and the preview is the real `Player` (mounted only while the page is open, so a closed page costs no renderer). Size and colour-mode controls join it in AP-05 and AP-03. 4 panel tests; 421 tests in the suite |
| AP-05 ✅ | Size: the `resources` Font objects' `size` scaled 70%…150% from each font's own default, with the slider on the page | Done 2026-10-07: the slider (70–150%, 5% steps) scales TAB numbers, lyrics, fingering, dynamics and the numbered-notation fonts proportionally; clamped in code and on read; staves keep the score's zoom. 7 new unit tests plus the Player wiring test |
| AP-06 | Account store: `preferences` JSON column, per-account `PATCH`, `localStorage` fallback before sign-in, read before first score render. The local key `playtab:appearance` holds JSON `{"scoreTypeface","scoreScale"}`; the reader also accepts the bare typeface string AP-01 wrote | Choice survives reload, sign-out/sign-in and a second browser; the endpoint rejects writes to another account; unit tests cover the store, the browser test covers the page end to end |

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
