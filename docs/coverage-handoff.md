# Coverage-to-100% handoff (JavaScript)

> Archived Qwen handoff. Its blanket synchronization and guard-removal advice
> is superseded by [the refactor review](qwen-coverage-refactor-review-2026-10-13.md)
> and [the current coverage report](coverage-progress-2026-10-14.md).

Goal: raise JavaScript **line AND branch** coverage to 100% (unit suite is the enforced gate). Ruby is already at 100% line+branch (verified, see §6). Branch: `codex/javascript-branch-coverage`.

> **In-flight work:** five background agents were mid-run writing the §3 tests. Their edits land in the **worktree `/home/sforse/git/wt-cov`**, NOT the main repo. Before continuing, sync them back: `git -C /home/sforse/git/wt-cov diff -- tests/unit > /tmp/tests.patch && git -C /home/sforse/git/playtab apply --allow-empty /tmp/tests.patch` (and copy any new untracked test files). Then re-run §1 step 5 to get the true remaining gap list — the agents may have closed some §3 gaps already.
Baseline (unit-only, `vitest run --coverage`): **lines 100%**, statements 99.92%, functions 99.83%, **branches 98.9%** → 113 uncovered branches + 10 uncovered statements + 5 uncovered functions. Every gap is in `app/frontend/App.tsx` plus a set of dialog/component files.

---

## 1. Environment (read this first — it is the hard part)

The repo's normal coverage runs happen **inside Docker** (`compose.yml`: `web` = ruby, `vite` = node). In this environment:

- **Docker is NOT reachable** (`/var/run/docker.sock` permission denied). You cannot run `docker compose`, the browser suite, Rails, or `bin/rails test`.
- **`node_modules/` in the main repo is root-owned and empty** (it is a Docker volume). `npm ci` cannot write there. No `sudo`.
- **Ruby/postgres are not installed locally** (`ruby`, `bundle`, `pg_isready` all absent). Ruby coverage cannot be regenerated here; rely on the committed report (§6).

### How to run JS coverage locally (the worktree trick)

Existing git worktrees under `.claude/worktrees/*/node_modules` have a **complete, writable node_modules** (sforse-owned, 171 pkgs incl. vitest + playwright). Reuse one:

```bash
# 1. detached worktree of the current branch (carries committed code)
git worktree add --detach /home/sforse/git/wt-cov HEAD

# 2. apply the uncommitted work (tracked + untracked)
cd /home/sforse/git/playtab
git diff HEAD > /tmp/tracked.patch
git -C /home/sforse/git/wt-cov apply /tmp/tracked.patch
git ls-files --others --exclude-standard -z | while IFS= read -r -d '' f; do
  mkdir -p "/home/sforse/git/wt-cov/$(dirname "$f")"; cp "$f" "/home/sforse/git/wt-cov/$f"; done

# 3. reuse a complete node_modules
ln -s /home/sforse/git/playtab/.claude/worktrees/practice-view/node_modules /home/sforse/git/wt-cov/node_modules

# 4. typecheck
cd /home/sforse/git/wt-cov && node node_modules/typescript/bin/tsc --noEmit

# 5. full unit coverage (writes to a WRITABLE dir; the repo's coverage/ is root-owned)
VITEST_MAX_WORKERS=12 node node_modules/vitest/vitest.mjs run --coverage \
  --coverage.reportsDirectory=tmp/cov --coverage.reporter=text --coverage.reporter=json --coverage.reporter=json-summary

# 6. per-file branch gaps
node script/coverage-gaps.mjs tmp/cov/coverage-final.json tmp/cov/branch-gaps.json
```

Per-file verification while writing a test (scoped, fast):
```bash
node node_modules/vitest/vitest.mjs run tests/unit/<file>.test.tsx \
  --coverage --coverage.include='app/frontend/App.tsx' --coverage.include='app/frontend/editor/**' --coverage.reporter=text
```
Read the "Uncovered Line #s" for the target file; confirm your target line is gone.

**Commit from the worktree** (`git -C /home/sforse/git/wt-cov ...`) — it is a worktree of the same repo, so the branch/PR flow is unchanged.

---

## 2. What is DONE (do not redo)

