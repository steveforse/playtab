# Historical coverage and timing measurements — 2026-10-12

These measurements used checkout `8ee4483` plus local changes, before discovering
that local main was 132 commits behind upstream `845da1e`. They do **not** describe
current main. See [the reconciliation report](coverage-reconciliation-2026-10-13.md)
for the combined code and current coverage.

Work toward 100% branch coverage is underway. The target is not yet reached.
Coverage includes the first-party application modules; no new coverage
exclusions were added to raise the percentages.

## Validated results

| Check | Original baseline | Current |
| --- | ---: | ---: |
| JavaScript branch coverage | 84.56% (7,368 / 8,713) | 85.32% (7,433 / 8,711) |
| Passing JavaScript tests | 441 | 469 |
| Optional skipped JavaScript tests | 10 | 10 |
| Ruby branch coverage | 69.15% (2,374 / 3,433) | 73.98% (2,537 / 3,429) |
| Passing Ruby tests | 250 | 285 |
| Optional skipped Ruby tests | 11 | 11 |
| Browser verification | No healthy baseline | 131 passed, 8 skipped, 0 failed |

JavaScript passed on Docker Node 22 with the global 85.3% branch gate and ten
100% module gates enforced. Ruby runs use Ruby 3.4, PostgreSQL 17 and a single
process for complete coverage. Its global CI branch floor is 73.9%; score
validation, user preferences, and the account and songs controllers enforce
100% branches. Legacy parsing, reading-list playback and timeline construction
also enforce 100%. Missing module measurements fail the gate.

The final browser run passed all 131 active scenarios in approximately eight
minutes, with eight optional scenarios skipped and no retries marked flaky.
TypeScript checks, the production build and RuboCop on all changed Ruby files
also passed.

## Performance measurements

| Comparison | Before median | After median |
| --- | ---: | ---: |
| JavaScript unit suite, three runs | 36.60 s | 28.17 s |
| Two clipboard browser tests, three runs | 22.19 s | 11.37 s |
| JavaScript coverage suite, three runs | — | 50.22 s |
| Original Ruby suite with coverage, three runs | — | 5.14 s |

The unit improvement is approximately 23% and the focused browser improvement
approximately 49% on this workstation. Unit runs used Node 24.21.0 in an
isolated checkout, before the latest coverage test additions. The final
four-worker timing included 449 passing tests. Browser comparisons used one
worker and the same two scenarios. These observations are not CI performance
budgets or timings of the expanded final suite.

The workstation runs Linux/WSL2 with 24 available CPUs and development services
active. Some early attempts overlapped other work. A four-worker baseline
that overlapped coverage is excluded. Current full coverage verification runs
overlap the browser run and therefore validate correctness, not speed.
Compare the same workload sequentially under similar load before setting
performance gates. Ruby's later coverage and no-coverage timings also
experienced contention and are not used to claim a speedup.

## Expanded suite measured sequentially

After browser verification finished, the current suites ran three times each
without another test suite running. Development services remained active.

| Current workload | Median wall time | Passing / skipped per run |
| --- | ---: | ---: |
| JavaScript unit suite, Docker Node 22 | 34.66 s | 469 / 10 |
| Ruby with coverage | 6.03 s | 285 / 11 |
| Ruby without coverage, serial profiling | 5.11 s | 285 / 11 |

JavaScript runs ranged from 34.27 to 35.04 seconds. Ruby's coverage overhead
was about 18% of its non-coverage wall time on this workload. Use non-coverage mode
for focused local iteration; CI still measures and enforces coverage. These
JavaScript results use a different runtime and an expanded workload from the
original Node 24 comparison, so they do not establish a new before/after speedup.

Reports are `tmp/test-profile/unit-current-serial/summary.json`,
`ruby-current-coverage/summary.json` and `ruby-current-fast/summary.json`.

## Changes and regressions caught

- Shared test helpers open the command's known ribbon menu, preserve direct
  toolbar access, and reuse a menu already open. Unit tests model the dismissal
  debounce with a scoped clock spy; browser tests retain the real interval.
- Vitest caps workers at four while retaining its half-CPU budget on smaller
  machines. The soundfont test reads the 12-byte header instead of 32 MB while
  preserving size, signature and attribution assertions.
- New tests cover rhythm boundaries, audition, history, appearance fallback,
  score properties and save-copy cancellation, duration and triplet boundaries,
  voice transformations, XML editing and imported identities.
- Ruby tests cover score-document validation, preferences, oversized updates,
  and synthetic raster geometry/OCR. OCR subprocesses are controlled while
  the pixel analysis and grouping algorithms execute normally. This keeps
  coverage reproducible without private PDF files or slow external OCR.
- An incomplete marked triplet previously passed the group predicate and
  crashed during inspection. The predicate now requires all three notes.
- Mobile account controls overflowed a 390 px viewport. Wrapping the header
  and long email addresses fixes the regression; the browser check passes.
- Browser playback scrolling uses a condition poll instead of a fixed sleep.
  The responsive Properties selector now matches the exact button name.
- Dead guards were removed only where parsing or denominator validation proves
  them unreachable. The validating tests exercise those preconditions.
- Profiling reports record per-test durations, setup/import diagnostics and
  wall time. CI runs coverage once and uploads reports even on failure.
  Browser artifacts and authentication state use separate paths per run;
  authentication state is excluded from CI uploads.

The original App CPU profile showed React's development JSX runtime, DOM
queries and jsdom styles as substantial costs. Semantic role queries,
visibility checks and test isolation remain in place.

## Remaining coverage work

JavaScript has 1,278 uncovered branch arms. The largest groups are Player
(318), App (293), editor state (60), durations (57), clipboard (53) and settings
(52). Ruby has 892 uncovered branch arms. Its remaining gaps are concentrated in raster, vector and general PDF
recognition, followed by export. The machine-readable inventories list each
uncovered source location so the next cases can assert observable behavior.

The V8 report contains one negative counter in `grace.ts` around line 353.
The inventory treats non-positive counts as uncovered, matching the report.
Investigate that mapping rather than ignoring it to reach 100%.

## Runtime and artifacts

Docker access works through `sg docker` because this Codex process predates
its account's Docker group membership. The healthy Compose app serves port
3000. Earlier port-3001 attempts used an unhealthy app and are excluded from
timing comparisons. Test assets must be built before Rails tests.

Generated artifacts are gitignored. In the workspace, `tmp/test-profile/`
contains the original and optimized unit profiles, CPU profiles,
`javascript-verified/`, `browser-verified-final/`,
`ruby-closed-modules/run-1.json`, Ruby timing reports and branch inventories.
`coverage/javascript/` and `coverage/ruby/` contain current HTML reports.
Host Playwright runs and clipboard comparison reports are in the temporary
checkout `/tmp/playtab-tests/tmp/test-profile/`; preserve these before removing
that checkout. Raw profiles include environment and pass/skip/failure counts.

Use [the profiling guide](testing-performance.md) to reproduce the checks.
