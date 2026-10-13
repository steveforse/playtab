# Coverage progress — October 14, 2026

The 100% coverage goal remains active. The latest complete JavaScript report,
using Node 22.23.3 to match CI's major version, measures:

| Metric | Covered / total | Coverage |
| --- | ---: | ---: |
| Lines | 9,414 / 9,414 | 100% |
| Statements | 12,795 / 12,795 | 100% |
| Functions | 3,107 / 3,107 | 100% |
| Branches | 10,299 / 10,299 | 100% |

All 108 measured frontend modules are at 100% across all four metrics, with
zero missing branches and no negative counters. The existing entrypoint
exclusion is unchanged; no coverage exclusions were added. JavaScript gates
now require 100% for lines, statements, functions, and branches. Controlled
runtime profiling and a complete run under those stricter gates remain in
progress.

## Verification

- Complete unit coverage: 1,317 passed, 10 optional skips, no failures;
  61.79 seconds. This is a correctness run, not a controlled whole-suite
  before/after performance comparison.
- Complete browser suite: 171 passed, 9 optional skips, no failures;
  680.48 seconds. Its frontend source matched the primary checkout.
- TypeScript checks, production build on Node 22, five coverage-tool tests,
  and whitespace checks passed. The build took 15.11 seconds.
- Ruby source, tests, dependencies, and configuration are unchanged from the
  previously verified CI-mode run: 470 tests, 3,208 assertions, 11 optional
  skips, 6,776/6,776 lines and 3,393/3,393 branches. Its log remains at
  `tmp/test-profile/coverage-ruby-100-gate.log`. All 17 Ruby module gates were
  checked again. The cached local Ruby report leaves ApplicationJob's class
  declaration unloaded; use the CI-mode log as evidence for the global 100%
  result, rather than treating that local report as a fresh CI run.

The checkpoint's unit report, gap inventory, timing logs, and browser summary
are retained under `tmp/test-profile/oct14-checkpoint/`. Authentication state
was not copied into that artifact collection.

## Changes and safeguards

Tests now cover Player, imported XML boundaries, clipboard, tuning, rhythm,
notes, parts, grace groups, spanners, clefs, records, pitch spelling, source
identities, dialogs, session races, and command-state boundaries. Imported
workflow tests verify that the previous revision's identity map is forwarded
to the importer, and explicitly retain metadata-free fallback cases.

The [Qwen review](qwen-coverage-refactor-review-2026-10-13.md) identified unsafe
changes to selection navigation, missing-measure handling, and transition
validation. Those changes were not integrated. Regressions preserve functional
React updates during note input, refuse invalid direct technical transitions,
and keep a cleared selection cleared when a retained control calls back later.
Queued range commands refuse missing voices without changing history; a grace
note without a principal beat refuses time-based markings.

Individually proven Qwen simplifications were integrated for Fingerboard's
duplicated gap check, matching capo presets, and synchronous callbacks behind
identically disabled Apply buttons. The other invariant-based refactors retain
malformed-source protections. Review also caught an incorrect assumption in
the earlier settings refactor: clearing an imported subtitle could remove a
nut metadata field before the later nut update. That guard was restored, with
a regression requiring the combined update to succeed.

## Test runtime

A CPU profile of the 13-scenario stale-dialog App test identified React
rendering and DOM queries as substantial costs. Its former helper searched for
commands by opening several menus. The replacement opens the expected menu
directly, using the independent test navigation inventory. A misplaced command
now fails rather than being discovered elsewhere.

Three sequential runs on Node 24, one worker, without coverage measured a
median wall time of 5.90 seconds before and 4.77 seconds after, about 19% faster
for that same test. All 13 stale-dialog scenarios and their assertions remain.
The helper also preserves an already-open menu after a disabled action.
These results describe this workload, not an established whole-suite speedup.

The browser resilience test's earlier audio-context count failure was a
cleanup timing race. alphaTab destroys its output after a worker
acknowledgement, and AudioContext.close() is asynchronous. The assertion now
polls for the same maximum of two live contexts. It passed three repeated
focused runs and the complete browser suite.

## Remaining work

Coverage reached 100% in `all-branches-candidate` before tightening the gates.
The final cases verify matching-duration note input, bend defaults for an
unmapped staff selection, an unavailable instrument's fallback, drum grace
sticking at the principal beat, missing-voice range clearing, and identity
carries for inserted measures. Focused checks and TypeScript checks pass.

Finish controlled suite profiling, verify the strict gates, document the final
results, and publish the reviewed change.

Haiku delegation was requested. The installed Claude CLI reports its weekly
usage limit, resetting October 16 at 04:00 Bangkok time; no Haiku worker could
be started. Work continued locally while the alternative-model preference
remained pending.
