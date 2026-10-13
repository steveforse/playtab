# Coverage and performance progress — 2026-10-13

This work continues from reconciliation commit `be3de5a` on
`codex/coverage-reconciliation`, based on current main `845da1e`.
The full 100% branch-coverage objective is not complete.

## Current coverage

| Metric | JavaScript unit suite | JavaScript unit + browser |
| --- | ---: | ---: |
| Lines | 9,407 / 9,408 (99.98%) | 9,408 / 9,408 (100%) |
| Statements | 12,800 / 12,813 (99.89%) | 12,813 / 12,813 (100%) |
| Functions | 3,097 / 3,102 (99.83%) | 3,102 / 3,102 (100%) |
| Branches | 9,863 / 10,499 (93.94%) | 9,971 / 10,499 (94.97%) |

Ruby: 6,776 / 6,776 lines (100%) and 3,393 / 3,393 branches (100%).
The reconciliation baseline was 89.92% lines and 83.58% branches.
Ruby's remaining PDF recognition branches are now covered. JavaScript has 636 missing unit branch arms; the conservative
combined report has 528, led by App (92) and Player (85).

The existing JavaScript 99.8% line, statement and function gates are preserved.
Its unit branch floor is now 93.8%. Ruby's CI floors are 100% lines and
branches. Seventeen Ruby modules enforce 100% lines and branches, including
the newly closed full, fallback and PDF MusicXML builders and TEF conversion
boundary and both PDF recognizers. No coverage exclusions were added.

The latest Ruby CI run ran 470 tests with no failures or errors (3,208 assertions,
11 optional skips). New synthetic tests cover staff geometry, repeat dots, scan label
atlases, time-signature recovery, ambiguous OCR, grace artifacts, malformed
diagrams, rhythm fallbacks and image failures. Impossible checks were removed
where construction guarantees the invariant: connected components begin at
their topmost row, `group_by` produces nonempty groups, signature ink bands
contain ink, event order is ascending, and bounded onsets leave positive
measure width. The unused private `vertical_boundaries` wrapper was removed.

## Measured optimizations

| Workload | Before | After | Change |
| --- | ---: | ---: | ---: |
| Band damaged-score matrix, median of 3 runs | 14.84 s | 6.84 s | 54% faster |
| Browser coverage merge, same 179 capture files | 47.12 s | 4.99 s | 89% faster |

The band comparison used Node 22, one Vitest worker and no coverage. Its
mutation cases and assertions are unchanged. A CPU profile put most work in
xmldom cloning: every node enumerated its full prototype chain before
discarding inherited properties. The versioned patch uses `Object.keys` to
copy the same own properties. Clone regression coverage checks namespaces,
attributes, comments, CDATA, document-type nodes and isolation from the shared
source. The browser uses its native DOM; this patch changes the test dependency.
Fresh `npm ci` applied both dependency patches successfully.

The merger now combines identical served-code revisions using Vitest's V8
range-tree merge library before converting to Istanbul. It converted 160
revisions instead of 18,360 entries in the comparison. Every individual
statement, function and branch count was identical before and after, not just
the percentages. These are measured improvements to the named workloads;
whole-suite timings were not a controlled before/after comparison.

The 100%-covered Ruby suite's three profiling repetitions took 7.11, 7.10 and
7.78 seconds (median 7.11), including Rails boot and coverage reporting. All
three completed without failures or errors, with 470 tests and 11 optional skips. The previous 422-test suite's
median was 6.82 seconds; these timings do not establish a speedup, because the
new run adds 48 tests.

## Coverage fidelity and behavior

- Browser branch hits now require matching condition types and every arm's
  source location. Nearby or ambiguous conditions remain unmatched. Captures
  whose source-map content differs from the current source are rejected.
  Current unit and merged reports remain separate.
- A grace endpoint fallback after a loop produced a negative V8 branch
  counter (`16, -14`) despite tests reaching both paths. Moving that lookup
  into a named helper preserved the behavior and removed the negative counter.
  The full unit report has no negative counters. Existing error guards remain.
- `coverage:browser` now stops on a browser test failure. Previously its final
  merge command could hide the failed test exit. A regression check reproduces
  that failure with an isolated command fixture.
- Browser profiling uses a separate generated capture directory per run and
  clears it before recording. An integration check seeded a stale capture,
  then verified it was removed and a fresh capture was produced.
- Synthetic raster tests reproduced a slide bug: the detector combined X and
  Y coordinates when measuring vertical movement, so horizontal ink could
  become a slide. It now measures only Y coordinates. The regression fails
  before the fix and passes afterward.
- MusicXML export coverage includes multiple instruments, MIDI channel 10
  reservation, individual fifth-string capos, key/meter changes, repeat endings,
  orphan ties, annotation placement and simultaneous voices. The fallback
  builder uses its stored endpoint data without a second search. Obsolete
  note-stream tempo plumbing was removed; tempo changes remain at measure start.
- PDF coverage uses small synthetic scans and controlled OCR responses for
  public recognition, blank/error cases, black/gray staves, chord grids and
  dots, text, fingerings, grace groups, slides, ties and rhythm inference.
  It does not depend on private corpus files or external OCR processes.
- Redundant checks were removed only where surrounding code proves the
  condition: positive rational denominators, already filtered rests, bounded
  beam totals, positive divisible remainders, existing event pairs, and
  single-digit frets within 0–24. Damaged-source refusal behavior stays tested.

## Validation and artifacts

- JavaScript: 1,068 passed, 10 optional skips; branch gate passed. Six new
  metadata edge tests cover malformed numeric fields, empty headers, missing
  parts, metronome-only tempo and unknown or removed swing ratios. The full
  profiled run took 65.46 seconds; it is not a controlled speed comparison.
- Ruby: 470 tests, 3,208 assertions, no failures/errors, 11 optional skips;
  100% CI coverage gates and all seventeen complete-module checks passed.
- Browser: 171 passed, 9 optional skips, no failures, 802.88 seconds with
  coverage recording. The seven grace cases passed again after the refactor.
- Five coverage-tool tests, TypeScript checks, production build, Ruby lint on
  changed files and whitespace checks passed.

The dev browser initially hit a pending upstream score-display migration.
The local development database was backed up to
`tmp/db-backups/before-score-display-migration.dump` before applying it.
The backup remains local and is outside test artifact uploads.

Reports are generated and gitignored:

- `tmp/test-profile/javascript-after-ruby100-verified/summary.json`
- `tmp/test-profile/ruby-100-profile/summary.json`
- `tmp/test-profile/coverage-ruby-100-gate.log`
- `tmp/test-profile/browser-current/summary.json`
- `tmp/test-profile/browser-merged-after-ruby100/coverage-merged.json`
- `tmp/test-profile/javascript-after-ruby100-merged-gaps.json`
- `tmp/test-profile/coverage-ruby-100-gaps.json`
- `tmp/test-profile/matrix-band-before/` and `matrix-band-after/`
- `tmp/test-profile/browser-merge-before.log` and `browser-merge-after.log`

Further work should target JavaScript state, settings, clipboard and player/UI paths. Keep measurement
corrections separate from behavioral coverage gains; none of the remaining
branches should be concealed by lowering gates or adding exclusions.