- **Vitest gate raised** in `vitest.config.ts`: `thresholds: { lines: 100, statements: 100, functions: 100, branches: 100 }` (was 99.8/99.8/99.8/93.8).
- **Source refactors applied** (provably-dead guards removed; typecheck green). These closed **20 branch gaps** with no test:
  - `App.tsx`: `whenSelected` (318), `onSelection` (2135), `navigateInspector` (2091), part-name `?.name ?? 'part'`/`'this part'` (1572, 1582), `measureBeatCount` native `?? 0` (1704), `openClearRange` density `?. … ?? 0` (1746), `INSTRUMENT_PRESETS.find(…) ?? [0]` (1830), `commitImportedRemoval` density `?. … ?? []` + `beat ? … : -1` (1977, 1978), `onSelectionDelete` `activeElement instanceof HTMLElement ? … : null` (2346).
  - `TuningPicker.tsx` 46: `tuningPreset(preset.tuning)!.name` (capo preset always resolves).
  - `Fingerboard.tsx` 36: dropped `disabled`/`neckFretError` (gapped cells return early, so `disabled` is always false).
  - `state.ts` 311, 319: guard `notations` presence (`if (!notations) return;` / `continue`) — a `<technical>` lives inside `<notations>` per XSD.
  - `PartsDialog.tsx` 112, `PasteDialog.tsx` 58, `MeterDialog.tsx` 50, `PickupDialog.tsx` 42, `SettingsDialog.tsx` 99: the decision-62 pattern — `disabled={!x}` + `if (x)` in the same onClick → `x!` (button is disabled exactly when `x` is null).

---

## 3. Remaining gaps to close with TESTS (~93 branches + 10 statements + 5 functions)

All are in `App.tsx` except where noted. Line numbers are the **wt-cov** file. Each entry: line → scenario → test file.

### 3a. The `sourceIdentity ? {…} : undefined` TRUE-side family (24 gaps, one recipe)

The shared `preview` fixture has **no `sourceIdentity`**, so every imported command takes the `: undefined` side. `readMusicXml` always returns a non-null `sourceIdentity` in production, so the true side is real. **Recipe** (pattern at `app.part2.test.tsx:394`) — override the read mock **in the specific test** (do NOT edit the file-level `preview` const):

```ts
const identity = { nextId: 2, noteIds: ['n1'], nextMeasureId: 2, measureIds: ['m1'], nextBeatId: 2, beatIds: ['e1'] };
readMusicXml.mockImplementation((value: string) => ({ ...preview, source: value, sourceIdentity: identity,
  score: { title: 'Imported tune', masterBars: [{}], tracks: [{ staves: [{ bars: [{ voices: [{ beats }] }] }] }] } }));
```
Then import (`openImport(); selectFile('import.musicxml', source)`), click Edit, select, run the command.

| App.tsx line | command | test file |
|---|---|---|
| 544 | note input: digit then letter on an empty beat | app.part2 (~649) |
| 783 | add note / Apply on an empty beat | app.part2 (~723) / app.part7 (~524) |
| 852 | duration / Dotted on an imported beat | app.part5 (~339) |
| 915 | Insert measure before/after | app.part5 (~256) |
| 1043 | Time signature… → Apply | app.part7 (~373) |
| 1068 | Repeat / endings → Apply | app.part3 (~224) |
| 1138 | Add/Edit grace… → Apply | app.part7 (~293) |
| 1174 | hand / Bend… (changeNoteTechnique) | app.part8 (~636) |
| 1190 | any notation-palette command | app.part1 (~195) |
| 1398 | drag a drum hit to another lane | app.part6 (~747) |
| 1417 | Alt+drag note to another beat | app.part7 (~589) |
| 1475 | Chord/Words/Section… → Apply | app.part6 (~620) |
| 1554 | Add part… → Add | app.part6 (~311) |
| 1571 | Move part up/down | app.part6 (~311) |
| 1592 | Remove part → confirm | app.part6 (~311) |
| 1616 | Score settings… → Apply | app.part5 (~575) |
| 1648 | Parts dialog → Apply | app.part8 (~704) |
| 1772 | Cut / Clear → Confirm | app.part8 (~763) |
| 1811 | Paste → Apply (both `replacing` arms: insert = shifted carries, replace = `[]`) | app.part4 (~925) + app.part8 (~763) |
| 1878 | Measure length…/Pickup… → Apply | app.part7 (~402) |
| 1917 | Tie/hammer-on/slide: start then complete | app.part8 (~342) |
| 1931 | remove a named transition | app.part6 (~449) / app.part7 (~626) |
| 1943 | Remove tie | app.part8 (~342) |
| 1994 | Remove grace (commitGraceRemoval) | app.part3 (~483) |

