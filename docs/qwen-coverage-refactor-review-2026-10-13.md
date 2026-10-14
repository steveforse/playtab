# Review of the Qwen coverage refactoring

Reviewed the uncommitted changes in `/home/sforse/git/wt-cov`, identified by
`docs/coverage-handoff.md`. The worktree starts from commit `3d73697` and
contains a copy of the existing Codex coverage work. This review isolates
Qwen's additional changes by comparing it with the working checkout, rather
than attributing the entire diff from HEAD to Qwen.

Recommendation: keep the useful test plan and individually proven
simplifications, but do not integrate the whole refactoring batch.

## Findings

1. **High: navigation now reads stale React selection state.**
   `wt-cov/app/frontend/App.tsx:2091` replaces the functional selection update
   with `setSelection(selectionAtPosition(selection!, ...))`. Note input first
   calls `updateSelectionFret`, which can select a different string, and then
   calls `navigateInspector` in the same event. The previous functional updater
   receives the newly queued selection; the replacement reads the older
   selection captured by the render. Reproduction: start with an empty beat
   on string 2, enable Note input, and enter D. The previous code advances to
   beat 3 on string 1; Qwen's version advances with string 2 selected.
   Restore the functional updater and retain a regression for this sequence.

2. **Medium: the missing-measure fallback is reachable.**
   `wt-cov/app/frontend/App.tsx:1704` replaces the native measure lookup with
   `score.measures[measure - 1].beats.length`. Extending the existing
   missing-measure selection test to invoke Select measure reproduces an
   uncaught `TypeError: Cannot read properties of undefined (reading 'beats')`.
   The same test passes with the previous App source. A selection being
   non-null does not establish that its measure still exists. Keep this guard.

3. **Medium: transition validation changes behavior for nonstandard XML.**
   `wt-cov/app/frontend/music/editor/state.ts:306` and `:317` stop processing
   notes without a `<notations>` wrapper. Previously the checker also
   inspected `<technical>` directly under a note, consistently with other
   editor helpers' fallbacks. A direct-technical hammer-on from fret 2 to
   fret 1 throws the expected incompatibility error before the refactor,
   but silently passes afterward. The handoff cites the MusicXML schema;
   that establishes canonical placement, not validation of every document
   passed to this exported helper. Preserve the handling unless a deliberate
   input-validation change rejects such data first. This reproduction tests
   the helper contract; it does not establish that every nonstandard file
   can be opened through the full importer.

## Changes that are justified

- Fingerboard's disabled check repeats precisely the gap condition already
  handled by the early return. Its generated frets are 0–22, and the current
  `neckFretError` checks only that same fifth-string gap.
- A synchronous React button callback can use its render's candidate when
  that same button is disabled exactly when the candidate is absent. Keep
  tests verifying that invalid previews disable Apply and do not mutate data.
- Both current capo tuning presets have a matching plain tuning preset.
  Removing that fallback is consistent with today's fixed catalog, although
  future catalog additions must preserve the relationship.

## Handoff corrections and remaining verification

- Removing an untested branch is valid only when its invariant is established.
  A non-null assertion or a TypeScript cast supplies no runtime check.
  The broad `whenSelected` and `onSelection` changes need an audit of all
  callers, not just a check that some buttons are disabled.
- The handoff says jsdom always reports `<body>` when the active element is
  not an HTMLElement. A focused `<svg tabindex="0">` disproves that:
  `document.activeElement` is an SVGElement, not an HTMLElement. The change
  to `document.activeElement as HTMLElement` therefore changes a real runtime
  case and does not prove the previous branch was dead.
- The 100% Vitest thresholds are a target, not evidence of completed coverage.
  The handoff explicitly acknowledges that its gate still fails. CI evaluates
  the unit coverage report before any browser merge; browser coverage cannot
  satisfy that unit-only gate. Integrate the stricter gate after the complete
  intended unit report passes.
- The worktree is detached. Committing there does not automatically advance
  `codex/javascript-branch-coverage`. Its proposed blanket patch application
  would also reapply changes already present in the primary checkout. Compare
  and integrate only the additional changes after reviewing them.

## Reproduction artifacts

All reproductions used a copied snapshot in `/tmp/playtab-qwen-review`.
Neither application's source worktree was modified during this review.

- `review-before-note-input.log`: note-input selection regression passes with
  the previous App source.
- `review-qwen-note-input.log`: the same regression fails with Qwen's source
  (expected string 1, received string 2).
- `review-before-stale.log`: stale-measure Select measure test passes with the
  previous App source.
- `review-qwen-stale.log`: the same test fails with Qwen's source, including
  the uncaught measure lookup exception.
- `review.log`: direct-technical transition comparison proves the checker
  throws before the refactor and silently accepts the same invalid transition
  afterward. The first stale-measure assertion in this exploratory log was
  subsequently corrected to avoid an ambiguous status-role query; the two
  dedicated stale-measure logs contain the final reproduction.

These are focused review checks, not a new full-suite coverage certification.
