# Handoff for Codex — contextual editor, 14 October 2026

**Completed 15 October:** The remaining implementation and test migration are finished. Typecheck passes; the full unit suite has 1,338 passed, 10 intentional skips, and 100% coverage on all four metrics; the full browser suite has 176 passed, 9 intentional skips, and no failures. See `contextual-editor-handoff-2026-10-14.md` for the final implementation record. The historical checklist below describes the state at the original handoff.

Read `docs/design/contextual-editor.md` for the design brief and `docs/design/contextual-editor-handoff-2026-10-14.md` for what is implemented and verified. This file is the **remaining work** and the exact way to run it.

## State at handoff

The contextual editor is implemented in the shared, **uncommitted** worktree `/home/sforse/git/playtab` (~107 dirty paths). The tree already contained a large, unrelated coverage effort before this work started; the contextual-editor changes are mixed in with it.

Verified at handoff time:

| Check | Result |
|---|---|
| `tsc --noEmit` | exit 0 |
| Focused unit tests (`player`, `parts-panel`, `editor-toolbar`) | 108/108 |
| `tests/unit/app.part1..8.test.tsx` | 206/206 |
| `tests/unit/player-boundaries.test.tsx` | 14/14 |
| `editor-contextual-layout.spec.ts` + `editor-toolbar.spec.ts` | 5/5 |
| Full unit suite with coverage | 1319 passed, 10 skipped, **0 failed** — coverage gate **NOT met** (99.41 / 99.1 / 98.8 / 99.52 vs 100) |
| Full browser suite | **51 failed**, 125 passed, 9 skipped (185) |

Logs: `/tmp/unit-full-2026-10-14c.log`, `/tmp/browser-full-2026-10-14.log`.

**Five agents were running when this document was written.** They edit files in the repo directly, so the tree you receive may be mid-migration. Their assigned files:

| Agent | Files it may edit |
|---|---|
| `MigrateFretSpecs` | `tests/browser/editor-correction.spec.ts`, `editor-grace`, `editor-measures`, `editor-removal`, `editor-ties`, `editor-triplet`, `editor-voices`, `editor-any-part`, `editor-new-score`, `editor-add-note` |
| `MigratePaletteSpecs` | `tests/browser/editor-notation.spec.ts`, `tests/browser/edge-paths.spec.ts` |
| `MigratePartsSpecs` | `tests/browser/editor-parts.spec.ts`, `editor-parts-dialog`, `editor-add-part`, `editor-new-band`, `editor-band-paste`, `editor-remove-move-part`, `editor-switch-part`, `drum-drag-lane`, `editor-drums`, `editor-drum-staff` |
| `MigrateLayoutSpecs` | `tests/browser/appearance-colour.spec.ts`, `editor-workbench.spec.ts`, `practice-sheet-music.spec.ts`, `editor-responsive.spec.ts` |
| `CloseCoverageGaps` | new `tests/unit/parts-workspace.test.tsx`, new `tests/unit/contextual-toolbox.test.tsx`, plus additions to `tests/unit/app.part*.test.tsx`, `tests/unit/player.test.tsx` and an editor-commands unit test |

Treat their output as unverified claims. Re-run everything below before you trust any number.

## Remaining work

