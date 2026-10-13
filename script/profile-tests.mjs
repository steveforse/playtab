import { spawnSync } from 'node:child_process';
import { appendFileSync, closeSync, mkdirSync, openSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { availableParallelism, platform, release } from 'node:os';
import { relative, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';

const [suite = 'unit', ...options] = process.argv.slice(2);
const value = (name, fallback) => options.find(option => option.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const repetitions = Number(value('runs', '3'));
const workers = value('workers', undefined);
const filter = value('filter', undefined);
const docker = options.includes('--docker');
const noCoverage = options.includes('--no-coverage');
const output = resolve(value('output', `tmp/test-profile/${suite}`));
if (!['unit', 'coverage', 'browser', 'ruby'].includes(suite) || !Number.isInteger(repetitions) || repetitions < 1 ||
    options.some(option => !['--docker', '--no-coverage'].includes(option) && !/^--(runs|workers|output|filter)=.+$/.test(option)) ||
    (workers !== undefined && (!/^\d+$/.test(workers) || Number(workers) < 1)) || (suite === 'ruby' && workers) || (docker && suite !== 'ruby') ||
    (docker && relative(process.cwd(), output).startsWith('..')) || (noCoverage && (suite !== 'ruby' || process.env.CI))) {
  console.error('Usage: node script/profile-tests.mjs unit|coverage|browser|ruby [--runs=3] [--workers=4] [--filter=tests/unit/file.test.ts] [--output=tmp/test-profile/name] [--docker] [--no-coverage] (last two options: Ruby only; coverage cannot be disabled in CI)');
  process.exit(1);
}
mkdirSync(output, { recursive: true });
const results = [];
for (let run = 1; run <= repetitions; run++) {
  const reportPath = resolve(output, `run-${run}.json`);
  const browserCoverage = suite === 'browser' && process.env.PLAYTAB_COVERAGE ? resolve(output, `browser-coverage-${run}`) : null;
  if (browserCoverage) rmSync(browserCoverage, { recursive: true, force: true });
  const command = docker ? 'docker' : suite === 'ruby' ? 'bundle' : process.execPath;
  const args = docker ? ['compose', 'exec', '-T', '-e', `COVERAGE=${noCoverage ? '0' : '1'}`, '-e', 'RAILS_ENV=test', '-e',
    `PLAYTAB_TEST_PROFILE=${relative(process.cwd(), reportPath)}`, 'web', 'bundle', 'exec', 'rails', 'test', ...(filter ? [filter] : [])]
    : suite === 'ruby' ? ['exec', 'rails', 'test', ...(filter ? [filter] : [])] : suite === 'browser'
    ? ['node_modules/@playwright/test/cli.js', 'test', ...(filter ? [filter] : []), '--reporter=line,json', `--output=${resolve(output, `artifacts-${run}`)}`, ...(workers ? [`--workers=${workers}`] : [])]
    : ['node_modules/vitest/vitest.mjs', 'run', ...(filter ? [filter] : []), ...(suite === 'coverage' ? ['--coverage'] : []),
      '--reporter=default', '--reporter=./script/test-timing-reporter.mjs', ...(workers ? [`--maxWorkers=${workers}`] : [])];
  console.log(`${suite}: run ${run}/${repetitions}`);
  const start = performance.now();
  const startedAt = Date.now();
  const logPath = resolve(output, `run-${run}.log`);
  const log = openSync(logPath, 'w');
  let result;
  try {
    result = spawnSync(command, args, {
      env: { ...process.env, PLAYTAB_TEST_PROFILE: reportPath,
        ...(suite === 'ruby' ? { COVERAGE: noCoverage ? '0' : '1', RAILS_ENV: 'test' } : {}),
        ...(suite === 'browser' ? { PLAYWRIGHT_JSON_OUTPUT_FILE: reportPath, PLAYTAB_AUTH_STATE: resolve(output, `auth-${run}.json`) } : {}),
        ...(browserCoverage ? { PLAYTAB_BROWSER_COVERAGE_DIR: browserCoverage } : {}) },
      stdio: ['ignore', log, log],
    });
  } finally { closeSync(log); }
  const wallMs = performance.now() - start;
  if (result.error) appendFileSync(logPath, `\n${result.error}\n`);
  let details;
  try {
    if (statSync(reportPath).mtimeMs >= startedAt) details = JSON.parse(readFileSync(reportPath, 'utf8'));
  } catch { /* Failed runs may not emit a report. Never reuse a prior run's report. */ }
  const browserFiles = [];
  const visit = suites => {
    for (const suite of suites ?? []) {
      if (suite.specs?.length) {
        const tests = suite.specs.flatMap(spec => spec.tests.map(test => ({
          name: [...(spec.titlePath ?? []), spec.title].join(' > '),
          state: test.status === 'skipped' ? 'skipped' : ['expected', 'flaky'].includes(test.status) ? 'passed' : 'failed',
          flaky: test.status === 'flaky',
          duration: test.results.reduce((sum, result) => sum + result.duration, 0),
          attempts: test.results.length,
        })));
        browserFiles.push({ file: suite.file, duration: tests.reduce((sum, test) => sum + test.duration, 0), tests });
      }
      visit(suite.suites);
    }
  };
  if (suite === 'browser') visit(details?.suites);
  const files = details?.files ?? browserFiles;
  const tests = files.flatMap(file => file.tests.map(test => ({ file: file.file, ...test })));
  results.push({ run, wallMs, exitCode: result.status, error: result.error?.message, reportMissing: !details,
    passed: tests.filter(test => test.state === 'passed').length,
    skipped: tests.filter(test => test.state === 'skipped').length,
    failed: tests.filter(test => test.state === 'failed').length,
    flaky: tests.filter(test => test.flaky).length,
    slowestFiles: [...files].sort((a, b) => b.duration - a.duration).slice(0, 15),
    slowestTests: tests.sort((a, b) => (b.duration ?? 0) - (a.duration ?? 0)).slice(0, 20),
  });
  console.log(`  ${(wallMs / 1000).toFixed(2)}s, exit ${result.status ?? result.error?.code}`);
  if (result.status !== 0 || !details) break;
}
const times = results.map(result => result.wallMs).sort((a, b) => a - b);
const middle = Math.floor(times.length / 2);
const summary = {
  suite, docker, filter, coverage: suite === 'coverage' || (suite === 'ruby' && !noCoverage), workers: workers ?? 'default', repetitionsRequested: repetitions,
  environment: { node: process.version, platform: platform(), release: release(), availableParallelism: availableParallelism() },
  complete: results.length === repetitions && results.every(result => result.exitCode === 0 && !result.reportMissing),
  medianWallMs: times.length % 2 ? times[middle] : (times[middle - 1] + times[middle]) / 2,
  results,
};
writeFileSync(resolve(output, 'summary.json'), JSON.stringify(summary, null, 2));
console.log(`Report: ${output}/summary.json`);
if (!summary.complete) process.exitCode = 1;
