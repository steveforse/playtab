# Contextual editor implementation handoff — 14 October 2026

Final verification completed 15 October. The contextual editor is implemented in the shared, uncommitted `/home/sforse/git/playtab` worktree. Typechecking, the full unit coverage gate, and the complete browser suite pass. Nothing has been committed.

## What works

- Edit mode has a left toolbox that switches between notation and tablature commands. Tool search, command disabled states, music glyph buttons, and keyboard navigation use the existing command table. Glyph buttons have fixed 44 px boxes with centered symbols, addressing the mockup's clipped note icons.
- The score header has part tabs, a Notation/Tablature editing-surface switch, and **Show both**. The chosen surface is remembered per part. Selecting the other staff while both are visible switches the active toolbox. An instrument without a tab staff cannot enter tab mode, and its part tab says why (`Voice cannot be edited`).
- Parts moved from the left column to tabs above the score and an expandable **Parts & mixer** dock above the transport. The drawer reuses the existing `PartsPanel` controls for visibility, mute, solo, volume, settings, reordering, adding, and removal.
- The top ribbon keeps document/structural actions. The right panel keeps selection properties. On narrow screens, Tools and Properties open as mutually exclusive sheets; the score scrolls horizontally and the mixer sits above the taller mobile transport.
- The superseded Properties-panel notation palette (`NotationTools.tsx`, its `.notation-palette-*` CSS) is gone: the contextual toolbox is the single notation palette. `.notation-glyph` stays, since the toolbox draws with it.

Main implementation files: `app/frontend/App.tsx`, `app/frontend/Player.tsx`, `app/frontend/editor/ContextualToolbox.tsx`, `app/frontend/editor/PartsWorkspace.tsx`, `app/frontend/editor/EditorToolbar.tsx`, and the three new `contextual-*` / `parts-workspace.css` stylesheets. Focused browser coverage is in `tests/browser/editor-contextual-layout.spec.ts`.

## Verification at this checkpoint

- TypeScript typecheck passes: `/tmp/playtab-tests/node_modules/.bin/tsc --noEmit --project /tmp/playtab-root/tsconfig.json` → exit 0.
- Focused unit tests pass **108/108** (`player.test.tsx`, `parts-panel.test.ts`, `editor-toolbar.test.tsx`).
- The eight `app.part*.test.tsx` files pass **206/206** (was 141/206). Per file: part1 1, part2 40, part3 24, part4 38, part5 24, part6 28, part7 22, part8 29.
- `tests/unit/player-boundaries.test.tsx` passes **14/14** after splitting one stale test (see *Product fixes*).
- Full unit suite with the 100% coverage gate: see *Full suites* below.
- Browser specs: see *Full suites* below. `editor-contextual-layout.spec.ts` and `editor-toolbar.spec.ts` pass **5/5**.

## Test migration (what the failures actually were)

The 65 App-unit failures were stale selectors and stale capability fixtures, not behaviour regressions. Shared helpers in `tests/unit/support/ribbon-command.ts`:

