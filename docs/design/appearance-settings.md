# Appearance settings: score fonts, size, colour mode

Status: planned 2026-10-07 on the branch `feature/appearance-settings`. Roadmap item 33.
Scope, per the user (2026-10-07): **the score's appearance, not the website's.** The interface keeps its current typography.
Mirrors the BookStack page (book *Playtab*, page id 62); the repo copy is authoritative.

---

## A. What exists today (measured)

| Fact | Evidence |
| --- | --- |
| The three design fonts **already ship** | `app/frontend/styles.css:3-12` imports `@fontsource/ibm-plex-sans` (400/500/600/700 + 400 italic), `@fontsource/ibm-plex-mono` (400/500) and `@fontsource/newsreader` (400/600 + 400 italic); `package.json:16-18` carries the packages. The production stylesheet contains **10 `@font-face` rules and 10 woff2 URLs** (measured in `public/vite/assets/application-*.css` after `npm run build`). |
| Newsreader has no 700 weight bundled | `styles.css:10-12` imports 400, 600 and 400-italic only. A serif score face therefore has no bold; bold dynamics need 700, or 600 must stand in. |
| The score's typography is **untouched** | No alphaTab font setting is set anywhere: the only `fontFamily`/`fontSizes` reference in `app/frontend` is `ui/icons.tsx:19` (an SVG glyph). `Player.tsx:414` uses `settings.notation.elements` for visibility only. The score renders with alphaTab's own defaults. |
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
| Typeface | alphaTab `settings.notation.fontFamily` and `settings.guitarTabScore.fontFamily` set from the stored choice: `'Newsreader', Georgia, serif` or `'IBM Plex Sans', system-ui, sans-serif`. Bravura stays first in the stack for notation glyphs. |
| Size | alphaTab `settings.notation.fontSizes` / `settings.guitarTabScore.fontSizes` scaled by the stored factor; the score container's `--score-scale` drives the paper width and the preview height. Interface sizes are untouched. |
| Colour mode | Score paper/ink/rules move from literals to tokens (`--score-paper`, `--score-ink`, `--score-rule`), then `:root[data-color-mode='dark']` overrides them; `matchMedia('(prefers-color-scheme: dark)')` drives `match system`. alphaTab's `settings.display.scoreProperties` carries the background so the canvas matches the paper. |
| No flash | A short inline script in `app/views/layouts/application.html.erb` reads the stored settings and sets `data-color-mode` before paint; the typeface/size are read by the player before it renders. |
| Persistence | Decision D1: on the account. |
| Print | `styles/print.css` forces the light palette and the chosen typeface/size, as in item 24's print work. |

---

## C. Tickets

| ID | Work | Acceptance |
| --- | --- | --- |
| AP-01 | Score typeface: map the stored choice onto alphaTab `notation.fontFamily` / `guitarTabScore.fontFamily`, keeping Bravura first | Serif and sans both visibly change notation text, TAB text, lyrics and titles in a browser check; the notation layout tests still pass with both |
| AP-02 | Score surface tokens: replace the score's paper/ink/rule literals with custom properties (from the 222 literals, the score-facing subset) | Light-mode rendering is pixel-unchanged; no hex literal remains in the score-facing rules |
| AP-03 | Colour mode: dark palette for the score, `data-color-mode`, `matchMedia` system matching, apply-before-paint, `settings.display.scoreProperties` background | Light, dark and system all render; contrast ≥4.5:1 on score text in both modes; print stays light |
| AP-04 | The appearance page: route, three controls, live preview on the real player, reset to defaults | Every control changes the rendered score immediately; keyboard-operable; axe clean |
| AP-05 | Size: `notation.fontSizes` / `guitarTabScore.fontSizes` scaled 70%…150%, with notation layout and print checks | 70% and 150% both render without clipping, overlap or unreadable TAB; print matches the screen |
| AP-06 | Account store: `preferences` JSON column, per-account `PATCH`, `localStorage` fallback before sign-in, read before first score render | Choice survives reload, sign-out/sign-in and a second browser; the endpoint rejects writes to another account; unit tests cover the store, the browser test covers the page end to end |

---

## D. Decisions

- **D1 — persistence: on the account** (2026-10-07). A `preferences` JSON column on the user, read at sign-in, written on change, with `localStorage` as the signed-out fallback. Consequences: a migration, a `PATCH` endpoint scoped to the signed-in account (matching item 9's per-account APIs), and a read that must not block first paint.
- **D2 — score typography in scope** (2026-10-07). Serif/sans and size apply to the alphaTab surface through `settings.notation` / `settings.guitarTabScore`, not CSS. Consequences: AP-01/AP-05 carry the notation layout tests and print parity, and the page's preview is the real player component.
- **D3 — scope of the colour mode** (open). (a) *Score only*: dark paper and ink for the score surface; the app chrome stays light. Small, contained, and consistent with "the score, not the website". (b) *Whole app*: needs the full 222-literal token sweep across 13 stylesheets plus the workbench's fixed pixel chrome. Recommendation: **(a) now**, and treat (b) as its own roadmap item if you want the app dark too.

---

## E. Risks

1. **alphaTab typography is not CSS.** Family and sizes go through `settings.notation` / `settings.guitarTabScore`; the score needs its own code path. Line spacing, system width and TAB number width all move with the font, so the notation layout tests in item 24's suite are the gate.
2. **Newsreader has no 700.** Bold score text falls back to 600 (or synthetic bold, which `font-synthesis: none` in `base.css:35` suppresses). Decide per element: 600 for bold, or bundle 700.
3. **Font readiness.** alphaTab measures text to lay out systems; if the webfont arrives after layout, the score re-measures and shifts. Mitigation: `document.fonts.ready` before the first render, and `font-display: swap` already set by @fontsource.
4. **Dark score legibility.** Ties, slurs, hammer-on/pull-off lines, TAB numbers and the selection highlight all need contrast in dark mode; the item 24 axe pass must run in both modes.
5. **Print parity.** Item 24's print stylesheet forces light output; the chosen typeface and size must survive into print, which the print tests must assert.