### 3b. App.tsx — other reachable branches

| line | scenario | test file |
|---|---|---|
| 39 | whole-measure range on a multi-voice measure → summary `Measure 1 selected, all voices` (mock `measureTabVoices ['1','2']`) | app.part5 (~339) |
| 41 | partial range whose start voice is the 2nd voice → summary ends `, voice 2` (mock `measureTabVoices ['1','2']`) | app.part3 (~560/~584) |
| 264 | close the tab that is NOT active (two scores open) → active tab stays | app.part4 (~198) |
| 304 | File menu: pointerdown on a node INSIDE the open menu (and once while closed) → `menu.open && !contains` false side | app.part8 (~950) |
| 360 | stub `localStorage.getItem` to THROW **before** `render(<App/>)` → initializer `catch { return false }` | app.part8 (~950) |
| 527 | note input on imported beat (denominator 4): press `5` then a letter → denominators match, dots operand (arm5) evaluated | app.part6 (~212) |
| 856 | (a) dotted duration → Undo `Dotted 1/4 duration`; (b) Whole note → Undo `whole duration` | app.part5 (~339) |
| 871 | triplet on imported beat with `sourceBeatIdByAddress Map([['0:1:0','e1']])` → beatId spread arm | app.part6 (~230) |
| 1125 | grace dialog: `before` has `graceBeats []`, `after` has an existing group → opens on `after` | app.part6 (~426) |
| 1149 | apply grace on the after side → `Grace group added after the selected beat.` | app.part4 (~322) / app.part6 (~426) |
| 1150 | edit an EXISTING after-side group → history `Edit grace group after a beat in measure 1` | app.part7 (~293) |
| 1221 | hairpin over a range on a voice the mocked score lacks → `passagePositions []` → alert `Select the notes the hairpin covers.` (also covers 1292 slur, 1303 ottava) | app.part2 (~739) |
| 1228 | select measure 2 with system-break on, click pressed `System break` → `Join the system` / `System break removed.` | app.part3 (~773) |
| 1261 | set a range, select a note OUTSIDE it, click `Trill line` → range null → `[]` → engine throws `A trill line needs at least two notes` | app.part2 (~676) |
| 1271 | pedal mark with voice pointing at a missing voice → `toEnd []` → `A pedal mark needs at least two beats` | app.part6 (~355) |
| 1433 | native score (no preview), select note, open Bend… → `selectedTechniques ? … : 'none'` false side (default bend) | app.part3 (~522) |
| 1448 | staff beats = [grace] only (no following ordinary beat), select grace, run Dynamic/Hairpin/Octave → `This grace note has no note after it to place that on.` | app.part2 (~739) |
| 1457 | native score, select note, run Chord/Words/Section… → `preview ?? promoteNativeScore` native side | app.part6 (~620) |
| 1490 | mock `confirmMusicXmlFret` to return a source, select flagged note, run `Fret is correct` → commitText success (`target ? … : selection` true side) | app.part7 (~785) |
| 1617 | select note, Score settings… → Apply → selection kept (`selection ? … : null` true side) | app.part5 (~575) |
| 1649 | select note, Parts dialog → Apply → selection kept | app.part8 (~704) |
| 1650 | clear Part name, Apply → `Change part` / `part updated.` (`|| 'part'`) | app.part8 (~704) |
| 1653 | (a) Apply with capo 2, Apply again capo 2 → no capo sentence (outer `''`); (b) capo back to 0 → ` Capo removed.` (inner) | app.part8 (~704) |
| 1654 | Apply Parts dialog with tuning unchanged → notice has no `Tuning changed` | app.part8 (~704) |
| 1774 | cut a 2-measure whole passage → history `Cut measures 1–2` (`first === last ? … : 'measures …'`) | app.part8 (~763) / app.part7 (~195) |
| 1812 | copy measures, clear edit selection (range only), Paste → `selection ?? passage!.start` fallback | app.part4 (~925) |
| 1813 | copy TWO measures, Paste → `Paste 2 measures …` / `Replaced measures …` (`count === 1 ? '' : 's'`) | app.part8 (~763) |
| 1882 | apply a measure-2 length change → `Measure 2 length changed.` (`measure === 1 ? … : …`) | app.part8 (~296-316) |
| 1971 | imported beat with TWO notes, `Remove note` (mode 'note', no deps) → `beat.notes.length === 1` right operand | app.part4 (~783, imported variant) |
| 1979 | post-removal preview with no beat sharing the removed playbackStart → `matchingBeat -1` fallback (and a matching case for the other side) | app.part4 (~783) |
| 1980 | imported two-note chord removal → selection kind `empty` (`lastMember ? 'rest' : 'empty'`) | app.part4 (~783) |
| 1982 | imported `Remove note` on a chord → history `Remove note` (`mode === 'rest' ? … : …`) | app.part4 (~783) |
| 2015 | grace removal with dependencies from a focused ribbon button → `activeElement instanceof HTMLElement` true side | app.part3 (~483) |
| 2030 | imported note removal with dependencies when focus is NOT an element (blur / from body) → `… : null` | app.part8 (~579) |
| 2163 | drum preview (primaryChannel 9) with a selection whose `graceIndex !== null` → `principalPosition` branch (throw caught → null) | app.part6 (~747) |
| 2250 | stub matchMedia narrow, stay in PRACTICE mode (`.phone-account` renders), click Sign out, make the request reject → the 3 callbacks at 2250 run | app.part6 (~562) |
| 2306 | import a file with warnings, stay in PRACTICE mode, click `Dismiss import warnings` (and several warnings for the map callback) | app.part5 (~366) |