1. **Full unit suite with the coverage gate.** Target: 0 failures **and** 100% statements / branches / functions / lines. The known gaps (from `/tmp/unit-full-2026-10-14c.log`):
   - `app/frontend/editor/PartsWorkspace.tsx` — **0%** (lines 31-100, 51 statements, 50 branches, 30 functions). The app unit tests mock `Player` (`tests/unit/app.part1.test.tsx:43`) and `Player.tsx:1944` is what renders this component, so no unit test runs it. Cover it by rendering `PartsWorkspace` directly.
   - `app/frontend/editor/ContextualToolbox.tsx` — lines 75-82 (the `onKeyDown` roving-focus handler: ArrowDown/ArrowUp/Home/End, non-arrow keys, no active button) and 86 (the search input's `onChange`); branch gaps for instrument gating (`Pedal` only for `kind === 'piano'`, `Bowing` only for `'bowed-string'`, `Sticking` only for `'percussion'`), the tab-surface-without-tab-staff note, the no-match empty state, the group `onToggle` persistence, and `GlyphCommand`'s hidden→null / title / pressed / disabled branches.
   - `app/frontend/App.tsx` — 2345 (`Show both` click: commit a pending fret, then flip), 2386-2387 (clicking the other staff in Show-both mode records the surface per part and switches it).
   - `app/frontend/Player.tsx` — 1944-1946 (the `createPortal(<PartsWorkspace …>, partsColumn)` branch, taken when `editChrome.parts` and `editChrome.partsWorkspace` are set).
   - `app/frontend/editor/editorCommands.tsx` — 360 (`'key-remove'`'s `run`).
2. **Full browser suite green.** Target 0 failures. The 51 failures are stale selectors, not regressions; the migration contract is below.
3. **Typecheck** after all test edits.
4. **Update `docs/design/contextual-editor-handoff-2026-10-14.md`** *Full suites* with the verified numbers (it currently records the pre-migration state).
5. **Stage specific paths for the PR** — never `git add -A`. Contextual-editor paths to stage: `app/frontend/App.tsx`, `app/frontend/Player.tsx`, `app/frontend/editor/ContextualToolbox.tsx`, `app/frontend/editor/PartsWorkspace.tsx`, `app/frontend/editor/EditorToolbar.tsx`, `app/frontend/editor/editorCommands.tsx`, `app/frontend/editor/sidebar/SelectionInspector.tsx`, `app/frontend/styles/contextual-*.css`, `app/frontend/styles/parts-workspace.css`, `app/frontend/styles/workbench.css`, the deletion of `app/frontend/editor/sidebar/NotationTools.tsx`, `tests/unit/support/ribbon-command.ts`, `tests/browser/support/tools.ts`, `tests/browser/support/ribbon.ts`, the migrated browser specs, the migrated unit specs, and `docs/design/contextual-editor*.md`. Review every other dirty path separately; it belongs to the unrelated coverage effort.

## Environment and commands

The repo `node_modules` is root-owned, so checks run in writable copies. Dependencies live in `/tmp/playtab-tests/node_modules`. The dev server is already running at `http://localhost:3000/` (`npm run dev` = `vite --host 0.0.0.0`, serving the repo live — source edits hot-reload). Browser auth state is `/tmp/playtab-typecheck/auth.json`; **never commit it**.

```sh
# sync (always from the repo dir; --delete when a source file was removed)
cd /home/sforse/git/playtab
rsync -a --delete --exclude public app/frontend/ /tmp/playtab-typecheck/app/frontend/
rsync -a --delete tests/ /tmp/playtab-typecheck/tests/
/tmp/playtab-tests/node_modules/.bin/tsc --noEmit --project /tmp/playtab-typecheck/tsconfig.json

# unit suite with the 100% gate (isolated copy; app/frontend/public MUST be present
# or the bundled-soundfont tests fail spuriously)
rsync -a app/frontend/public/ /tmp/playtab-unit/app/frontend/public/
cd /tmp/playtab-unit
VITEST_MAX_WORKERS=4 /tmp/playtab-tests/node_modules/.bin/vitest run --coverage

# browser suite (1 worker; ~17 min for 185 tests)
cd /tmp/playtab-typecheck
PLAYTAB_AUTH_STATE=/tmp/playtab-typecheck/auth.json /tmp/playtab-tests/node_modules/.bin/playwright test --reporter=line --timeout=20000
```

`/tmp/playtab-typecheck/tests/browser/ribbon.ts` is a stale temp-only file; the real helper is `tests/browser/support/ribbon.ts`. Delete it if typecheck reports it.

## Layout contract the specs must target

- Toolbox: `<aside aria-label="Editing tools">` (`app/frontend/editor/ContextualToolbox.tsx`), **one editing surface at a time**. The score header's `group "Editing surface"` has `Notation`, `Tablature` (disabled with title `This part has no tablature staff` when the part has none) and `Show both` (class `.edit-notation`). Default surface is `tab`; the choice is remembered per part.
- Palette groups are `<details>`; only the first four are open, so most notation tools are folded and unclickable until their group is opened. Glyph buttons carry `aria-label` (`Staccato`, `Mezzo forte (mf)`, `Double barline`, `System break`, `Trill`, `Bass clef`, `G major (1 sharp)`); the rest are text buttons (`Tie`, `Replace chord with rest`, `Hammer-on`, `Bend…`). The chord-to-rest action is offered only on a chord; removing a lone note already leaves a rest.
- Notation-only tools live only on the notation surface. Hand techniques (`Hammer-on`, `Pull-off`, `Slide`, `Bend…`) live only on the tab surface's `String techniques`. `Pedal` needs a part named /piano|keyboard/i, `Sticking` needs `playbackInfo.primaryChannel === 9`, `Bowing` needs /violin|viola|cello|fiddle/i.
- Compact ribbon: Undo/Redo, Copy/Cut/Paste and menus `Note`, `Measure`, `Text`, `Selection`, `Score`. **No `Techniques` menu, no `Notation` menu, no `Duration` group** — inventory in `tests/support/ribbon-menus.ts`.
- Properties: `<aside aria-label="Properties">` keeps the selection inspector (`Fret` input + stepper + Apply/Add note, string move, duration, hand pickers, "Text here"). The old Properties notation palette (`NotationTools.tsx`) is deleted; the toolbox is the only notation palette.
- `apply-fret` renders **twice** on the tab surface (Properties fret row + toolbox `Fret entry`), labelled `Apply` when a note is selected and `Add note` otherwise → `getByRole('button', { name: 'Apply' })` is a strict-mode violation. Dialogs have their own `Apply`; keep those queries dialog-scoped.
- Parts: score-header `group "Edit a part"` with `Edit <Name>` buttons (`aria-pressed`, disabled with title `<Name> cannot be edited`), plus a fixed dock button `Parts & mixer` above the transport opening the `Parts and mixer` region (the existing `PartsPanel` inside). The old left `.edit-parts` column exists only outside edit mode. On phones, Tools and Properties open as mutually exclusive sheets and closing a sheet returns focus to its own toggle.

Shared helpers — read them, do not duplicate them:

- `tests/browser/support/tools.ts`: `toolbox(page)`, `properties(page)`, `showSurface(page, 'Notation'|'Tablature')`, `openGroup(page, label)`, `clickTool(page, name, group)`, `toolPressed(page, name, group)`, `applyFret(page)`.
- `tests/browser/support/ribbon.ts`: `runCommand`, `withRibbonCommand`, `commandDisabled`, `hasCommand` (opens the narrow Tools sheet for the lookup and closes it again).
- `tests/browser/support/edit.ts`: `enterEditMode`. `tests/browser/support/shown.ts`: `shownScore` (every open score stays mounted; label/text/testid queries must start from `.doc-panel:not([hidden])`).
- `tests/unit/support/ribbon-command.ts`: `withRibbonCommand(name, use)` (ribbon → toolbox current surface → other surface, restoring the surface; throws `No expected ribbon or toolbox command for X`), `fretApply(name = /^(Apply|Add note)$/)` scoped to the `Fret` input's container.

## Rules

- Preserve every assertion and its meaning. Never delete, skip, or loosen a test to get green; never lower the coverage thresholds; never add coverage exclusions.
- Keep "where a command appears" assertions meaningful — helpers must not search the whole document.
- If a failure is a genuine product bug (command unreachable for a realistic instrument, focus lost, layout overflow, axe violation from app markup), fix `app/frontend`, not the spec. If the contract changed, fix the spec. Say which you did.
- Project rule `ts-no-tiny-functions`: no one-expression wrapper functions.
- Do not reset or stage all files. Do not commit `auth.json`.

## Product fixes already made (verified live; do not relitigate)

1. The mixer dock swallowed taps on the score: `.shell.workbench .workspace { padding: 10px 20px 0 }` out-specified the 72px clearance rule, leaving 0 clearance under the fixed dock (`z-index: 25`, `left:0; right:0`). `contextual-layout.css` now clears `calc(var(--edit-dock-bottom, var(--edit-bottombar)) + 31px)`, adds the same to `scroll-padding-bottom`, and makes only the dock's own button a pointer target.
2. Narrow-screen sheet close buttons return focus to their own toggle via `aria-controls` (they used to focus the first toggle, i.e. Tools).
3. Closing the Parts & mixer drawer returns focus to the dock button (`PartsWorkspace` keeps a ref).
4. `NotationTools.tsx`, its `App.tsx` import and its `.notation-palette-*` CSS are deleted (`.notation-glyph` stays — the toolbox draws with it).
5. Hand annotations (picking/fretting) stay in the Properties `SelectionInspector` (`TechniqueTools`), deliberately **not** duplicated in the tab palette: the toolbox is `EditorCommands`-driven and the hand pickers are stateful segmented controls.
6. `player-boundaries` clef test split: `showNotation` (`app/frontend/Player.tsx:48`) records each staff's tab visibility at the first render and leaves tab-hidden staffs alone.

## Acceptance

- `tsc --noEmit` exit 0.
- `vitest run --coverage`: 0 failures, 100% on all four metrics.
- `playwright test`: 0 failures, 0 skipped beyond the 9 intentional skips.
- Handoff doc's *Full suites* matches those numbers.
- PR staging limited to the contextual-editor paths listed above.
