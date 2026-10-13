# Coverage reconciliation — 2026-10-13

This is the reconciliation snapshot. See the subsequent
[coverage and performance progress](coverage-progress-2026-10-13.md) for current
coverage, gates, browser validation and measured optimizations.

The coverage work originally started from local main `8ee4483`, which was
132 commits behind remote main `845da1e` (PR #355). Those old percentages
and performance comparisons do not describe the current application.

## Preservation and base

All previous work is preserved in commit `aa2da88` on branch
`codex/coverage-before-reconciliation`. Local main was fast-forwarded to
`845da1e`; reconciliation takes place on `codex/coverage-reconciliation`.
Claude's other worktrees were left untouched.

The combined code retains upstream's eight App test files, shared Testing
Library setup, worker configuration and browser-coverage workflow. JavaScript
lines, statements and functions still enforce 99.8%. No coverage exclusions
were added. The obsolete Vitest coverage `all` option was removed; the explicit
first-party source include still measures the entire application scope.

## Retained and adapted work

- Ruby boundary and synthetic geometry/OCR tests, branch instrumentation,
  deterministic profiling, and full line/branch gates for closed modules.
- Vector OCR now converts its text result before comparing digits. Previously
  OCR could not resolve a geometric guess of 3 to 5. The regression reproduced
  the failure before the fix.
- Safe handling of absent note technical data and a truncated legacy lyric
  length, each tested before and after the fix.
- An incomplete marked tuplet no longer appears complete merely because every
  remaining child has the right ratio. The fix now requires the selected
  tuplet's full size, preserving upstream's support for seven tuplet sizes.
- Useful JavaScript boundary tests and the two App regressions ported into
  `app.part8.test.tsx`. Assertions now reflect the renamed controls, quintuplet
  support and per-score typeface settings.
- Profiling records test and import/setup timings, with isolated browser report
  and authentication paths. CI runs JavaScript coverage once with timings and
  uploads reports. Existing browser coverage remains available separately.
- Redundant older mobile-header edits were dropped; long account emails still
  wrap. The archived timing report explicitly identifies the stale checkout.

## Validation

Ruby: 364 tests, 2,644 assertions, no failures/errors, 11 optional skips.
Line coverage: 6,115 / 6,800 (89.92%). Branch coverage: 2,861 / 3,423 (83.58%).
The branch inventory is `tmp/test-profile/reconciliation-ruby-gaps.json`.
Remaining Ruby branches: raster recognition 360, general PDF recognition 171,
full MusicXML builder 27, fallback MusicXML builder 2, TEF conversion 1 and
PDF MusicXML builder 1. Export and both binary parsers retain full coverage.

JavaScript: 1,050 passing tests, no failures, 10 optional skips. The retained
99.8% line/statement/function gates passed on the combined code:

| Metric | Covered / total | Coverage |
| --- | ---: | ---: |
| Lines | 9,406 / 9,407 | 99.98% |
| Statements | 12,800 / 12,813 | 99.89% |
| Functions | 3,096 / 3,101 | 99.83% |
| Branches | 9,834 / 10,501 | 93.64% |

The new CI branch floor is 93.6%, based on this measured result. A fresh full
run with that branch gate enabled also passed (1,050 passing tests, 10 skipped;
`tmp/test-profile/reconciliation-branch-gate/summary.json`). The report
contains 667 missing branch arms, led by App (162) and Player (101). Results
come from unit coverage alone; browser hits were not merged into this report.
The full timing report is
`tmp/test-profile/reconciliation-javascript-verified/summary.json`, and the gap
inventory is `tmp/test-profile/reconciliation-javascript-gaps.json`. The run
finished in 82.42 seconds while other checks were running, so that wall time
is validation evidence rather than a controlled performance comparison.

TypeScript checks, test and production builds, and RuboCop on all 24 changed
Ruby files passed. The historical Node 24 timing comparisons must not be
presented as a speedup of this newer, larger application.

The overall objective remains 100% coverage, including branches, for both
languages. Reconciliation does not claim that objective has been achieved.