- `withRibbonCommand(name, use)` — searches the compact ribbon (buttons, then its menus), then the toolbox on the current surface (opening folded `<details>` groups), then switches the editing surface and searches again, then restores the original surface. A command with no home throws, so a test fails loudly instead of quietly clicking a different control.
- `fretApply(name = /^(Apply|Add note)$/)` — the Properties panel's fret-row Apply/Add note, scoped to the `Fret` input's own container. `apply-fret` renders twice on the tab surface (Properties panel and the toolbox's *Fret entry* group), so a bare `Apply` query is ambiguous.

Cause-by-cause:

- **Ambiguous `Apply` / `Add note`** (23 cases): routed through `fretApply()`. Dialog-scoped `within(dialog)` queries were left as they were.
- **Notation-only commands queried on the tab surface** (`Staccato`, `Slur`, `Double barline`, `Measure repeat (%)`, `Tremolo between notes, N stroke(s)`, `System break`, clefs, `G major (1 sharp)`, `Raise fret`, navigation marks): routed through `withRibbonCommand`/`runCommand`. `part1`'s palette sweep now enumerates the toolbox's own buttons on the notation surface after opening every folded group; `labels.length > 100` and `ran > 60` still hold.
- **Capability gating**: the toolbox uses the General MIDI program when present (piano programs 0–7, bowed strings 40–43), with the part name as a fallback for older sources. *Sticking* requires `playbackInfo.primaryChannel === 9`. Fixtures now declare the instrument the test is about.
- **Hand techniques need a tab staff**: `Hammer-on`, `Pull-off`, `Slide`, `Bend…` live only in the tab surface's *String techniques* group, and the tab surface is disabled when `tabStaffOf(track)?.tuning?.length` is empty. Mocked staves gained `tuning: [62, 59, 55, 50, 67]`.
- **Mock gap, not a bug**: `part1` needed `inspectMusicXmlLyrics.mockReturnValue([])`; the real inspector always returns an array, and the unmocked `vi.fn()` returned `undefined` into `LyricDialog.tsx`.
- **Keyboard-only responsive spec**: the compact ribbon has no *Techniques* menu, so `editor-responsive.spec.ts` now drives the palette directly (focus a tool, arrow keys move within the palette, Enter runs it). `editor-notation.spec.ts`'s articulation test likewise uses the notation surface's *Articulation* group and asserts `aria-pressed` on the palette button.

## Product fixes made in this session

1. **The mixer dock swallowed taps on the score.** `.parts-workspace-dock` is `position: fixed; left: 0; right: 0` above the bottom bar, and the score's bottom clearance came from a `.shell.edit-mode .workspace { padding-bottom: 72px }` rule that `.shell.workbench .workspace { padding: 10px 20px 0 }` out-specifies, so the clearance was 0. At 720×525 the first note sat under the dock and `elementFromPoint` returned the dock. `contextual-layout.css` now clears `calc(var(--edit-dock-bottom, var(--edit-bottombar)) + 31px)` with a selector that wins the cascade, adds the same clearance to `scroll-padding-bottom`, and makes only the dock's own button a pointer target. Verified live: the same tap now selects the note (`Note D3 · Measure 1 · Beat 1 · String 4 · Fret 0`).
2. **Closing a narrow-screen sheet focused the wrong control.** `queryShown('.edit-tools-toggle')` returns the first of the two toggles, i.e. **Tools**, when the sheet that closed was **Properties**. Both sheet close buttons now target their own toggle via `aria-controls`. Verified live (focus lands on the Properties toggle) and asserted in `app.part7` for both sheets.
3. **Closing the Parts & mixer drawer dropped focus to the document.** The drawer's close button unmounts with the drawer. `PartsWorkspace` keeps a ref to the dock button and returns focus to it. Verified live and asserted in `editor-contextual-layout.spec.ts`.
4. **Browser command helper left the Tools sheet open** on phones, where it overlays the score. `tests/browser/support/ribbon.ts` now opens the sheet only for the lookup and closes it afterwards, skipping the close when a dialog has taken the screen.
5. **The first notation edit reset the toolbox to tablature.** Promoting a native score assigns its part a stable ID (`P1` instead of `native`); the per-part surface effect treated it as a new part. `App.tsx` now transfers the chosen surface to that ID. The dynamic, hairpin, and notation browser cases pass after this fix.
6. **A score click at 200% zoom could miss the tab staff.** Editing now keeps a horizontally scrollable score paper with a 640 px minimum width. Clicking an empty string at 200% zoom passes in the browser suite.
7. **Clicking a notation notehead could select the tab toolbox.** `Player.tsx` now identifies the rendered row by the edited track, so a notehead selects notation even when pitch sampling at its font baseline is unavailable. A focused unit case and the notation browser cases pass.

## Product edges checked in the running app

- Switching surface with a fret pending commits it (status bar drops the "type another digit" hint; Undo reads `Change fret to 3`).
- Part switching keeps per-part surfaces (Banjo notation, Guitar tab) and is undoable: undoing the part switch returns to the previous part with its selection restored (`Banjo: M1 B1 S1 · fret 5`).
- A part with no tab staff is offered as a disabled tab with a reason (`Voice cannot be edited`).
- Notation glyph fit: 139 glyph buttons in the notation toolbox, all ≥ 40 px, none clipped.
- Drawer: opens with 15 mixer controls, Tab from the dock enters it, Close returns focus to the dock.
- Long band: 7 part tabs at 390 px scroll inside the strip (`scrollWidth 412 > 262`) with no document-level horizontal overflow (`scrollWidth 390`).

## Decision: hand annotations stay in Properties

The design reference lists picking/fretting hand annotations under the Tablature palette. They stay in the right-hand `SelectionInspector` (`TechniqueTools`' hand pickers) and are **not** duplicated in the left tab palette. The toolbox is command-driven (`EditorCommands`), while the hand pickers are segmented controls bound to the inspected technique of the selection; duplicating them would create the second implementation the design brief forbids ("Introduce capability/context metadata rather than creating a second command implementation", "Keep `SelectionInspector` on the right"). Hammer-ons, pull-offs, slides and bends — which *are* commands — are in the tab palette.

## Full suites

- Full unit suite with coverage (`vitest run --coverage`, thresholds 100/100/100/100): **1,338 passed, 10 skipped, 0 failed** (1,348), with **100% statements, branches, functions, and lines**. Log: `/tmp/playtab-contextual-coverage-final-candidate6.log`.
- Full browser suite (`playwright test`, one worker): **176 passed, 9 intentional skips, 0 failed** (185). Log: `/tmp/playtab-contextual-browser-final.log`. The formerly failing specs now target the contextual toolbox, score-header part tabs, and Parts & mixer drawer.

The `player-boundaries` clef test that failed in the earlier run was a stale expectation of the pre-contextual `showNotation` contract: the new code records each staff's tab visibility at the first render, so a staff that starts tab-hidden is left alone. It was split into "a staff that starts without a tab staff is left alone" and "clefs follow the lowest open pitch"; no assertion was dropped.

## Working-tree hygiene

The tree already contained a large, unrelated coverage effort when this work began. The contextual-editor implementation, migrated tests, mockups, and handoff documents are staged as specific paths; unrelated coverage work remains unstaged. **Do not reset or stage all files blindly.** `/tmp/playtab-root/auth.json` is local browser auth state; do not commit it.

## Local verification commands

The repo `node_modules` is root-owned. A writable source copy at `/tmp/playtab-root` and dependencies at `/tmp/playtab-tests/node_modules` were used for final checks. Sync **from the repo directory**; `app/frontend/public` must also be present in the copy for the bundled-soundfont tests. The browser auth state at `/tmp/playtab-root/auth.json` is local and must not be committed.

```sh
cd /home/sforse/git/playtab
rsync -a --delete --exclude public app/frontend/ /tmp/playtab-root/app/frontend/
rsync -a --delete tests/ /tmp/playtab-root/tests/
/tmp/playtab-tests/node_modules/.bin/tsc --noEmit --project /tmp/playtab-root/tsconfig.json
cd /tmp/playtab-root
VITEST_MAX_WORKERS=2 /tmp/playtab-tests/node_modules/.bin/vitest run --coverage
PLAYTAB_AUTH_STATE=/tmp/playtab-root/auth.json /tmp/playtab-tests/node_modules/.bin/playwright test --reporter=line --timeout=30000
```

The live Vite app is at `http://localhost:3000/`. The standalone coverage run uses `/tmp/playtab-root/app/frontend/public`, linked to the repo's public assets.
