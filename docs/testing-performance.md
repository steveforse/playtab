# Test coverage and profiling

Run the fast JavaScript checks with `npm test`. Use `npm run test:coverage`
for the full coverage gate. Coverage includes first-party frontend TypeScript
and TSX, with only the mounting entrypoints excluded. Branch coverage has its
own measurement; it is separate from line, statement and function coverage.
The existing JavaScript line, statement and function gates remain at 99.8%.
The new branch floor is 93.8%, established from the latest full-suite report.

## Measure the suites

```sh
npm run test:profile -- unit
npm run test:profile -- coverage
npm run test:profile -- unit --workers=4 --output=tmp/test-profile/unit-4
PLAYTAB_URL=http://localhost:3000 npm run test:profile -- browser
npm run test:profile -- ruby
```

For Docker-based development, prepare the test database and test assets first:

```sh
docker compose exec -T vite npm run build -- --mode test
docker compose exec -T -e RAILS_ENV=test web bundle exec rails db:prepare
docker compose exec -T vite npm run test:profile -- unit
docker compose exec -T vite npm run test:profile -- coverage
npm run test:profile -- ruby --docker
npm run test:profile -- ruby --docker --no-coverage --output=tmp/test-profile/ruby-fast
npm run test:profile -- unit --filter=tests/unit/app.part8.test.tsx
```

The Docker Ruby wrapper requires Node on the host and Ruby in the web container.
The plain Ruby command requires both locally. `--no-coverage` measures Ruby
without instrumentation and is rejected in CI. Both modes use one process while
profiling, allowing comparisons of the same workload. The optional `--filter`
selects a test file for any suite.

If your account belongs to the Docker group but the running terminal predates
that membership, use the command below or start a new login session. The Docker
daemon and Compose services must already be running.

```sh
sg docker -c 'node script/profile-tests.mjs ruby --docker'
```

The browser suite requires a healthy running app (Compose serves port 3000)
and the Chromium dependencies described in the README. Setup creates an
authenticated test account. Each profiling run has its own artifacts directory
and authentication state file; keep those authentication files local. Keep the
worker count at one until tests changing preferences and library data have
isolated accounts. Isolation of report files does not isolate application data.

The profile command runs three repetitions by default; `--runs=1` is useful in
CI. Each run writes a timing report and its console log. `summary.json` records
wall time, its median, the environment, pass/skip/failure counts, and the slowest
tests and files. A failed run stops the repetitions and marks the summary
incomplete. Missing timing output also marks it incomplete.

Vitest's raw reports include environment creation, harness preparation,
collection/imports, setup, and tests/hooks. Ruby reports group tests by class;
their durations include setup and teardown, but not Rails boot time. The Node
wrapper measures boot time as part of the Ruby suite's wall time. Browser
durations include retries; the raw Playwright report contains individual
attempts and global setup information.

Run comparisons sequentially under similar machine load. Keep cold-start runs
separate from warm runs and use the same worker count for before/after tests.
Per-file times overlap in parallel runs, so adding them does not give suite
wall time. Compare coverage and non-coverage runs separately. Instrumentation
and report generation are part of coverage overhead.

## Find uncovered branches

```sh
npm run test:coverage
npm run coverage:gaps
```

`tmp/test-profile/branch-gaps.json` ranks files by their uncovered branch count
and lists the source location of every uncovered arm. Add tests that assert
the corresponding behavior. Prefer unit tests for logic and error handling,
component tests for UI state, and browser tests for rendering/audio integration.
Keep coverage reproducible without optional private files. Review unreachable
code explicitly instead of adding coverage exclusions to reach the target.

Ruby branch instrumentation is enabled in `test/test_helper.rb`. Use
`COVERAGE=1` for a complete single-process report. The default local parallel
run's last report must not be treated as a full-suite baseline. CI enforces the
global JavaScript floors (lines, statements and functions: 99.8%; branches:
93.8%) and Ruby
floors (lines: 100%, branches: 100%), plus 100% for Ruby modules whose
branches are already closed. Inspect Ruby gaps and enforce its module gates:

```sh
node script/coverage-gaps.mjs coverage/ruby/coverage.json tmp/test-profile/ruby-branch-gaps.json --check
```

The Ruby check requires branch measurements for score-document validation,
user preferences, the account and songs controllers, legacy parsing,
reading-list playback timeline construction, export, the full legacy and TablEdit parsers, vector
PDF recognition (vector, selectable text and raster), the full/fallback/PDF MusicXML builders and the TEF conversion boundary.
A missing report or unloaded module fails instead of appearing fully covered.
Ruby's global gate is 100%; raise JavaScript's floors as further gaps close.

## CPU profiles

After timing identifies a slow file, capture its worker's CPU profile:

```sh
mkdir -p tmp/test-profile/cpu
node node_modules/vitest/vitest.mjs run tests/unit/app.part8.test.tsx --execArgv=--cpu-prof --execArgv=--cpu-prof-dir="$PWD/tmp/test-profile/cpu"
```

Open the `.cpuprofile` in a DevTools performance panel. Profiles add overhead;
use the ordinary timing command to judge whether a change made the suite faster.
The opt-in `editor-performance.spec.ts` measures application latency and remains
separate from suite profiling.

CI collects Ruby test timings and runs the JavaScript coverage suite once with
the timing reporter. Coverage and timing files are uploaded together, including
when a check fails.

See the [reconciliation report](coverage-reconciliation-2026-10-13.md) for current
results. The [earlier measurements](test-baseline-2026-10-12.md) are historical
results from the older checkout and must not be used as the current baseline.

## Browser coverage reports

`PLAYTAB_COVERAGE=1` records V8 coverage during browser tests. The merger
combines matching served-code revisions with the same V8 range-tree library
Vitest uses, then converts each revision once. It rejects a module if its
source map does not contain the current source. Browser branch hits require
an exact match of the condition type and every arm's original source location;
nearby or ambiguous branches remain unmatched. Unit and merged reports stay
separate. Run `node --test script/*.test.mjs` to verify matching and failure handling.

See [coverage progress](coverage-progress-2026-10-13.md) for the latest
measurements, optimizations and remaining branch gaps.

When profiling with `PLAYTAB_COVERAGE=1`, each browser repetition writes to
`<output>/browser-coverage-<run>`. The wrapper clears that generated directory
before the run; authentication and timing reports are isolated separately.
Pass the captured directory as the merger's third argument (after the unit
report and output directory), or set `PLAYTAB_BROWSER_COVERAGE_DIR`:

```sh
node script/merge-browser-coverage.mjs coverage/javascript/coverage-final.json tmp/test-profile/merged tmp/test-profile/browser/browser-coverage-1
```

`npm run coverage:browser` keeps its default capture directory and stops when
the browser suite fails, instead of merging a partial run and hiding its exit.