### 3c. Dialog / component files

| file:line | scenario | test file |
|---|---|---|
| PartsDialog.tsx:62 | change ONLY `Part sound` (name unchanged), Apply → `renamed ? … : undefined` false side; candidate keeps `<part-name>Guitar</part-name>` + `<midi-program>24</midi-program>` | part-settings.test.tsx (band fixture) |
| PartsDialog.tsx:85 | banjo fixture `tests/fixtures/editor-rich.musicxml`; change `Tuning preset` to `Open A` (capo 2) → `Capo` = 2, `5th-string capo` = 7 | part-settings.test.tsx |
| PartsDialog.tsx:92 | banjo fixture (2 measures, staff-tuning in measure 2) → hint `…; measure 2 changes tuning again and is not affected.` | part-settings.test.tsx |
| PartsDialog.tsx:101 | banjo fixture; change `5th-string capo` to 7 → `Number(…)` true side; candidate carries it | part-settings.test.tsx |
| PasteDialog.tsx:40 (×2) + 44 | copy TWO measures (`copyMusicXmlMeasures(band, base.score, 0, 1)`), insert placement → `Source: 2 measures from`, `The score will grow by 2 measures.`, `To replace, select 2 whole measures as the passage first.` | paste-dialog.test.tsx |
| AnchorDialog.tsx:60 | non-chord dialog with NO items: run `Section label…` with sections [] → Text input `data-dialog-first=''`, `Apply section` disabled | app.part6 (~620) |
| BendDialog.tsx:15 | `inspectMusicXmlNoteTechniques.mockReturnValue({ picking:'none', fretting:'2', bend:{ amount:3, shape:'release' } })`, choose-note, `Bend…` → Amount 3, Shape release, `Apply bend`, `Remove bend` present | app.part8 (~636) |
| CutDialog.tsx:13 | 2-measure whole passage (no label) → Cut dialog reads `measures 1–2` | app.part2 (~514) |
| LyricDialog.tsx:21 | `inspectMusicXmlLyrics.mockReturnValue([])`, `Lyric syllable…` → Verse `1`, text ``, no `Remove lyric` | app.part5 (~488) |
| TempoDialog.tsx:20 | `inspectMusicXmlTempo.mockReturnValue({ local: null, inherited: 120, opening: true, duration: 0 })`, `Set tempo here…` → `The first beat uses the opening tempo (120 BPM). Change it in Score settings.` | app.part5 (~631) |
| editorCommands.tsx:180 | choose-empty (string 2, fret null), click `Raise fret` → `(current.fret ?? -1) + 1` with fret null → adds open note | app.part5 (~339) |
| editorCommands.tsx:343/348/355 | mock `inspectMusicXmlClef`/`inspectMusicXmlKey`/`inspectMusicXmlNavigation` to throw, re-select → buttons disabled with `This measure cannot take a clef here` / `…a key change here` / `This measure cannot take it`; restore in the existing finally | app.part4 (~843) |
| TuningPicker.tsx:63 | `render(<TuningPicker tuning={[42,33,36]} drums …/>)` → Lane 2 (key 33 ∉ DRUM_KEYS) has extra option `Drum 33`, selected | tuning-picker.test.tsx |
| TuningPicker.tsx:84 | `tuning=[62,59,55,50,66] capo=0` (matches no preset → `Custom` value ''); change preset to '' → `onChange` NOT called | tuning-picker.test.tsx |
| SelectionInspector.tsx:55 | make `onNavigate` a `vi.fn()`; change `Selection string` to '' → `onNavigate({ string: null })` | part-settings.test.tsx (~185) |
| SelectionInspector.tsx:61 | selection carries `mappingReason` → `<p class~='editor-selection-reason'>` with that text | part-settings.test.tsx (~165 harness) |
| SelectionInspector.tsx:64 | selection kind 'rest' (fret null), details `{ drums:true, tuning:[42,38,36], pitchValue:null }`; Drum select shows `Choose a drum…`; change to '' → `onDrum` NOT called | part-settings.test.tsx (~147) |
| PianoKeyboard.tsx:22 | render 12 pitches all ≥72 (no pitch 60) → 12 `.piano-key`, no `[data-pitch="60"]`, no throw (`middle` null) | piano-keyboard.test.tsx |
| TechniqueTools.tsx:55 | after hand set to T, click `Picking hand: T` again → no `setMusicXmlHand`, Undo stays disabled, no `Picking hand set to T.` | app.part8 (~636) |

### 3d. Already covered — report is STALE, do NOT add tests

`App.tsx` 2026, 2151, 2371, 2386 are exercised by tests already present in wt-cov; the 98.9% report predates them. Confirm via a fresh run; if a line still shows uncovered, add the scenario.

---

## 4. Verification loop

1. Run full unit coverage (§1 step 5).
2. `node script/coverage-gaps.mjs tmp/cov/coverage-final.json tmp/cov/branch-gaps.json` → list remaining gaps.
3. For each remaining gap, add the §3 test; re-run scoped coverage for that file.
4. Repeat until `coverage-gaps.mjs` reports 0 missed branches and the text summary shows 100% lines/branches/statements/functions.
5. `node node_modules/typescript/bin/tsc --noEmit` must stay clean.

The vitest gate is already at 100 (§2), so `vitest run --coverage` fails until every metric hits 100 — that is the pass condition.

---

## 5. Notes / gotchas

- **jsdom 26:** `element.click()` on a disabled `<button>` fires no listener, but `fireEvent.click` (dispatchEvent) DOES. The five dialog `if (x)` arms are mechanically reachable via `fireEvent` on a disabled button, but that is code no user can reach → they were refactored (§2), not tested.
- **Do not edit the file-level `preview` const** to add `sourceIdentity` — it changes every test in that file (many assert `readMusicXml` 4th arg is `undefined`). Override the mock per-test (§3a).
- **Scoped coverage on one test file** only counts branches that file hits; use it to confirm a target line clears, not to read global totals.
- **Browser suite** (`npm run coverage:browser` → `merge-browser-coverage.mjs`) needs the running app (Docker). It is not runnable here. The unit-only report is the enforced gate; the merged report is ≥ it.
- **`App.tsx` 2346 arm1** (`document.activeElement` not an HTMLElement) is browser-only (jsdom always reports `<body>`); it was refactored to a cast (§2).

---

## 6. Ruby (DONE — no action)

`node script/coverage-gaps.mjs coverage/ruby/coverage.json tmp/test-profile/ruby-branch-gaps.json --check` passes on the committed report (100% line+branch on all target files). No Ruby source changed on this branch. `test/test_helper.rb` enforces `minimum_coverage line: 100, branch: 100` in CI. Ruby cannot be re-run locally (no ruby/postgres/Docker); CI regenerates it.

---

## 7. Suggested commit split

1. Source refactors (§2) + `vitest.config.ts` gate.
2. `sourceIdentity` family tests (§3a).
3. App.tsx edge tests (§3b).
4. Dialog/component tests (§3c).
Update `TODO.md` when the gate is green.
